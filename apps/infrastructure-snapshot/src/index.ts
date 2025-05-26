import { S3Client } from '@aws-sdk/client-s3';
import {
  AccountSnapshot,
  CrossAccountConfig,
  getAccountSnapshot,
  getAWSAccountsIPList,
  setAccountSnapshot,
} from '@cost-optimiser/account-state';
import { checkObjectExists } from '@cost-optimiser/aws';
import { getConfig } from '@cost-optimiser/helpers';

const client = new S3Client();

(async function snapshot() {
  const { crossAccountConfig, currentAccountCrossAccountRole, ipSnapshotPath, s3LogDataBucketName } = getConfig();

  if (!crossAccountConfig) {
    throw new Error('cross account config has not been configured');
  }

  const now = Date.now();

  // Get the existing snapshot file if it exists
  const exists = await checkObjectExists(client, s3LogDataBucketName, ipSnapshotPath);
  console.log(exists ? 'Existing snapshot found' : 'No existing snapshot found');

  const existingSnapshot = await getAccountSnapshot(client, s3LogDataBucketName, ipSnapshotPath);

  // Get the account config that we still need to check, this should exclude any account-region pairs that have already been scanned
  const newCrossAccountConfig: CrossAccountConfig = crossAccountConfig.reduce((accum, config) => {
    if (existingSnapshot === undefined) {
      // no existing snapshot
      accum.push(config);
    } else {
      // existing snapshot, need to filter the config to get the new accounts and regions
      const existingAccountId = existingSnapshot.included.find((existing) => {
        return existing.awsAccountId === config.awsAccountId;
      });

      if (existingAccountId === undefined) {
        // This AWS account ID is new so we want to scan all regions in the config
        accum.push(config);
      } else {
        // The AWS account ID has already been scanned before, let's check if there are new regions
        const newRegions = config.regions.filter((region) => {
          return !existingAccountId.regions.includes(region);
        });

        if (newRegions.length > 0) {
          // There are new regions for the already scanned account ID so let's add them to the config to scan
          console.log(`${newRegions.length} new regions added for account id ${config.awsAccountId}`);
          accum.push({
            ...config,
            regions: newRegions,
          });
        }
      }
    }

    return accum;
  }, [] as CrossAccountConfig);

  if (newCrossAccountConfig.length === 0) {
    console.log('No new accounts or regions to scan, exiting');
    return;
  } else {
    console.log(`Scanning the following accounts and regions`);
    console.log(
      newCrossAccountConfig
        .map(
          (config) =>
            `AccountId: ${config.awsAccountId}, Regions: ${config.regions.sort((a, b) => a.localeCompare(b)).join(', ')}`,
        )
        .join('\n'),
    );
  }

  // Snapshot the current accounts and regions to get all the IP addresses belonging to applicaitons
  const newAccountIpData = await getAWSAccountsIPList(newCrossAccountConfig, currentAccountCrossAccountRole);

  // Merge the existing snapshot data with the new data
  const newSnapshot: AccountSnapshot = {
    firstRun: existingSnapshot ? existingSnapshot.firstRun : now,
    lastRun: now,
    inventory: [...(existingSnapshot?.inventory ?? []), ...newAccountIpData],
    included: crossAccountConfig.map((c) => ({
      awsAccountId: c.awsAccountId,
      regions: c.regions,
    })),
  };

  // Save the snapshot
  await setAccountSnapshot(client, newSnapshot, s3LogDataBucketName, ipSnapshotPath);
  console.log(`Saved IP snapshot in s3://${s3LogDataBucketName}/${ipSnapshotPath}`);
})();
