import { AwsPrototypingChecks, PDKNag } from '@aws/pdk/pdk-nag';
// eslint-disable-next-line @nx/enforce-module-boundaries
import Config from '../../config';
import { APIStack } from './stacks/api-stack';
import { ProcessingStack } from './stacks/processing-stack';
import { QueryStack } from './stacks/query-stack';
import { FrontendStack } from './stacks/frontend-stack';
import { AuthStack } from './stacks/auth-stack';

const workgroup = Config.workgroup;
const glueDatabase = Config.databaseName;

const processedRecordsGlueTableName = 'processed_logs';
const processedDataKeyPrefix = 'processed/';
const catalog = Config.catalogName;
const sourceDataBucket = Config.s3LogDataBucketName;
const resultsBucket = Config.s3QueryOutputBucketName;
const s3QueryOutputLocation = Config.s3QueryOutputBucketPrefix;

const app = PDKNag.app({
  nagPacks: [new AwsPrototypingChecks()],
});

const authStack = new AuthStack(app, 'AuthStack', {});

const apiStack = new APIStack(app, 'APIStack', {
  workgroup,
  glueDatabase,
  processedRecordsGlueTableName,
  catalog,
  sourceDataBucket,
  resultsBucket,
  s3QueryOutputLocation,
  processedDataBucketName: sourceDataBucket,
  processedDataKeyPrefix: processedDataKeyPrefix,
  recommendationsDataBucketName: Config.recommendations.bucketName,
  recommendationsDataKeyPrefix: Config.recommendations.prefix,
  crossAccountRoleName: Config.currentAccountCrossAccountRole,
  userPoolId: authStack.userPoolId,
});

new ProcessingStack(app, 'ProcessingStack', {
  workgroup,
  glueDatabaseName: glueDatabase,
  glueCatalog: catalog,
  cloudTrailGlueTableName: Config.cloudtrailLogsTableName,
  vpcFlowLogGlueTableName: Config.vpcFlowLogsTableName,
  athenaQueryOutputBucketName: Config.s3QueryOutputBucketName,
  athenaQueryOutputKeyPrefix: Config.s3QueryOutputBucketPrefix,
  infrastructureSnapshotBucketName: sourceDataBucket,
  infrastructureSnapshotKey: Config.ipSnapshotPath,
  rawDataBucketName: sourceDataBucket,
  processedDataBucketName: sourceDataBucket,
  processedDataKeyPrefix: processedDataKeyPrefix,
  processedRecordsGlueTableName,
  recommendationsReportPeriod: Config.recommendations.reportPeriod,
  recommendationsNonUsagePeriod: Config.recommendations.nonUsagePeriod,
  recommendationsDataBucketName: Config.recommendations.bucketName,
  recommendationsDataKeyPrefix: Config.recommendations.prefix,
});

new QueryStack(app, 'QueryStack', {
  glueDatabaseName: glueDatabase,
  glueTableName: processedRecordsGlueTableName,
  bucketName: sourceDataBucket,
  bucketKeyPrefix: processedDataKeyPrefix,
});

new FrontendStack(app, 'FrontendStack', {
  userPoolId: authStack.userPoolId,
  userPoolClientId: authStack.userPoolClientId,
  identityPoolId: authStack.identityPoolId,
  apiUrl: apiStack.api.url,
});
