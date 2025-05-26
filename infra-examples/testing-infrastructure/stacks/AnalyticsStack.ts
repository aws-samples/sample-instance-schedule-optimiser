import { Fn, Stack, StackProps } from "aws-cdk-lib";
import { Construct } from "constructs";
import * as glue from "aws-cdk-lib/aws-glue";
import { IBucket } from "aws-cdk-lib/aws-s3";
import * as athena from "aws-cdk-lib/aws-athena";
import * as s3 from "aws-cdk-lib/aws-s3";
import * as sam from "aws-cdk-lib/aws-sam";
import * as lambda from "aws-cdk-lib/aws-lambda";

interface AnalyticsStackProps extends StackProps {
  // Stack props go here
  logBucket: IBucket;
  vpcFlowLogPrefix: string;
  cloudtrailPrefix: string;
}

export class AnalyticsStack extends Stack {
  constructor(scope: Construct, id: string, props: AnalyticsStackProps) {
    super(scope, id, props);

    const database = new glue.CfnDatabase(this, "analytics-database", {
      catalogId: Stack.of(this).account,
      databaseInput: {
        name: "usage_analytics",
      },
    });

    const vpcFlowLogs = new glue.CfnTable(this, "vpc-flow-logs-table", {
      databaseName: "usage_analytics",
      catalogId: Stack.of(this).account,
      tableInput: {
        tableType: "EXTERNAL_TABLE",
        name: "vpc-flow-logs",
        parameters: {
          classification: "csv",
          EXTERNAL: "true",
          "skip.header.line.count": "1",
          "projection.enabled": "true",
          "projection.aws_region.type": "enum",
          "projection.aws_region.values": Stack.of(this).region,
          "projection.date_partition.type": "date",
          "projection.date_partition.range": "2024/06/01,NOW",
          "projection.date_partition.format": "yyyy/MM/dd",
          "projection.date_partition.interval": "1",
          "projection.date_partition.interval.unit": "DAYS",
          "projection.aws_account_id.type": "enum",
          "projection.aws_account_id.values": Stack.of(this).account,
          "storage.location.template": Fn.join("/", [
            "s3:/",
            props.logBucket.bucketName,
            props.vpcFlowLogPrefix,
            "AWSLogs",
            "${aws_account_id}",
            "vpcflowlogs",
            "${aws_region}",
            "${date_partition}",
          ]),
        },
        partitionKeys: [
          {
            name: "aws_account_id",
            type: "string",
          },
          {
            name: "aws_region",
            type: "string",
          },
          {
            name: "date_partition",
            type: "string",
          },
        ],
        storageDescriptor: {
          outputFormat:
            "org.apache.hadoop.hive.ql.io.HiveIgnoreKeyTextOutputFormat",
          inputFormat: "org.apache.hadoop.mapred.TextInputFormat",
          location: Fn.join("", [
            "s3://",
            props.logBucket.bucketName,
            "/",
            props.vpcFlowLogPrefix,
            "/AWSLogs/",
          ]),
          serdeInfo: {
            parameters: {
              "serialization.format": "",
              "field.delim": " ",
            },
            serializationLibrary:
              "org.apache.hadoop.hive.serde2.lazy.LazySimpleSerDe",
          },
          columns: [
            // update  VPC FlowLog format if you change this
            { name: "interfaceid", type: "string" },
            { name: "sourceaddress", type: "string" },
            { name: "destinationaddress", type: "string" },
            { name: "sourceport", type: "int" },
            { name: "destinationport", type: "int" },
            { name: "protocol", type: "int" },
            { name: "numpackets", type: "int" },
            { name: "numbytes", type: "bigint" },
            { name: "starttime", type: "int" },
            { name: "endtime", type: "int" },
            { name: "instanceid", type: "string" },
            { name: "pktsrcaddr", type: "string" },
            { name: "pktdstaddr", type: "string" },
            { name: "pkt_src_aws_service", type: "string" },
            { name: "pkt_dst_aws_service", type: "string" },
            { name: "flow_direction", type: "string" },

            { name: "version", type: "int" },
            { name: "action", type: "string" },
            { name: "accountId", type: "string" },
            { name: "logstatus", type: "string" },
            { name: "vpcid", type: "string" },
            { name: "subnetid", type: "string" },
            { name: "tcpflags", type: "smallint" },
            { name: "type", type: "string" },
            { name: "region", type: "string" },
            { name: "azid", type: "string" },
            { name: "sublocationtype", type: "string" },
            { name: "sublocationid", type: "string" },
            { name: "traffic_path", type: "string" },
          ],
        },
      },
    });
    vpcFlowLogs.addDependency(database);

    const cloudtrail = new glue.CfnTable(this, "cloudtrail-logs-table", {
      databaseName: "usage_analytics",
      catalogId: Stack.of(this).account,
      tableInput: {
        tableType: "EXTERNAL_TABLE",
        name: "cloudtrail-logs",
        parameters: {
          classification: "json",
          EXTERNAL: "true",
          "projection.enabled": "true",
          "projection.aws_region.type": "enum",
          "projection.aws_region.values": Stack.of(this).region,
          "projection.date_partition.type": "date",
          "projection.date_partition.range": "2024/06/01,NOW",
          "projection.date_partition.format": "yyyy/MM/dd",
          "projection.date_partition.interval": "1",
          "projection.date_partition.interval.unit": "DAYS",
          "projection.aws_account_id.type": "enum",
          "projection.aws_account_id.values": Stack.of(this).account,
          "storage.location.template": Fn.join("/", [
            "s3:/",
            props.logBucket.bucketName,
            props.cloudtrailPrefix,
            "AWSLogs",
            "${aws_account_id}",
            "CloudTrail",
            "${aws_region}",
            "${date_partition}",
          ]),
        },
        partitionKeys: [
          {
            name: "aws_account_id",
            type: "string",
          },
          {
            name: "aws_region",
            type: "string",
          },
          {
            name: "date_partition",
            type: "string",
          },
        ],
        storageDescriptor: {
          outputFormat:
            "org.apache.hadoop.hive.ql.io.HiveIgnoreKeyTextOutputFormat",
          inputFormat: "com.amazon.emr.cloudtrail.CloudTrailInputFormat",
          location: Fn.join("", [
            "s3://",
            props.logBucket.bucketName,
            "/",
            props.cloudtrailPrefix,
            "/AWSLogs/",
          ]),
          serdeInfo: {
            parameters: {
              "serialization.format": "1",
            },
            serializationLibrary: "com.amazon.emr.hive.serde.CloudTrailSerde",
          },
          columns: [
            { name: "eventversion", type: "string" },
            {
              name: "useridentity",
              type: "struct<type:string,principalid:string,arn:string,accountid:string,invokedby:string,accesskeyid:string,userName:string,sessioncontext:struct<attributes:struct<mfaauthenticated:string,creationdate:string>,sessionissuer:struct<type:string,principalId:string,arn:string,accountId:string,userName:string>>>",
            },
            { name: "eventtime", type: "string" },
            { name: "eventsource", type: "string" },
            { name: "eventname", type: "string" },
            { name: "awsregion", type: "string" },
            { name: "sourceipaddress", type: "string" },
            { name: "useragent", type: "string" },
            { name: "errorcode", type: "string" },
            { name: "errormessage", type: "string" },
            { name: "requestparameters", type: "string" },
            { name: "responseelements", type: "string" },
            { name: "additionaleventdata", type: "string" },
            { name: "requestid", type: "string" },
            { name: "eventid", type: "string" },
            {
              name: "resources",
              type: "array<struct<ARN:string,accountId:string,type:string>>",
            },
            { name: "eventtype", type: "string" },
            { name: "apiversion", type: "string" },
            { name: "readonly", type: "string" },
            { name: "recipientaccountid", type: "string" },
            { name: "serviceeventdetails", type: "string" },
            { name: "sharedeventid", type: "string" },
            { name: "vpcendpointid", type: "string" },
          ],
        },
      },
    });
    cloudtrail.addDependency(database);

    new s3.Bucket(this, "SpillBucket", {
      blockPublicAccess: s3.BlockPublicAccess.BLOCK_ALL,
      enforceSSL: true,
      versioned: false,
      accessControl: s3.BucketAccessControl.LOG_DELIVERY_WRITE,
      encryption: s3.BucketEncryption.S3_MANAGED,
    });

    // Deploy cloud watch metrics app
    // const cloudwatchCatalogName = "cloudwatch-metrics";
    // new sam.CfnApplication(this, "cloudwatch-metrics-app", {
    //   location: {
    //     applicationId:
    //       "arn:aws:serverlessrepo:us-east-1:292517598671:applications/AthenaCloudwatchMetricsConnector",
    //     semanticVersion: "2024.25.1",
    //   },
    //   parameters: {
    //     AthenaCatalogName: cloudwatchCatalogName,
    //     SpillBucket: s3SpillBucket.bucketName,
    //   },
    // });
    // const cloudwatchFn = lambda.Function.fromFunctionName(
    //   this,
    //   "cloudwatch-federated-query-fn",
    //   cloudwatchCatalogName
    // );

    // const cfnDataCatalog = new athena.CfnDataCatalog(
    //   this,
    //   "athena-cloudwatch-metrics-catalog",
    //   {
    //     name: cloudwatchCatalogName,
    //     type: "LAMBDA",
    //     parameters: {
    //       function: cloudwatchFn.functionArn,
    //     },
    //   }
    // );
  }
}
