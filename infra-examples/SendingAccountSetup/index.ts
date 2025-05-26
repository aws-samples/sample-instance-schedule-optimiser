import { AwsPrototypingChecks, PDKNag } from '@aws/pdk/pdk-nag';
import { FlowLogsStack } from './stacks/FlowLogsStack';
import { CloudTrailLogsStack } from './stacks/CloudTrailLogsStack';

const app = PDKNag.app({
  nagPacks: [new AwsPrototypingChecks()],
});

const cloudTrailLogsS3KeyPrefix = 'cloudtrailLogs';
const cloudTrailTrailName = 'usageChanges';

const vpcIds = app.node.tryGetContext('vpcIds')
  ? app.node.tryGetContext('vpcIds').split(',')
  : undefined;

const destinationBucketName = app.node.tryGetContext(
  'destinationLogBucketName'
);
const destinationAccountId = app.node.tryGetContext('destinationAccountId');
const destinationDeliverRoleArn = app.node.tryGetContext(
  'destinationDeliverRoleArn'
);
const destinationDeliverStreamArn = app.node.tryGetContext(
  'destinationDeliverStreamArn'
);

if (!destinationBucketName) {
  throw new Error('missing destination bucket name');
}

new FlowLogsStack(app, 'FlowLogsStack', {
  vpcIds,
  destinationAccountId,
  destinationDeliverRoleArn,
  destinationDeliverStreamArn,
  sourceAccountRoleName: 'PublishVPCFlowLogsCrossAccountRole',
  destinationAccountDescribeEnvironmentRoleName:
    'DescribeEnvironmentCrossAccountRole',
});

new CloudTrailLogsStack(app, 'TrailLogsStack', {
  cloudTrailLogsS3KeyPrefix,
  cloudTrailTrailName,
  logBucketName: destinationBucketName,
});
