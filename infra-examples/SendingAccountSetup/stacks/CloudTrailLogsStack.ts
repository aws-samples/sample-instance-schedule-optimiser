import { App, Stack, StackProps } from 'aws-cdk-lib';
import * as s3 from 'aws-cdk-lib/aws-s3';
import * as cloudtrail from 'aws-cdk-lib/aws-cloudtrail';

interface CloudTrailLogsStackProps extends StackProps {
  cloudTrailLogsS3KeyPrefix: string;
  cloudTrailTrailName: string;
  logBucketName: string;
}

export class CloudTrailLogsStack extends Stack {
  constructor(scope: App, id: string, props: CloudTrailLogsStackProps) {
    super(scope, id, props);

    const s3LogBucket = s3.Bucket.fromBucketName(
      this,
      'destinationBucket',
      props.logBucketName
    );

    new cloudtrail.Trail(this, 'cloudTrail', {
      bucket: s3LogBucket,
      isMultiRegionTrail: false,
      s3KeyPrefix: props.cloudTrailLogsS3KeyPrefix,
      trailName: props.cloudTrailTrailName,
      managementEvents: cloudtrail.ReadWriteType.WRITE_ONLY,
      includeGlobalServiceEvents: false,
    });
  }
}
