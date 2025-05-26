import { Client, runAthenaQuery } from '@cost-optimiser/aws';
import {
  AthenaQueryConfig,
  CloudTrailRecord,
  ELB,
  ENI,
  Instances,
  Listener,
  RecordAccountDetails,
  TargetGroup,
  Targets,
} from '../../../types';

const cloudTrailEventDatasetQuery = (
  cloudtrailLogsTableName: string,
  eventName: string,
  select?: string,
  where?: string,
) => `
WITH dataset AS (
    SELECT
      eventtime, eventname, awsregion, recipientaccountid,
      json_parse(requestparameters) as request,
      json_parse(responseelements) as response ${select ? `, ${select}` : ''}
    FROM "${cloudtrailLogsTableName}"
    WHERE eventname = '${eventName}' and responseelements != 'null' ${where ? `AND ${where}` : ''}
    ORDER BY eventtime asc
)
`;

const commonFields = `
eventname,
eventtime,
awsregion as region,
recipientaccountid as accountId
`;

/**
 * @param client
 * @param athenaQueryConfig
 * @param cloudtrailLogsTableName
 * @returns
 */
export async function getInstancesFromCloudTrail(
  client: Client,
  athenaQueryConfig: AthenaQueryConfig,
  cloudtrailLogsTableName: string,
) {
  const { databaseName, catalogName, workgroup, outputLocation } = athenaQueryConfig;

  const cloudTrailInstanceQuery = `
${cloudTrailEventDatasetQuery(
  cloudtrailLogsTableName,
  'RunInstances',
  `CAST(json_extract(json_parse(requestparameters), '$.tagSpecificationSet.items[0].tags') AS ARRAY(ROW(key varchar, value varchar))) as tags`,
)}

SELECT
    ${commonFields},
    tag.value as applicationId,
    json_extract_scalar(response, '$.instancesSet.items[0].instanceId') AS instanceId,
    json_extract_scalar(response, '$.instancesSet.items[0].privateIpAddress') AS ipAddress,
    json_extract_scalar(response, '$.instancesSet.items[0].operatingSystem') AS os,
    json_extract_scalar(response, '$.instancesSet.items[0].instanceType') AS instanceType,
    json_extract_scalar(response, '$.instancesSet.items[0].networkInterfaceSet.items[0].networkInterfaceId') AS eniId,
    json_extract_scalar(response, '$.instancesSet.items[0].vpcId') AS vpcId
FROM dataset CROSS JOIN UNNEST(tags) as t(tag)
WHERE tag.key='ApplicationID'
  `;

  const result = await runAthenaQuery(
    client,
    databaseName,
    catalogName,
    workgroup,
    outputLocation,
    cloudTrailInstanceQuery,
    'CloudTrailInstances',
  );

  type CloudTrailInstanceRecord = CloudTrailRecord<RecordAccountDetails & Omit<Instances, 'tags'>>;

  return result as CloudTrailInstanceRecord[];
}

export async function getELBENIsFromCloudTrail(
  client: Client,
  athenaQueryConfig: AthenaQueryConfig,
  cloudtrailLogsTableName: string,
) {
  const { databaseName, catalogName, workgroup, outputLocation } = athenaQueryConfig;
  const cloudTrailInstanceQuery = `
${cloudTrailEventDatasetQuery(
  cloudtrailLogsTableName,
  'CreateNetworkInterface',
  '',
  `eventsource='ec2.amazonaws.com' and sourceipaddress = 'elasticloadbalancing.amazonaws.com'`,
)}

SELECT
    ${commonFields},
    json_extract_scalar(response, '$.networkInterface.privateIpAddress') as ipAddress,
    json_extract_scalar(response, '$.networkInterface.networkInterfaceId') as eniId,
    split_part(json_extract_scalar(response, '$.networkInterface.description'), '/', 2) AS loadBalancerName,
    split_part(json_extract_scalar(response, '$.networkInterface.description'), '/', 3) AS loadBalancerId,
    json_extract_scalar(response, '$.networkInterface.requesterId') as requestedFor,
    json_extract_scalar(response, '$.networkInterface.vpcId') as vpcId
from dataset
where json_extract_scalar(response, '$.networkInterface.requesterId') = 'amazon-elb'
  `;
  const result = await runAthenaQuery(
    client,
    databaseName,
    catalogName,
    workgroup,
    outputLocation,
    cloudTrailInstanceQuery,
    'CloudTrailELBENIs',
  );

  return result as CloudTrailRecord<
    ENI & {
      requestedFor: string;
    }
  >[];
}

/**
 * @param client
 * @param athenaQueryConfig
 * @param cloudtrailLogsTableName
 * @returns
 */
export async function getELBsFromCloudTrail(
  client: Client,
  athenaQueryConfig: AthenaQueryConfig,
  cloudtrailLogsTableName: string,
) {
  const { databaseName, catalogName, workgroup, outputLocation } = athenaQueryConfig;
  const cloudTrailInstanceQuery = `
${cloudTrailEventDatasetQuery(cloudtrailLogsTableName, 'CreateLoadBalancer')}

SELECT
    ${commonFields},
    json_extract_scalar(response, '$.loadBalancers[0].loadBalancerName') as loadBalancerName,
    json_extract_scalar(response, '$.loadBalancers[0].loadBalancerArn') as loadBalancerArn,
    json_extract_scalar(response, '$.loadBalancers[0].vpcId') as vpcId
from dataset
  `;
  const result = await runAthenaQuery(
    client,
    databaseName,
    catalogName,
    workgroup,
    outputLocation,
    cloudTrailInstanceQuery,
    'CloudTrailELBs',
  );

  return result as CloudTrailRecord<ELB>[];
}

export async function getListenersFromCloudTrail(
  client: Client,
  athenaQueryConfig: AthenaQueryConfig,
  cloudtrailLogsTableName: string,
) {
  const { databaseName, catalogName, workgroup, outputLocation } = athenaQueryConfig;
  const cloudTrailInstanceQuery = `
${cloudTrailEventDatasetQuery(cloudtrailLogsTableName, 'CreateListener')}

SELECT
    ${commonFields},
    json_extract_scalar(response, '$.listeners[0].port') as port,
    json_extract_scalar(response, '$.listeners[0].listenerArn') as listenerArn,
    json_extract_scalar(response, '$.listeners[0].loadBalancerArn') as loadBalancerArn,
    json_extract_scalar(response, '$.listeners[0].defaultActions[0].targetGroupArn') as targetGroupArn
FROM dataset
  `;
  const result = await runAthenaQuery(
    client,
    databaseName,
    catalogName,
    workgroup,
    outputLocation,
    cloudTrailInstanceQuery,
    'CloudTrailListeners',
  );

  return result as CloudTrailRecord<Listener>[];
}

export async function getTargetGroupsFromCloudTrail(
  client: Client,
  athenaQueryConfig: AthenaQueryConfig,
  cloudtrailLogsTableName: string,
) {
  const { databaseName, catalogName, workgroup, outputLocation } = athenaQueryConfig;
  const cloudTrailInstanceQuery = `
  ${cloudTrailEventDatasetQuery(cloudtrailLogsTableName, 'CreateTargetGroup')}

SELECT
    ${commonFields},
    json_extract_scalar(response, '$.targetGroups[0].targetGroupArn') as targetGroupArn,
    json_extract_scalar(response, '$.targetGroups[0].port') as port,
    json_extract_scalar(response, '$.targetGroups[0].targetGroupName') as targetGroupName
from dataset
  `;
  const result = await runAthenaQuery(
    client,
    databaseName,
    catalogName,
    workgroup,
    outputLocation,
    cloudTrailInstanceQuery,
    'CloudTrailTargetGroups',
  );

  return result as CloudTrailRecord<TargetGroup>[];
}

export async function getTargetGroupsRegistration(
  client: Client,
  athenaQueryConfig: AthenaQueryConfig,
  cloudtrailLogsTableName: string,
) {
  const { databaseName, catalogName, workgroup, outputLocation } = athenaQueryConfig;
  const cloudTrailInstanceQuery = `
  ${cloudTrailEventDatasetQuery(cloudtrailLogsTableName, 'RegisterTargets')}

SELECT
    ${commonFields},
    json_extract(request, '$.targets') as targets,
    json_extract_scalar(request, '$.targetGroupArn') as targetGroupArn
from dataset
  `;
  const result = await runAthenaQuery(
    client,
    databaseName,
    catalogName,
    workgroup,
    outputLocation,
    cloudTrailInstanceQuery,
    'CloudTrailTargetGroupRegistration',
  );

  return result.map((r) => ({
    ...r,
    targets: JSON.parse(r['targets'] as string).map((t: { id: string }) => t.id),
  })) as CloudTrailRecord<Targets>[];
}
