import { AthenaClient } from '@aws-sdk/client-athena';
import { _InstanceType, EC2Client } from '@aws-sdk/client-ec2';
import { ElasticLoadBalancingV2Client } from '@aws-sdk/client-elastic-load-balancing-v2';
import { Credentials } from '@aws-sdk/client-sts';
import { getCredsForAssumedRole, getRoleArn, whoAmI } from '@cost-optimiser/aws';
import { createSchema } from '@cost-optimiser/helpers';
import { z, ZodType } from 'zod';
import {
  ApplicationIpAddressRecord,
  ApplicationIpAddressRecordWithRegion,
  ApplicationTargetArray,
  ARVIMap,
  AthenaQueryConfig,
  CloudTrailChangeRecord,
  CrossAccountConfig,
  MultipleIPChangeRecords,
  RecordAccountDetails,
} from '../types';
import {
  getELBENIsFromCloudTrail,
  getELBsFromCloudTrail,
  getInstancesFromCloudTrail,
  getListenersFromCloudTrail,
  getTargetGroupsFromCloudTrail,
  getTargetGroupsRegistration,
} from './athena/queries/cloudtrailData';
import {
  getELBENIsFromSDK,
  getELBsFromSDK,
  getInstancesFromSDK,
  getListenersFromSDK,
  getTargetGroupsFromSDK,
} from './sdk';
import { findEC2TagValue } from './utils';

export async function mapTogetherFromCloudTrail(
  client: AthenaClient,
  config: AthenaQueryConfig,
  cloudtrailLogsTableName: string,
) {
  const callFunction = <T>(
    fn: (client: AthenaClient, config: AthenaQueryConfig, cloudtrailLogsTableName: string) => T,
  ) => fn(client, config, cloudtrailLogsTableName);
  const instancesQuery = callFunction(getInstancesFromCloudTrail);
  const elbEniQuery = callFunction(getELBENIsFromCloudTrail);
  const elbsQuery = callFunction(getELBsFromCloudTrail);
  const listenersQuery = callFunction(getListenersFromCloudTrail);
  const targetGroupsQuery = callFunction(getTargetGroupsFromCloudTrail);
  const targetRegistrationsQuery = callFunction(getTargetGroupsRegistration);

  const [instances, elbEnis, elbs, listeners, targetGroups, targetRegistrations] = await Promise.all([
    instancesQuery,
    elbEniQuery,
    elbsQuery,
    listenersQuery,
    targetGroupsQuery,
    targetRegistrationsQuery,
  ]);

  console.log({
    instances: instances.length,
    elbEnis: elbEnis.length,
    elbs: elbs.length,
    listeners: listeners.length,
    targetGroups: targetGroups.length,
    targetRegistrations: targetRegistrations.length,
  });

  const elbMappings = elbs.map((elb) => {
    const loadBalancerId = elb.loadBalancerArn.split('/').pop();
    const enis = elbEnis.filter((e) => e.loadBalancerId === loadBalancerId);
    const elbListeners = listeners
      .filter((l) => l.loadBalancerArn === elb.loadBalancerArn)
      .map((l) => {
        let listenerApplication: string | undefined;
        const listenerTargetGroups = targetGroups
          .filter((t) => l.targetGroupArn === t.targetGroupArn)
          .map((l) => {
            const targetInstances = targetRegistrations
              .filter((t) => t.targetGroupArn === l.targetGroupArn)
              .flatMap((i) => i.targets);

            let applicationId: string | undefined;
            targetInstances.forEach((i) => {
              const appId = instances.find((a) => a.instanceId === i)?.applicationId;
              if (applicationId === undefined) {
                applicationId = appId;
              } else {
                if (applicationId != appId) {
                  throw new Error(
                    `mix of Application ids in target group. Expected: ${applicationId}, found: ${appId} on instance ${i}`,
                  );
                }
              }
            });
            listenerApplication = applicationId;

            return {
              port: l.port,
              targetGroupName: l.targetGroupName,
              targetGroupArn: l.targetGroupArn,
              instances: targetInstances,
            };
          });

        return {
          listenerArn: l.listenerArn,
          port: l.port,
          target: listenerTargetGroups[0],
          applicationId: listenerApplication,
        };
      });

    return {
      loadBalancerName: elb.loadBalancerName,
      loadBalancerArn: elb.loadBalancerArn,
      listners: elbListeners,
      loadBalancerId,
      enis,
    };
  });

  const applicationTargets: CloudTrailChangeRecord[] = [];

  elbMappings.forEach((elb) => {
    const apps = elb.listners.map((l) => ({
      port: l.port,
      applicationId: l.applicationId,
    }));
    apps.forEach((app) => {
      elb.enis.forEach((eni) => {
        if (app.applicationId) {
          applicationTargets.push({
            applicationId: app.applicationId,
            port: app.port,
            ipAddress: eni.ipAddress,
            type: 'elb',
            from: Math.round(new Date(eni.eventtime).getTime() / 1000),
            vpcId: eni.vpcId,
            accountId: eni.accountId,
            region: eni.region,
          });
        }
      });
    });
  });

  instances.forEach((i) => {
    applicationTargets.push({
      applicationId: i.applicationId,
      ipAddress: i.ipAddress,
      type: 'instance',
      from: Math.round(new Date(i.eventtime).getTime() / 1000),
      vpcId: i.vpcId,
      instanceId: i.instanceId,
      instanceType: i.instanceType,
      eniId: i.eniId,
      accountId: i.accountId,
      region: i.region,
      os: i.os,
    });
  });

  return applicationTargets;
}

/**
 * Performs API calls for a region to get all the ip addresses in all vpcs
 *
 * @param config
 * @returns
 */
export async function mapTogetherFromSDK(config: ConstructorParameters<typeof EC2Client>[0] = {}) {
  const ec2Client = new EC2Client(config);
  const elbClient = new ElasticLoadBalancingV2Client(config);

  const instancesQuery = getInstancesFromSDK(ec2Client);
  const elbEniQuery = getELBENIsFromSDK(ec2Client);
  const elbsQuery = getELBsFromSDK(elbClient).then(
    async (elbs) =>
      await Promise.all(
        elbs.map(async (elb) => {
          const listeners = await getListenersFromSDK(elbClient, elb.loadBalancerArn);
          return {
            ...elb,
            listeners,
          };
        }),
      ),
  );
  const targetGroupsQuery = getTargetGroupsFromSDK(elbClient);
  const [instances, elbEnis, elbs, targetGroups] = await Promise.all([
    instancesQuery,
    elbEniQuery,
    elbsQuery,
    targetGroupsQuery,
  ]);

  console.log({
    instances: instances.length,
    elbEnis: elbEnis.length,
    elbs: elbs.length,
    targetGroups: targetGroups.length,
  });

  const elbMappings = elbs.map((elb) => {
    const loadBalancerId = elb.loadBalancerArn.split('/').pop();
    const enis = elbEnis
      .filter((e) => e.loadBalancerId === loadBalancerId)
      .map((e) => ({
        vpcId: e.vpcId,
        ipAddress: e.ipAddress,
        eniId: e.eniId,
      }));

    const elbListeners = elb.listeners.map((l) => {
      let listenerApplication: string | undefined;
      const listenerTargetGroups = targetGroups
        .filter((t) => l.targetGroupArn === t.targetGroupArn)
        .map((l) => {
          const targetInstances = l.targets.flatMap((t) => instances.filter((i) => i.instanceId === t));

          let applicationId: string | undefined;
          targetInstances.forEach((i) => {
            const appId = findEC2TagValue(i.tags, 'ApplicationID');
            if (applicationId === undefined) {
              applicationId = appId;
            } else {
              if (applicationId != appId) {
                throw new Error(`mix of Application ids in target group. Expected: ${applicationId}, found: ${appId}`);
              }
            }
          });
          listenerApplication = applicationId;

          return {
            port: l.port,
            targetGroupName: l.targetGroupName,
            targetGroupArn: l.targetGroupArn,
            instances: targetInstances,
          };
        });

      return {
        listenerArn: l.listenerArn,
        port: l.port,
        target: listenerTargetGroups[0],
        applicationId: listenerApplication,
      };
    });

    return {
      vpcId: elb.vpcId,
      loadBalancerName: elb.loadBalancerName,
      loadBalancerArn: elb.loadBalancerArn,
      listners: elbListeners,
      loadBalancerId,
      enis,
    };
  });

  const applicationTargets: ApplicationTargetArray = [];

  elbMappings.forEach((elb) => {
    const apps = elb.listners.map((l) => ({
      port: l.port,
      applicationId: l.applicationId,
    }));
    apps.forEach((app) => {
      elb.enis.forEach((eni) => {
        if (app.applicationId) {
          applicationTargets.push({
            applicationId: app.applicationId,
            port: app.port,
            ipAddress: eni.ipAddress,
            type: 'elb',
            vpcId: elb.vpcId,
          });
        }
      });
    });
  });

  instances.forEach((i) => {
    const appId = findEC2TagValue(i.tags, 'ApplicationID');
    if (appId) {
      const { tags, ...remainder } = i;
      applicationTargets.push({
        ...remainder,
        applicationId: appId,
        ipAddress: i.ipAddress,
        type: 'instance',
        vpcId: i.vpcId,
      });
    }
  });

  return applicationTargets;
}

export async function getAWSAccountsIPList(
  crossAccountConfig: CrossAccountConfig,
  currentAccountCrossAccountRole?: string,
): Promise<ApplicationIpAddressRecordWithRegion[]> {
  // Assume the client role that has permission to assume roles in other accounts
  let clientConfig: Credentials | undefined = undefined;
  if (currentAccountCrossAccountRole) {
    const currentAccount = await whoAmI();
    console.log(`assuming ${currentAccountCrossAccountRole}`);
    clientConfig = await getCredsForAssumedRole(
      getRoleArn(currentAccount.Account!, currentAccountCrossAccountRole),
      'ClientSession',
    );
  }

  const accountIpMap: ApplicationIpAddressRecordWithRegion[] = [];

  for (const crossAccount of crossAccountConfig) {
    // For each aws account we need to assume the role for making EC2 describe calls
    console.log(`assuming CrossAccountSession for ${crossAccount.awsAccountId}`);

    const crossAccountConfig = await getCredsForAssumedRole(
      getRoleArn(crossAccount.awsAccountId, crossAccount.crossAccountRoleName),
      'CrossAccountSession',
      clientConfig
        ? {
            credentials: {
              accessKeyId: clientConfig.AccessKeyId!,
              secretAccessKey: clientConfig.SecretAccessKey!,
              sessionToken: clientConfig.SessionToken,
            },
          }
        : {},
    );

    // Now for each region we need to get a map of the current environment
    for (const region of crossAccount.regions) {
      const accountIpAddresses = await mapTogetherFromSDK({
        ...(crossAccountConfig
          ? {
              credentials: {
                accessKeyId: crossAccountConfig.AccessKeyId!,
                secretAccessKey: crossAccountConfig.SecretAccessKey!,
                sessionToken: crossAccountConfig.SessionToken,
              },
            }
          : {}),
      });

      console.log(`got ips for account id: ${crossAccount.awsAccountId} in region ${region}`);

      accountIpAddresses.forEach((ipRecord) => {
        const ipEnhancedRecord: ApplicationIpAddressRecordWithRegion = {
          ...ipRecord,
          accountId: crossAccount.awsAccountId,
          region: region,
        };
        accountIpMap.push(ipEnhancedRecord);
      });
    }
  }

  return accountIpMap;
}

const elbEntryValidator = createSchema<Extract<ApplicationIpAddressRecord, { type: 'elb' }>>({
  applicationId: z.string(),
  type: z.literal('elb'),
  ipAddress: z.string(),
  port: z.string(),
  vpcId: z.string(),
});

const instanceEntryValidator = createSchema<Extract<ApplicationIpAddressRecord, { type: 'instance' }>>({
  applicationId: z.string(),
  type: z.literal('instance'),
  ipAddress: z.string(),
  vpcId: z.string(),
  eniId: z.string(),
  instanceType: z.nativeEnum(_InstanceType),
  os: z.string(),
  instanceId: z.string(),
});

export const accountIpValidator: ZodType<ApplicationIpAddressRecordWithRegion[]> = z
  .discriminatedUnion('type', [instanceEntryValidator, elbEntryValidator])
  .and(
    z.object({
      accountId: z.string(),
      region: z.string(),
      vpcId: z.string(),
    }) satisfies z.Schema<Required<RecordAccountDetails>>,
  )
  .array();

export function mapARVIMap<V, U>(
  baseMap: ARVIMap<V>,
  callback: (accountId: string, region: string, vpcId: string, ipAddress: string, record: V) => U,
): ARVIMap<U> {
  const overallChangeRecord: ARVIMap<U> = Object.keys(baseMap).reduce((changeRecordAcccum, accountId) => {
    const accountRegionMap = baseMap[accountId];
    changeRecordAcccum[accountId] = Object.keys(accountRegionMap).reduce(
      (accountRecordAccum, region) => {
        const vpcIPMap = accountRegionMap[region];
        accountRecordAccum[region] = Object.keys(vpcIPMap).reduce(
          (regionVpcMap, vpcId) => {
            const ipAddressMap = vpcIPMap[vpcId];
            regionVpcMap[vpcId] = Object.keys(ipAddressMap).reduce(
              (vpcIpMap, ipAddress) => {
                const record = ipAddressMap[ipAddress];
                vpcIpMap[ipAddress] = callback(accountId, region, vpcId, ipAddress, record);
                return vpcIpMap;
              },
              {} as ARVIMap<U>[string][string][string],
            );
            return regionVpcMap;
          },
          {} as ARVIMap<U>[string][string],
        );
        return accountRecordAccum;
      },
      {} as ARVIMap<U>[string],
    );

    return changeRecordAcccum;
  }, {} as ARVIMap<U>);

  return overallChangeRecord;
}

export function buildOverallRecordMap(
  baseMap: ARVIMap<ApplicationIpAddressRecordWithRegion[]>,
  cloudTrailChanges: CloudTrailChangeRecord[],
): ARVIMap<MultipleIPChangeRecords> {
  return mapARVIMap(baseMap, (accountId, region, vpcId, ipAddress, record) => {
    const changes = cloudTrailChanges.filter(
      (c) => c.accountId === accountId && c.vpcId === vpcId && c.region === region && c.ipAddress === ipAddress,
    );
    return [...record, ...changes];
  });
}

export function getApplicationAtTime(
  ipAccountMap: ARVIMap<MultipleIPChangeRecords>,
  accountId: string,
  region: string,
  vpcId: string,
  ipAddress: string,
  timestamp: number,
) {
  const records = ipAccountMap[accountId]?.[region]?.[vpcId]?.[ipAddress];
  if (!records) {
    return undefined;
  }

  let found: MultipleIPChangeRecords[number] | undefined = undefined;
  records.forEach((changeRecord) => {
    if (
      (found === undefined && changeRecord.from === undefined) ||
      (changeRecord.from !== undefined && timestamp > changeRecord.from)
    ) {
      found = changeRecord;
    }
  });
  return found;
}
