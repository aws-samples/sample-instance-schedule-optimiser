import { Client, runAthenaQuery } from '@cost-optimiser/aws';
import { AthenaQueryConfig } from '../../../types';

function dateToHMS(date: Date) {
  const day = `${date.getDate().toString().padStart(2, '0')}`;

  let month = `${date.getMonth() + 1}`;
  month = month.padStart(2, '0');

  return `${date.getFullYear()}/${month}/${day}`;
}

/**
 *
 * @param {client} client Athena Client
 * @param {AthenaQueryConfig} athenaQueryConfig Athena Query configuration
 * @param {string} vpcFlowLogsTableName String
 * @param {string} queryParams.filter - additional filters for the query
 * @param {number} queryParams.startTime - Start time to run the query from, defaults to a day ago, not inclusive
 * @param {number} queryParams.endTime - End time to run the query until, defaults to none, inclusive
 * @returns
 */
export async function getNetworkTraffic(
  client: Client,
  athenaQueryConfig: AthenaQueryConfig,
  vpcFlowLogsTableName: string,
  queryParams?: {
    filter?: string;
    startTime?: number;
    endTime?: number;
  },
) {
  const { databaseName, catalogName, workgroup, outputLocation } = athenaQueryConfig;

  // Get today's date
  const aDayAgoDate = new Date();

  // Subtract a day
  const oneDayinMs = 1 * 24 * 60 * 60 * 1000;
  aDayAgoDate.setTime(aDayAgoDate.getTime() - oneDayinMs);

  // Get yesterday's date in seconds
  const aDayAgoSeconds = aDayAgoDate.getTime() / 1000;

  const queryParamDefaults = {
    startTime: queryParams?.startTime ? queryParams.startTime : aDayAgoSeconds,
  };

  const resolvedParams = { ...queryParams, ...queryParamDefaults };

  const startTimeDate = new Date(resolvedParams.startTime * 1000);
  const endTimeDate = resolvedParams.endTime ? new Date(resolvedParams.endTime * 1000) : undefined;

  const cloudTrailInstanceQuery = `
SELECT
  accountid,
  region,
  vpcid,
  sourceaddress,
  destinationaddress,
  destinationport,
  starttime
FROM "${vpcFlowLogsTableName}"
WHERE
    tcpflags >1 AND tcpflags <8
    AND pkt_src_aws_service = '-'
    AND pkt_dst_aws_service != 'AMAZON' AND pkt_dst_aws_service != 'EC2'
    AND starttime > ${resolvedParams.startTime} AND date_partition >= '${dateToHMS(startTimeDate)}'
    ${resolvedParams.endTime ? `AND starttime <= ${resolvedParams.endTime}` : ''}
    ${endTimeDate ? `AND date_partition <= '${dateToHMS(endTimeDate)}'` : ''}
    AND action!='REJECT'
    AND flow_direction = 'egress'
    ${resolvedParams.filter ? `AND (${resolvedParams.filter})` : ''}
ORDER BY starttime ASC
  `;
  console.log(cloudTrailInstanceQuery);
  const result = await runAthenaQuery(
    client,
    databaseName,
    catalogName,
    workgroup,
    outputLocation,
    cloudTrailInstanceQuery,
    'NetworkTraffic',
  );

  return result as {
    accountid: string;
    region: string;
    vpcid: string;
    sourceaddress: string;
    destinationaddress: string;
    destinationport: string;
    starttime: number;
  }[];
}
