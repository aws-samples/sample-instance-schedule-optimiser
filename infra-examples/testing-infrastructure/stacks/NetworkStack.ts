import { App, Fn, Stack, StackProps } from "aws-cdk-lib";
import * as s3 from "aws-cdk-lib/aws-s3";
import * as iam from "aws-cdk-lib/aws-iam";
import * as ec2 from "aws-cdk-lib/aws-ec2";
import * as cloudtrail from "aws-cdk-lib/aws-cloudtrail";
import { NagSuppressions } from "cdk-nag";
import { PolicyStatement } from "aws-cdk-lib/aws-iam";

interface NetworkStackProps extends StackProps {}

export class NetworkStack extends Stack {
  vpc: ec2.IVpc;
  logBucket: s3.IBucket;

  constructor(scope: App, id: string, props?: NetworkStackProps) {
    super(scope, id, props);

    const s3LogBucket = new s3.Bucket(this, "LogBucket", {
      blockPublicAccess: s3.BlockPublicAccess.BLOCK_ALL,
      enforceSSL: true,
      versioned: false,
      accessControl: s3.BucketAccessControl.LOG_DELIVERY_WRITE,
      encryption: s3.BucketEncryption.S3_MANAGED,
    });
    this.logBucket = s3LogBucket;

    const vpcFlowLogRole = new iam.Role(this, "VPCFlowLogRole", {
      assumedBy: new iam.ServicePrincipal("vpc-flow-logs.amazonaws.com"),
    });

    s3LogBucket.grantWrite(vpcFlowLogRole, "vpcFlowLogs/*");

    const vpc = new ec2.Vpc(this, "VPC", {
      subnetConfiguration: [
        {
          name: "public-subnet",
          subnetType: ec2.SubnetType.PUBLIC,
          cidrMask: 24,
        },
        {
          name: "private-subnet",
          subnetType: ec2.SubnetType.PRIVATE_WITH_EGRESS,
          cidrMask: 24,
        },
        {
          name: "isolated-subnet",
          subnetType: ec2.SubnetType.PRIVATE_ISOLATED,
          cidrMask: 24,
        },
      ],
    });
    this.vpc = vpc;
    this.exportValue(vpc.publicSubnets[0].subnetId);

    NagSuppressions.addStackSuppressions(this, [
      {
        id: "AwsPrototyping-VPCSubnetAutoAssignPublicIpDisabled",
        reason: "Assign public IP is expected behaviour for public subnets",
      },
    ]);

    const lf = ec2.LogFormat;
    new ec2.FlowLog(this, "vpcFlowLogs", {
      destination: ec2.FlowLogDestination.toS3(s3LogBucket, "vpcFlowLogs/"),
      trafficType: ec2.FlowLogTrafficType.ALL,
      flowLogName: "vpcFlowLogs",
      resourceType: ec2.FlowLogResourceType.fromVpc(vpc),
      logFormat: [
        // update athena grouping in analytics stack if you touch this
        lf.INTERFACE_ID,
        lf.SRC_ADDR,
        lf.DST_ADDR,
        lf.SRC_PORT,
        lf.DST_PORT,
        lf.PROTOCOL,
        lf.PACKETS,
        lf.BYTES,
        lf.START_TIMESTAMP,
        lf.END_TIMESTAMP,
        lf.INSTANCE_ID,
        lf.PKT_SRC_ADDR,
        lf.PKT_DST_ADDR,
        lf.PKT_SRC_AWS_SERVICE,
        lf.PKT_DST_AWS_SERVICE,
        lf.FLOW_DIRECTION,

        lf.VERSION,
        lf.ACTION,
        lf.ACCOUNT_ID,
        lf.LOG_STATUS,
        lf.VPC_ID,
        lf.SUBNET_ID,
        lf.TCP_FLAGS,
        lf.TRAFFIC_TYPE,
        lf.REGION,
        lf.AZ_ID,
        lf.SUBLOCATION_TYPE,
        lf.SUBLOCATION_ID,
        lf.TRAFFIC_PATH,
      ],
    });

    new cloudtrail.Trail(this, "cloudTrail", {
      bucket: s3LogBucket,
      isMultiRegionTrail: true,
      s3KeyPrefix: "trailLogs",
      trailName: "cloudTrailLogs",
      managementEvents: cloudtrail.ReadWriteType.ALL,
      includeGlobalServiceEvents: true,
    });

    s3LogBucket.addToResourcePolicy(
      new PolicyStatement({
        sid: "AWSCloudTrailWrite",
        effect: iam.Effect.ALLOW,
        principals: [new iam.ServicePrincipal("cloudtrail.amazonaws.com")],
        actions: ["s3:PutObject"],
        resources: [`${s3LogBucket.bucketArn}/trailLogs/*`],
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
      new PolicyStatement({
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
      new PolicyStatement({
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
