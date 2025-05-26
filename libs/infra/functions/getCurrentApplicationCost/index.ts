import { PricingClient } from '@aws-sdk/client-pricing';
import { CrossAccountConfig, getAWSAccountsIPList } from '@cost-optimiser/account-state';
import { getInstancePricingMap, InstanceList, platformDetailsToPricingOS } from '@cost-optimiser/aws';
import { getConfig, validateEnvs } from '@cost-optimiser/helpers';
import type { APIGatewayProxyHandlerV2WithJWTAuthorizer } from 'aws-lambda';

// The pricing api only exists in us-east-1
const pricingClient = new PricingClient({ region: 'us-east-1' });

export type Envs = {
  CROSS_ACCOUNT_ROLE?: string;
};

type ApplicationPricingMap = {
  [applicationId: string]: {
    pricingPerHour: number;
    pricingFor: {
      [os: string]: {
        [instanceType: string]: number;
      };
    };
  };
};

// represents the application id and cost per hour
// cost per hour is standard for ec2 instances per the pricing api
export type BodyReturnType = ApplicationPricingMap;

export const handler: APIGatewayProxyHandlerV2WithJWTAuthorizer<never> = async function handler() {
  try {
    const { CROSS_ACCOUNT_ROLE } = validateEnvs<keyof Envs>('CROSS_ACCOUNT_ROLE');

    // TODO change this to a configuration store
    const crossAccountConfig = getConfig().crossAccountConfig;
    const result = await getCurrentCostPerApplication(crossAccountConfig, CROSS_ACCOUNT_ROLE);

    return {
      statusCode: 200,
      headers: {
        'Access-Control-Allow-Origin': '*', // Required for CORS support to work
        'Access-Control-Allow-Credentials': true, // Required for cookies, authorization headers with HTTPS
      },
      body: JSON.stringify(result satisfies BodyReturnType, null, 2),
    };
  } catch (e) {
    console.error(e);
    return {
      statusCode: 502,
      headers: {
        'Access-Control-Allow-Origin': '*', // Required for CORS support to work
        'Access-Control-Allow-Credentials': true, // Required for cookies, authorization headers with HTTPS
      },
      body: 'something went wrong',
    };
  }
};

export async function getCurrentCostPerApplication(
  crossAccountConfig: CrossAccountConfig,
  crossAccountRoleName?: string,
): Promise<ApplicationPricingMap> {
  const newAccountIpData = await getAWSAccountsIPList(crossAccountConfig, crossAccountRoleName);

  // Get a map of all the unique operating systems used and instance types they're used for, converting from PlatformDetails to pricing operating system in the process
  const osInstanceMap = newAccountIpData.reduce(
    (accum, record) => {
      if (record.type === 'instance') {
        const pricingOS = platformDetailsToPricingOS[record.os as keyof typeof platformDetailsToPricingOS];
        if (pricingOS === undefined) {
          throw new Error(`instance os ${record.os} doesn't match and pricing os. Add an entry to the pricing.ts file`);
        }

        if (accum[pricingOS] === undefined) {
          accum[pricingOS] = new Set();
        }
        if (!accum[pricingOS].has(record.instanceType)) {
          accum[pricingOS].add(record.instanceType);
        }
      }
      return accum;
    },
    {} as { [os: string]: Set<string> },
  );
  const osInstanceList = Object.entries(osInstanceMap).reduce((accum, [os, instanceTypes]) => {
    instanceTypes.forEach((instanceType) => {
      accum.push({
        operatingSystem: os,
        instanceType,
      });
    });
    return accum;
  }, [] as InstanceList);

  console.log(`${osInstanceList.length} unique instance type os pairs`);

  // Get a map of pricing information containing only the pricing information for current instances
  const pricingMap = await getInstancePricingMap(pricingClient, osInstanceList);

  Object.entries(pricingMap).forEach(([instance, osses]) => {
    Object.entries(osses).forEach(([os, details]) => {
      console.log(`${instance} - ${os} - ${details.pricePerUnit}/${details.pricingUnit}`);
    });
  });

  // Go through each application and build a map with cost per hour
  // Map the ip data to applications, then regions and count the unique instanceTypes
  const applicationInstanceMap: ApplicationPricingMap = {};

  newAccountIpData.forEach((ipAddressRecord) => {
    if (ipAddressRecord.type === 'instance') {
      const appId = ipAddressRecord.applicationId;
      const instanceType = ipAddressRecord.instanceType;
      const os = ipAddressRecord.os;
      if (!applicationInstanceMap[appId]) {
        applicationInstanceMap[appId] = {
          pricingPerHour: 0,
          pricingFor: {},
        };
      }

      if (!applicationInstanceMap[appId].pricingFor[os]) {
        applicationInstanceMap[appId].pricingFor[os] = {};
      }

      if (!applicationInstanceMap[appId].pricingFor[os][instanceType]) {
        applicationInstanceMap[appId].pricingFor[os][instanceType] = 0;
      }

      applicationInstanceMap[appId].pricingFor[os][instanceType]++;
      const pricingOS = platformDetailsToPricingOS[os as keyof typeof platformDetailsToPricingOS];
      if (pricingOS === undefined) {
        throw new Error(`instance os ${os} doesn't match and pricing os. Add an entry to the pricing.ts file`);
      }
      applicationInstanceMap[appId].pricingPerHour += pricingMap[instanceType][pricingOS].pricePerUnit;
    }
  });
  return applicationInstanceMap;
}
