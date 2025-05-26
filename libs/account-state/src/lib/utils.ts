import { Tag } from '@aws-sdk/client-ec2';
import {
  AccountApplicationIpMap,
  ApplicationIpAddressRecordWithRegion,
  ARVIMap,
  MultipleIPChangeRecords,
  SingleIPCurrentRecord,
} from '../types';

export function findEC2TagValue(tags: Tag[], key: string) {
  return tags.find((t) => t.Key === key)?.Value;
}

export function mapTargetArrayToAccountActivityMap(
  applicationTargets: SingleIPCurrentRecord[] | MultipleIPChangeRecords,
  type: 'change' | 'current',
) {
  const applicationMap: AccountApplicationIpMap<typeof type> = {};

  applicationTargets.forEach((ipRecord) => {
    // Get the region map for a single aws account
    const accountRegionMap = applicationMap[ipRecord.accountId] ?? {};

    // Get the regions for an account
    const regionVPCMap = accountRegionMap[ipRecord.region] ?? {};

    // Get the ip address map in a single VPC
    const vpcIpMap = regionVPCMap[ipRecord.vpcId] ?? {};

    // Get the ip address change records for an ip address
    let ipChanges: SingleIPCurrentRecord | MultipleIPChangeRecords;
    if (type === 'current') {
      ipChanges = ipRecord;
    } else {
      const current = [
        ...((vpcIpMap[ipRecord.ipAddress] as MultipleIPChangeRecords) ?? []),
        ipRecord,
      ] as MultipleIPChangeRecords;
      // add the current record to the ip address change records
      ipChanges = current;
    }

    // add the ip change records back to the ip address record for the vpc map
    vpcIpMap[ipRecord.ipAddress] = ipChanges;

    // add the vpc records back to the region map
    regionVPCMap[ipRecord.vpcId] = vpcIpMap;

    // add the vpc records back to the region map
    accountRegionMap[ipRecord.region] = regionVPCMap;

    // add the account record back to the account map
    applicationMap[ipRecord.accountId] = accountRegionMap;
  });

  return applicationMap;
}

export function createARVIMapFromRecords<
  T extends { accountId: string; region: string; vpcId: string; ipAddress: string },
>(applicationTargets: T[]): ARVIMap<T[]> {
  const applicationMap: ARVIMap<T[]> = {};

  applicationTargets.forEach((ipRecord) => {
    // Get the region map for a single aws account
    const accountRegionMap = applicationMap[ipRecord.accountId] ?? {};

    // Get the regions for an account
    const regionVPCMap = accountRegionMap[ipRecord.region] ?? {};

    // Get the ip address map in a single VPC
    const vpcIpMap = regionVPCMap[ipRecord.vpcId] ?? {};

    const current = [...(vpcIpMap[ipRecord.ipAddress] ?? []), ipRecord];

    // add the current record to the ip address change records
    const ipChanges = current;

    // add the ip change records back to the ip address record for the vpc map
    vpcIpMap[ipRecord.ipAddress] = ipChanges;

    // add the vpc records back to the region map
    regionVPCMap[ipRecord.vpcId] = vpcIpMap;

    // add the vpc records back to the region map
    accountRegionMap[ipRecord.region] = regionVPCMap;

    // add the account record back to the account map
    applicationMap[ipRecord.accountId] = accountRegionMap;
  });

  return applicationMap;
}

export function buildELBIpFilterQueryStringFromActivityMap(
  activityMap: AccountApplicationIpMap<'change' | 'current'>,
): string {
  let filterString = '';

  const accountString = Object.entries(activityMap).map(([accountId, regionMap]) => {
    let accountString = `accountid = '${accountId}'`;

    const regionStrings = Object.entries(regionMap).map(([region, vpcIdMap]) => {
      let regionString = `region = '${region}'`;

      const vpcStrings = Object.entries(vpcIdMap).map(([vpcId, ipMap]) => {
        let vpcString = `vpcid = '${vpcId}'`;

        const elbIps: string[] = [];
        Object.entries(ipMap).forEach(([ipAddress, record]) => {
          let records: ApplicationIpAddressRecordWithRegion[] = [];
          if (Array.isArray(record)) {
            records = record;
          } else {
            records = [record];
          }
          elbIps.push(...records.filter((r) => r.type === 'elb').map((r) => r.ipAddress));
        });

        if (elbIps.length > 0) {
          vpcString += ` AND cardinality(filter(ARRAY['${elbIps.join("','")}'], x -> x = sourceaddress)) = 0`;
        }

        return vpcString;
      });

      if (vpcStrings) {
        regionString += ` AND (\n\t\t\t(${vpcStrings.join(`)  OR (`)})\n\t\t)`;
      }

      return regionString;
    });

    if (regionStrings) {
      accountString += ` AND (\n\t\t(${regionStrings.join(`) OR (`)})\n\t)`;
    }

    return accountString;
  });

  filterString += `(\n\t${accountString.join(`\n) OR (\n\t`)}\n)`;

  return filterString;
}

export function getApplicationRecordFromMap(
  trafficRecord: {
    eventtime: number;
    ipaddress: string;
    accountid: string;
    region: string;
    vpcid: string;
    port?: string;
  },
  applicationMap: AccountApplicationIpMap<'current' | 'change'>,
) {
  const { accountid, region, vpcid, ipaddress } = trafficRecord;
  const applicationIps = applicationMap[accountid]?.[region]?.[vpcid]?.[ipaddress];
  if (Array.isArray(applicationIps)) {
    return applicationIps.reduce(
      (app, currentApp) => {
        if (currentApp.from === undefined && app === undefined) {
          return currentApp;
        }
        if (currentApp.from !== undefined && trafficRecord.eventtime > currentApp.from) {
          return currentApp;
        }
        return app;
      },
      undefined as undefined | (typeof applicationIps)[number],
    );
  } else {
    return applicationIps;
  }
}
