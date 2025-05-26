import { AthenaClient } from '@aws-sdk/client-athena';
import { S3Client } from '@aws-sdk/client-s3';
import { runAthenaQuery, uploadJSONFile } from '@cost-optimiser/aws';
import { findGapPatterns, validateEnvs } from '@cost-optimiser/helpers';
import dayjs, { Dayjs } from 'dayjs';
import { z } from 'zod';

export type RecommendationsFile = {
  runAt: number;
  from: number;
  to: number;
  recommendations: (
    | {
        applicationId: string;
        status: 'NOT_ENOUGH_DATA';
        message: string;
      }
    | {
        applicationId: string;
        status: 'RECOMMENDATIONS';
        recommendedPeriods: { from: number; to: number }[];
      }
  )[];
};

export type Envs = {
  WORKGROUP: string;
  DATABASE: string;
  CATALOG: string;
  CLOUDTRAIL_TABLE: string;
  FLOW_LOG_TABLE: string;
  OUTPUT_LOCATION: string;
  PROCESSED_TRAFIC_TABLE: string;
  RECOMMENDATIONS_REPORT_PERIOD: string;
  RECOMMENDATIONS_NON_USAGE_PERIOD: string;
  RECOMMENDATIONS_BUCKET: string;
  RECOMMENDATIONS_PREFIX: string;
};

const athenaClient = new AthenaClient();
const s3Client = new S3Client();

// We only want to get full day records so start with the start of today, then get up to 2 weeks prior

export async function handler() {
  const {
    WORKGROUP,
    CATALOG,
    DATABASE,
    OUTPUT_LOCATION,
    PROCESSED_TRAFIC_TABLE,
    RECOMMENDATIONS_REPORT_PERIOD,
    RECOMMENDATIONS_NON_USAGE_PERIOD,
    RECOMMENDATIONS_BUCKET,
    RECOMMENDATIONS_PREFIX,
  } = validateEnvs<keyof Envs>(
    'WORKGROUP',
    'CATALOG',
    'DATABASE',
    'OUTPUT_LOCATION',
    'PROCESSED_TRAFIC_TABLE',
    'RECOMMENDATIONS_REPORT_PERIOD',
    'RECOMMENDATIONS_NON_USAGE_PERIOD',
    'RECOMMENDATIONS_BUCKET',
    'RECOMMENDATIONS_PREFIX',
  );

  const { reportPeriod, nonUsagePeriod } = z
    .object({
      reportPeriod: z.number(),
      nonUsagePeriod: z.number(),
    })
    .parse({
      reportPeriod: +RECOMMENDATIONS_REPORT_PERIOD,
      nonUsagePeriod: +RECOMMENDATIONS_NON_USAGE_PERIOD,
    });

  const endOfYesterday = dayjs().subtract(1, 'day').endOf('day');
  const twoWeeksPrior = endOfYesterday.clone().subtract(reportPeriod, 'seconds');

  const query = `
    SELECT
      applicationId,
      array_agg(timestamp ORDER BY timestamp) as timestamps
    FROM "${PROCESSED_TRAFIC_TABLE}"
    WHERE timestamp >= '${twoWeeksPrior.unix()}' AND timestamp <= '${endOfYesterday.unix()}'
    GROUP BY applicationId
  `;

  type QueryResult = {
    applicationId: string;
    timestamps: string;
  };

  console.log(`Running query: ${query}`);

  const applicationData = await runAthenaQuery<QueryResult>(
    athenaClient,
    DATABASE,
    CATALOG,
    WORKGROUP,
    OUTPUT_LOCATION,
    query,
  );

  // with the application data, group into applications
  const applicationEventRecord = applicationData.reduce(
    (accum, record) => {
      if (!accum[record.applicationId]) {
        accum[record.applicationId] = [];
      }
      // athena returns an array as a string so we first need to parse it
      const rawDataTimestamps = JSON.parse(record.timestamps) as string[];
      // convert each string or number to a dayjs object so we can find the start of day for it later for grouping
      const timestamps = rawDataTimestamps.map((t) => dayjs(+t * 1000));
      accum[record.applicationId] = timestamps;
      return accum;
    },
    {} as { [applicationId: string]: Dayjs[] },
  );

  // itterate over every application and bucket the events into days
  const results: RecommendationsFile['recommendations'] = [];

  const differenceInDays = endOfYesterday.diff(twoWeeksPrior, 'days');
  Object.entries(applicationEventRecord).forEach(([applicationId, usageTimestamps]) => {
    const dateMap: { [ymd: string]: Dayjs[] } = {};

    usageTimestamps.forEach((usageTimestamp) => {
      const recordDate = usageTimestamp.format('YYYY-MM-DD');
      if (!dateMap[recordDate]) {
        dateMap[recordDate] = [];
      }
      dateMap[recordDate].push(usageTimestamp);
    });

    const availableNumberOfDays = Object.keys(dateMap).length;
    if (availableNumberOfDays < differenceInDays) {
      console.log(
        `Application ${applicationId} only has ${availableNumberOfDays} instead of the expected ${differenceInDays}`,
      );
      results.push({
        applicationId,
        status: 'NOT_ENOUGH_DATA',
        message: `Only ${availableNumberOfDays} days worth of data available, requires ${differenceInDays} days worth of data`,
      });
    } else {
      console.log(`Application ${applicationId} has enough data, processing now`);

      const dailyNormalisedEvents: { dailySeconds: number }[] = [];

      // itterate over each day and standardize the time periods
      Object.entries(dateMap).forEach(([date, records]) => {
        const startTime = dayjs(date).startOf('day');

        records.forEach((r) => {
          dailyNormalisedEvents.push({
            dailySeconds: r.unix() - startTime.unix(),
          });
        });
      });

      const minimumTimePeriodOfInactivity = nonUsagePeriod;
      // sort them to ensure they're in order
      const sortedDailyNormalisedEvents = dailyNormalisedEvents.sort((a, b) =>
        a.dailySeconds > b.dailySeconds ? 1 : -1,
      );

      // find inactivity periods that are greater than an hour between events
      const commonPatterns = findGapPatterns(
        0,
        dayjs.duration(1, 'day').asSeconds(),
        sortedDailyNormalisedEvents,
        'dailySeconds',
        minimumTimePeriodOfInactivity,
      );

      console.log(JSON.stringify(commonPatterns, null, 2));
      results.push({
        applicationId,
        status: 'RECOMMENDATIONS',
        recommendedPeriods: commonPatterns,
      });
    }
  });

  const now = Math.floor(Date.now() / 1000);
  const recommendationsFile: RecommendationsFile = {
    from: twoWeeksPrior.unix(),
    to: endOfYesterday.unix(),
    runAt: now,
    recommendations: results,
  };

  // upload results
  await uploadJSONFile(
    s3Client,
    { bucket: RECOMMENDATIONS_BUCKET, key: `${RECOMMENDATIONS_PREFIX}${now}.json` },
    recommendationsFile,
  );
}
