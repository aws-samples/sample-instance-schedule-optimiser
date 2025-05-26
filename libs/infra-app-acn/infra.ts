import { AwsPrototypingChecks, PDKNag } from '@aws/pdk/pdk-nag';
import { getConfig } from '@cost-optimiser/helpers';
import { AppAcnPricingStack } from './stacks/app-account-pricing-stack';

const Config = getConfig();
const { currentAccountCrossAccountRole, crossAccountConfig, currentAccountId } = Config;

const app = PDKNag.app({
  nagPacks: [new AwsPrototypingChecks()],
});

const accountId = process.env['CDK_DEFAULT_ACCOUNT'];
const region = process.env['CDK_DEFAULT_REGION'];

if (!accountId || !region) {
  throw new Error('Unable to get account details from env');
}

const crossAccountDetails = crossAccountConfig.find((accountConfig) => {
  return accountConfig.awsAccountId === accountId && accountConfig.regions.includes(region);
});

if (crossAccountDetails === undefined) {
  throw new Error(
    `account: ${accountId} and region ${region} don't appear in the cross account configuration. update the config.ts file`,
  );
}

// Deploy the role that allows cross account role assuming
new AppAcnPricingStack(app, `AppAcnPricingStack`, {
  roleName: crossAccountDetails.crossAccountRoleName,
  monitoringAccountRoleName: currentAccountCrossAccountRole,
  monitoringAccountId: currentAccountId,
});
