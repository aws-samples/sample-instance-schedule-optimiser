import { App, Arn, RemovalPolicy, Stack, StackProps } from 'aws-cdk-lib';
import * as iam from 'aws-cdk-lib/aws-iam';
import * as s3 from 'aws-cdk-lib/aws-s3';

type WithCloudTrail = {
  allowedCloudTrailLogAccounts: string[];
  cloudTrailS3KeyPrefix: string;
  cloudTrailTrailName: string;
};

type WithoutCloudTrail = {
  allowedCloudTrailLogAccounts?: never;
  cloudTrailS3KeyPrefix?: never;
  cloudTrailTrailName?: never;
};

type DataStackProps = StackProps & (WithCloudTrail | WithoutCloudTrail);

export class DataStack extends Stack {
  logBucket: s3.IBucket;

  constructor(scope: App, id: string, props?: DataStackProps) {
    super(scope, id, props);

    const accessLogsBucket = new s3.Bucket(this, `AccessLogsBucket`, {
      versioned: false,
      enforceSSL: true,
      autoDeleteObjects: true,
      removalPolicy: RemovalPolicy.DESTROY,
      encryption: s3.BucketEncryption.S3_MANAGED,
      publicReadAccess: false,
      blockPublicAccess: s3.BlockPublicAccess.BLOCK_ALL,
      objectOwnership: s3.ObjectOwnership.OBJECT_WRITER,
    });

    const s3LogBucket = new s3.Bucket(this, 'LogBucket', {
      blockPublicAccess: s3.BlockPublicAccess.BLOCK_ALL,
      enforceSSL: true,
      versioned: false,
      accessControl: s3.BucketAccessControl.LOG_DELIVERY_WRITE,
      encryption: s3.BucketEncryption.S3_MANAGED,
      serverAccessLogsBucket: accessLogsBucket,
      serverAccessLogsPrefix: 'access-logs',
    });

    // https://github.com/aws/aws-cdk/issues/27168
    if (props?.allowedCloudTrailLogAccounts !== undefined) {
      s3LogBucket.addToResourcePolicy(
        new iam.PolicyStatement({
          sid: 'AWSCloudTrailBucketACLCheck',
          effect: iam.Effect.ALLOW,
          principals: [new iam.ServicePrincipal('cloudtrail.amazonaws.com')],
          actions: ['s3:GetBucketAcl'],
          resources: [s3LogBucket.bucketArn],
          conditions: {
            StringEquals: {
              'aws:SourceArn': props.allowedCloudTrailLogAccounts.map((trailAccount) =>
                Arn.format(
                  {
                    account: trailAccount,
                    region: Stack.of(this).region,
                    service: 'cloudtrail',
                    resource: 'trail',
                    partition: 'aws',
                    resourceName: props.cloudTrailTrailName,
                  },
                  this,
                ),
              ),
            },
          },
        }),
      );
      s3LogBucket.addToResourcePolicy(
        new iam.PolicyStatement({
          sid: 'AWSCloudTrailWriteLogs',
          effect: iam.Effect.ALLOW,
          principals: [new iam.ServicePrincipal('cloudtrail.amazonaws.com')],
          actions: ['s3:PutObject'],
          resources: props.allowedCloudTrailLogAccounts.flatMap((trailAccount) => {
            return [
              `${s3LogBucket.bucketArn}/${props.cloudTrailS3KeyPrefix}/AWSLogs/${trailAccount}/*`,
              `${s3LogBucket.bucketArn}/AWSLogs/${trailAccount}/*`,
            ];
          }),
          conditions: {
            StringEquals: {
              'aws:SourceArn': props.allowedCloudTrailLogAccounts.map((trailAccount) =>
                Arn.format(
                  {
                    account: trailAccount,
                    region: Stack.of(this).region,
                    service: 'cloudtrail',
                    resource: 'trail',
                    resourceName: props.cloudTrailTrailName,
                    partition: 'aws',
                  },
                  this,
                ),
              ),
              's3:x-amz-acl': 'bucket-owner-full-control',
            },
          },
        }),
      );
    }

    this.logBucket = s3LogBucket;
  }
}
