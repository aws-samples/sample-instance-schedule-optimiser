import { App, Arn, Duration, Fn, Stack, StackProps } from "aws-cdk-lib";
import * as iam from "aws-cdk-lib/aws-iam";
import * as s3 from "aws-cdk-lib/aws-s3";
import * as cloudtrail from "aws-cdk-lib/aws-cloudtrail";

interface CloudTrailLogsStackProps extends StackProps {
  destinationAccountId: string;
  destinationAccountBucketArn: string;
  destinationKMSKeyId: string
  s3KeyPrefix: string;
}

export class CloudTrailLogsStack extends Stack {
  constructor(scope: App, id: string, props: CloudTrailLogsStackProps) {
    super(scope, id, props);

    const s3LogBucket = new s3.Bucket(this, "LogBucket", {
      blockPublicAccess: s3.BlockPublicAccess.BLOCK_ALL,
      enforceSSL: true,
      versioned: true,
      accessControl: s3.BucketAccessControl.LOG_DELIVERY_WRITE,
      encryption: s3.BucketEncryption.S3_MANAGED,
      objectOwnership: s3.ObjectOwnership.BUCKET_OWNER_PREFERRED,
      lifecycleRules: [ {enabled: true, transitions: [ {storageClass: s3.StorageClass.INTELLIGENT_TIERING, transitionAfter: Duration.days(35)}]}]
    });
    (s3LogBucket.node.defaultChild as s3.CfnBucket).replicationConfiguration = {
      rules: [
        {
          status: 'Enabled',
          filter: { prefix: props.s3KeyPrefix  },
          priority: 1,
          destination: {
            bucket: props.destinationAccountBucketArn,
            accessControlTranslation: { owner: "Destination" }, // who owns the records
            account: props.destinationAccountId,
            encryptionConfiguration: { replicaKmsKeyId: props.destinationKMSKeyId },
            // RTC configuration
            metrics: { status: 'Enabled', eventThreshold: { minutes: 15 }},
            replicationTime: { status: 'Enabled', time: { minutes: 5}}
          },
          sourceSelectionCriteria: { sseKmsEncryptedObjects: { status: "Enabled" } }
        }
      ],
      role: 
    };

    new cloudtrail.Trail(this, "cloudTrail", {
      bucket: s3LogBucket,
      isMultiRegionTrail: true,
      s3KeyPrefix: props.s3KeyPrefix,
      trailName: "cloudTrailLogs",
      managementEvents: cloudtrail.ReadWriteType.ALL,
      includeGlobalServiceEvents: true,
    });

    s3LogBucket.addToResourcePolicy(
      new iam.PolicyStatement({
        sid: "AWSCloudTrailWrite",
        effect: iam.Effect.ALLOW,
        principals: [new iam.ServicePrincipal("cloudtrail.amazonaws.com")],
        actions: ["s3:PutObject"],
        resources: [`${s3LogBucket.bucketArn}/${props.s3KeyPrefix}/*`],
        conditions: {
          StringEquals: {
            "s3:x-amz-acl": "bucket-owner-full-control",
            "AWS:SourceArn": `arn:aws:cloudtrail:${Stack.of(this).region}:${
              Stack.of(this).account
            }:trail/cloudTrailLogs`,
          },
        },
      })
    );

    s3LogBucket.addToResourcePolicy(
      new iam.PolicyStatement({
        sid: "AWSLogDeliveryWrite",
        effect: iam.Effect.ALLOW,
        principals: [new iam.ServicePrincipal("delivery.logs.amazonaws.com")],
        actions: ["s3:PutObject"],
        resources: [`${s3LogBucket.bucketArn}/*`],
        conditions: {
          StringEquals: {
            "s3:x-amz-acl": "bucket-owner-full-control",
            "AWS:SourceAccount": Stack.of(this).account,
          },
          ArnLike: {
            "aws:SourceArn": Fn.sub(
              "arn:aws:logs:${AWS::Region}:${AWS::AccountId}:*"
            ),
          },
        },
      })
    );

    s3LogBucket.addToResourcePolicy(
      new iam.PolicyStatement({
        sid: "AWSLogDeliveryAclCheck",
        effect: iam.Effect.ALLOW,
        principals: [new iam.ServicePrincipal("delivery.logs.amazonaws.com")],
        actions: ["s3:GetBucketAcl", "s3:ListBucket"],
        resources: [`${s3LogBucket.bucketArn}`],
        conditions: {
          StringEquals: {
            "AWS:SourceAccount": Stack.of(this).account,
          },
          ArnLike: {
            "aws:SourceArn": Fn.sub(
              "arn:aws:logs:${AWS::Region}:${AWS::AccountId}:*"
            ),
          },
        },
      })
    );
  }
}
