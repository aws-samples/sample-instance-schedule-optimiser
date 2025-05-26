import { AthenaClient } from '@aws-sdk/client-athena';
import { S3Client } from '@aws-sdk/client-s3';
import {
  ApplicationIpAddressRecord,
  ApplicationIpAddressRecordWithRegion,
  AthenaQueryConfig,
  buildELBIpFilterQueryStringFromActivityMap,
  buildOverallRecordMap,
  createARVIMapFromRecords,
  ExpandRecursively,
  getAccountSnapshot,
  getApplicationRecordFromMap,
  getNetworkTraffic,
  mapTogetherFromCloudTrail,
} from '@cost-optimiser/account-state';
import { getOutputLocation, listDirectory, uploadFile } from '@cost-optimiser/aws';
import { validateEnvs } from '@cost-optimiser/helpers';
import type { ScheduledHandler } from 'aws-lambda';
import dayjs from 'dayjs';
import duration from 'dayjs/plugin/duration';
dayjs.extend(duration);

export type Envs = {
  WORKGROUP: string;
  DATABASE: string;
  CATALOG: string;
  CLOUDTRAIL_TABLE: string;
  FLOW_LOG_TABLE: string;
  QUERY_OUTPUT_BUCKET: string;
  QUERY_OUTPUT_PREFIX: string;
  SNAPSHOT_BUCKET: string;
  SNAPSHOT_KEY: string;
  PROCESSED_TRAFIC_BUCKET: string;
  PROCESSED_TRAFFIC_PREFIX: string;
};

const athenaClient = new AthenaClient();
const s3Client = new S3Client();

// 6 hour maximum to prevent overflowing the heap when getting results from athena
const limit: [number, duration.DurationUnitType] = [6, 'hours'];
const runTimeLimitInMs = dayjs.duration(...limit).asMilliseconds();

export const handler: ScheduledHandler = async function handler() {
  const {
    WORKGROUP,
    CATALOG,
    DATABASE,
    CLOUDTRAIL_TABLE,
    FLOW_LOG_TABLE,
    QUERY_OUTPUT_BUCKET,
    QUERY_OUTPUT_PREFIX,
    SNAPSHOT_BUCKET,
    SNAPSHOT_KEY,
    PROCESSED_TRAFIC_BUCKET,
    PROCESSED_TRAFFIC_PREFIX,
  } = validateEnvs<keyof Envs>(
    'WORKGROUP',
    'CATALOG',
    'DATABASE',
    'CLOUDTRAIL_TABLE',
    'FLOW_LOG_TABLE',
    'QUERY_OUTPUT_BUCKET',
    'QUERY_OUTPUT_PREFIX',
    'SNAPSHOT_BUCKET',
    'SNAPSHOT_KEY',
    'PROCESSED_TRAFIC_BUCKET',
    'PROCESSED_TRAFFIC_PREFIX',
  );

  const athenaQueryConfig: AthenaQueryConfig = {
    workgroup: WORKGROUP,
    databaseName: DATABASE,
    catalogName: CATALOG,
    outputLocation: getOutputLocation(QUERY_OUTPUT_BUCKET, QUERY_OUTPUT_PREFIX),
  };

  // Get an ARVI map containing all resources with times they were associated with an IP
  const overallARVIwithSnapshotAndChanges = await getOverallARVIMap(
    {
      workgroup: WORKGROUP,
      databaseName: DATABASE,
      catalogName: CATALOG,
      queryOutputPrefix: QUERY_OUTPUT_PREFIX,
      queryOutputBucket: QUERY_OUTPUT_BUCKET,
      tableName: CLOUDTRAIL_TABLE,
    },
    {
      bucket: SNAPSHOT_BUCKET,
      key: SNAPSHOT_KEY,
    },
  );

  // Generate a filter query to extract all elb IpAddresses per vpc per region per accountid
  const elbIpAddressListFilter = buildELBIpFilterQueryStringFromActivityMap(overallARVIwithSnapshotAndChanges);

  // Find the last time this was run
  const existingScans = await listDirectory(s3Client, PROCESSED_TRAFIC_BUCKET, PROCESSED_TRAFFIC_PREFIX);
  const previousTimestamps = existingScans.map((path) =>
    path.replace(PROCESSED_TRAFFIC_PREFIX, '').replace('.json', ''),
  );

  const lastTimestamp =
    previousTimestamps.length > 0
      ? previousTimestamps.sort((a, b) => a.localeCompare(b))[previousTimestamps.length - 1]
      : undefined;

  // Timestamps are in milliseconds
  console.log(`last run: ${lastTimestamp}`);

  // Check that it hasn't been too long since the last run, if it has, only get the next 48 hours of records
  let endTime: number | undefined = undefined; // milliseconds

  const nowLess10 = Date.now() - dayjs.duration(10, 'minutes').asMilliseconds();

  // If the last time this function was run is greater than runtimeLimit then make the end time the runtimeLimit from the last run
  if (lastTimestamp && +lastTimestamp < nowLess10 - runTimeLimitInMs) {
    // set the time to the runtimeLimit after the last run
    endTime = +lastTimestamp + runTimeLimitInMs;
    console.log(
      `last run is longer than the maximum allocated runtime of ${limit.join(' ')}, only from ${dayjs(+lastTimestamp).toISOString()} (${lastTimestamp}) up to ${dayjs(endTime).toISOString()} (${endTime})`,
    );
  } else {
    // if not then set then max time to now minus 10 minutes, we need to add a gap so the VPC flow logs
    // can all land in S3 and there's no missing reccords when the windowing function runs
    endTime = nowLess10;
  }

  // Get all the VPC flow logs not including the elbIpAddresses
  const traffic = await getNetworkTraffic(athenaClient, athenaQueryConfig, FLOW_LOG_TABLE, {
    startTime: lastTimestamp ? Math.round(+lastTimestamp / 1000) : undefined, // if the function has been run previously then start from the last run
    endTime: endTime / 1000, // convert to seconds
    filter: elbIpAddressListFilter,
  });
  console.log({ trafficEntries: traffic.length });

  // Map together the VPC traffic logs by IP address and account id
  const filteredTraffic = traffic.reduce((accum, t) => {
    const common = {
      accountid: t.accountid,
      eventtime: t.starttime,
      region: t.region,
      vpcid: t.vpcid,
    };

    const destinationApp = getApplicationRecordFromMap(
      {
        ipaddress: t.destinationaddress,
        port: t.destinationport,
        ...common,
      },
      overallARVIwithSnapshotAndChanges,
    );

    const sourceApp = getApplicationRecordFromMap(
      {
        ipaddress: t.sourceaddress,
        ...common,
      },
      overallARVIwithSnapshotAndChanges,
    );

    const commonRecordFields = {
      region: t.region,
      accountId: t.accountid,
      vpcId: t.vpcid,
      timestamp: t.starttime,
    };

    // traffic to an app
    if (destinationApp) {
      // make sure its not an instance from the same app talking to itself
      if (sourceApp && sourceApp.applicationId === destinationApp.applicationId) {
        return accum;
      }
      // add a record
      if (sourceApp) {
        const record: ProcessedTrafficRecord = {
          recordType: 'appToApp',
          fromApplication: sourceApp,
          ...commonRecordFields,
          ...destinationApp,
        };
        accum.push(record);
      } else {
        const record: ProcessedTrafficRecord = {
          recordType: 'externalToApp',
          ...commonRecordFields,
          ...destinationApp,
        };
        accum.push(record);
      }
    } else if (sourceApp) {
      // traffic out from the application to an external source
      const record: ProcessedTrafficRecord = {
        recordType: 'appToExternal',
        ...commonRecordFields,
        ...sourceApp,
      };

      accum.push(record);
    }
    return accum;
  }, [] as ProcessedTrafficRecord[]);

  // 1. Write the new record into S3 Processed data bucket
  await uploadFile(
    s3Client,
    { bucket: PROCESSED_TRAFIC_BUCKET, key: `${PROCESSED_TRAFFIC_PREFIX}${endTime ? endTime : nowLess10}.json` },
    filteredTraffic.map((j) => JSON.stringify(j)).join('\n'),
  );
};

type AppToAppRecord = {
  recordType: 'appToApp';
  fromApplication: ApplicationIpAddressRecord;
};

type ExternalToAppRecord = {
  recordType: 'externalToApp';
  applicationId: string;
};

type AppToExternalRecord = {
  recordType: 'appToExternal';
  applicationId: string;
};

type CommonRecordFields = {
  applicationId: string;
  timestamp: number;
} & ApplicationIpAddressRecordWithRegion;

export type ProcessedTrafficRecord = ExpandRecursively<
  (AppToAppRecord | ExternalToAppRecord | AppToExternalRecord) & CommonRecordFields
>;

async function getOverallARVIMap(
  cloudtrailAthenaConfig: {
    workgroup: string;
    databaseName: string;
    catalogName: string;
    queryOutputBucket: string;
    queryOutputPrefix: string;
    tableName: string;
  },
  snapshotConfig: { bucket: string; key: string },
) {
  const athenaQueryConfig: AthenaQueryConfig = {
    workgroup: cloudtrailAthenaConfig.workgroup,
    databaseName: cloudtrailAthenaConfig.databaseName,
    catalogName: cloudtrailAthenaConfig.catalogName,
    outputLocation: getOutputLocation(
      cloudtrailAthenaConfig.queryOutputBucket,
      cloudtrailAthenaConfig.queryOutputPrefix,
    ),
  };

  // Get the infrastructure snapshot file from S3 raw data bucket
  console.log('Fetching account snapshot');
  const snapshot = await getAccountSnapshot(s3Client, snapshotConfig.bucket, snapshotConfig.key);
  if (!snapshot) throw new Error('No account snapshot exists please run the inventory function first');

  // Get all CloudTrial log differences between snapshot and now
  const cloudTrailChanges = await mapTogetherFromCloudTrail(
    athenaClient,
    athenaQueryConfig,
    cloudtrailAthenaConfig.tableName,
  );

  // Build up an ip address map of what is actively associated to an application
  const snapshotARVIMap = createARVIMapFromRecords(snapshot.inventory);

  return buildOverallRecordMap(snapshotARVIMap, cloudTrailChanges);
}
