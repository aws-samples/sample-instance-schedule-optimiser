import { AwsPrototypingChecks, PDKNag } from '@aws/pdk/pdk-nag';
import { FirehoseStack } from './stacks/FirehoseStack';
import { DataStack } from './stacks/DataStack';
import { AnalyticsStack } from './stacks/AnalyticsStack';
import { DescribeEnvironmentStack } from './stacks/DescribeEnvironmentStack';
import { AppStack } from './stacks/AppStack';

const app = PDKNag.app({
  nagPacks: [new AwsPrototypingChecks()],
});

const vpcFlowLogS3Prefix = 'vpcFlowLogs';
const allowedAccountIds = app.node.tryGetContext('allowedAccountIds')
  ? (app.node.tryGetContext('allowedAccountIds').split(',') as string[])
  : [];
if (allowedAccountIds.length === 0) {
  console.log({ context: app.node.tryGetContext('allowedAccountIds') });
  throw new Error('no account ids passed in');
}
const glueDatabaseName = 'account_logs';
const athenaWorkgroupName = 'primary';
const sourceAccountRoleName = 'PublishVPCFlowLogsCrossAccountRole';
const cloudTrailLogsS3KeyPrefix = 'cloudtrailLogs';
const cloudTrailTrailName = 'usageChanges';

const { logBucket } = new DataStack(app, 'DataStack', {
  cloudTrailS3KeyPrefix: cloudTrailLogsS3KeyPrefix,
  allowedCloudTrailLogAccounts: allowedAccountIds,
  cloudTrailTrailName,
});

new DescribeEnvironmentStack(app, 'DescribeEnvironmentStack', {
  allowedAccountIds,
  sourceAccountDescribeEnvironmentRoleName: 'DescribeEnvironmentCrossAccountRole',
});

new FirehoseStack(app, 'FirehostStack', {
  logBucketName: logBucket.bucketName,
  vpcFlowLogS3Prefix,
  allowedAccountIds,
  sourceAccountRoleName: sourceAccountRoleName,
});

new AnalyticsStack(app, 'AnalyticsStack', {
  logBucket: logBucket,
  vpcFlowLogS3Prefix,
  cloudTrailLogsS3KeyPrefix,
  glueDatabaseName,
  vpcFlowLogTableName: 'vpc-flow-logs',
  cloudTrailLogsTableName: 'cloudtrail-logs',
  allowedAccountIds,
});

// new AppStack(app, 'AppStack', {
//   vpcId: 'vpc-000181d6209730b05',
//   subnetId: 'subnet-0b29587771e6bee34',
//   applicationPermissions: {
//     crossAccountIAMRoleName: 'DescribeEnvironmentCrossAccountRole',
//     glueDatabaseName,
//     athenaWorkgroupName,
//     s3AthenaQueryOutputBucketName: logBucket.bucketName,
//     s3LogBucketName: logBucket.bucketName,
//   },
// });
