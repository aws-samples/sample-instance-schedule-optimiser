import { GetProductsCommand, PricingClient } from '@aws-sdk/client-pricing';

// Maps between the PlatformDetails field you get with an EC2 Describe Instances call and
// the pricing api for acceptable operatingSystem values.
// This doesn't take into account any of the available preinstalled software like SQL Server or the licensing model
// See:
// aws pricing get-attribute-values --service-code AmazonEC2 --attribute-name licenseModel --region us-east-1
// aws pricing get-attribute-values --service-code AmazonEC2 --attribute-name preInstalledSw --region us-east-1
// aws pricing get-attribute-values --service-code AmazonEC2 --attribute-name operatingSystem --region us-east-1
// https://docs.aws.amazon.com/cli/latest/reference/ec2/describe-instances.html
export const platformDetailsToPricingOS = {
  'Linux/UNIX': 'Linux',
  'Red Hat BYOL Linux': 'RHEL',
  'Red Hat Enterprise Linux': 'RHEL',
  'Red Hat Enterprise Linux with HA': 'Red Hat Enterprise Linux with HA',
  'Red Hat Enterprise Linux with SQL Server Standard and HA': 'Red Hat Enterprise Linux with HA',
  'Red Hat Enterprise Linux with SQL Server Enterprise and HA': 'Red Hat Enterprise Linux with HA',
  'Red Hat Enterprise Linux with SQL Server Standard': 'RHEL',
  'Red Hat Enterprise Linux with SQL Server Web': 'RHEL',
  'Red Hat Enterprise Linux with SQL Server Enterprise': 'RHEL',
  'SQL Server Enterprise': undefined,
  'SQL Server Standard': undefined,
  'SQL Server Web': undefined,
  'SUSE Linux': 'SUSE',
  'Ubuntu Pro': 'Ubuntu Pro',
  Windows: 'Windows',
  'Windows BYOL': 'Windows',
  'Windows with SQL Server Enterprise': 'Windows',
  'Windows with SQL Server Standard': 'Windows',
  'Windows with SQL Server Web': 'Windows',
};

export function getInstancePricing(client: PricingClient, instanceType: string, operatingSystem: string) {
  return client
    .send(
      new GetProductsCommand({
        ServiceCode: 'AmazonEC2',
        Filters: [
          { Type: 'TERM_MATCH', Field: 'productFamily', Value: 'Compute Instance' },
          { Type: 'TERM_MATCH', Field: 'regionCode', Value: 'ap-southeast-2' },
          { Type: 'TERM_MATCH', Field: 'marketoption', Value: 'OnDemand' },
          { Type: 'TERM_MATCH', Field: 'tenancy', Value: 'Shared' },
          { Type: 'TERM_MATCH', Field: 'locationType', Value: 'AWS Region' },
          { Type: 'TERM_MATCH', Field: 'capacitystatus', Value: 'Used' },
          { Type: 'TERM_MATCH', Field: 'preInstalledSw', Value: 'NA' },
          { Type: 'TERM_MATCH', Field: 'licenseModel', Value: 'No License required' },
          { Type: 'TERM_MATCH', Field: 'instanceType', Value: instanceType },
          { Type: 'TERM_MATCH', Field: 'operatingSystem', Value: operatingSystem },
        ],
      }),
    )
    .then((i) =>
      i.PriceList!.flatMap((p) => {
        const productInformation = JSON.parse(p as string);
        const termMap = productInformation['terms'][productInformation['product']['attributes']['marketoption']];
        const termPricing = termMap[Object.keys(termMap)[0]].priceDimensions;
        const termUnit = termPricing[Object.keys(termPricing)[0]];

        return {
          instanceType: productInformation['product']['attributes']['instanceType'] as string,
          pricingUnit: termUnit.unit,
          pricePerUnit: termUnit.pricePerUnit['USD'],
          os: productInformation['product']['attributes']['operatingSystem'] as string,
          rest: productInformation,
        };
      }),
    );
}

export type InstanceList = { instanceType: string; operatingSystem: string }[];

type InstancePricingMap = {
  [instanceType: string]: {
    [operatingSystem: string]: {
      pricingUnit: string;
      pricePerUnit: number;
      apiResponse: any;
      operatingSystem: string;
      instanceType: string;
    };
  };
};

export async function getInstancePricingMap(client: PricingClient, instanceList: InstanceList) {
  const pricingResults = await Promise.all(
    instanceList.map((i) => getInstancePricing(client, i.instanceType, i.operatingSystem)),
  );

  return pricingResults.reduce((accum, result) => {
    result.forEach((r) => {
      if (!accum[r.instanceType]) {
        accum[r.instanceType] = {};
      }
      if (!accum[r.instanceType][r.os]) {
        accum[r.instanceType][r.os] = {
          apiResponse: r.rest,
          pricePerUnit: +r.pricePerUnit,
          pricingUnit: r.pricingUnit,
          instanceType: r.instanceType,
          operatingSystem: r.os,
        };
      } else {
        console.log('----------\n', JSON.stringify(accum[r.instanceType][r.os].apiResponse, null, 2));
        console.log('----------\n', JSON.stringify(r.rest, null, 2));
        throw new Error(`received two entries for ${r.instanceType} ${r.os}`);
      }
    });
    return accum;
  }, {} as InstancePricingMap);
}
