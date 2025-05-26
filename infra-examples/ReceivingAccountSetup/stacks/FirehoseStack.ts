import { App, Arn, CfnOutput, Duration, RemovalPolicy, Size, Stack, StackProps } from 'aws-cdk-lib';
import * as iam from 'aws-cdk-lib/aws-iam';
import * as firehose from 'aws-cdk-lib/aws-kinesisfirehose';
import * as lambda from 'aws-cdk-lib/aws-lambda';
import * as nodejs from 'aws-cdk-lib/aws-lambda-nodejs';
import * as s3 from 'aws-cdk-lib/aws-s3';
import path from 'path';

interface FirehoseStackProps extends StackProps {
  logBucketName: string;
  vpcFlowLogS3Prefix: string;
  allowedAccountIds: string[];
  sourceAccountRoleName: string;
}

export class FirehoseStack extends Stack {
  logBucket: s3.IBucket;

  constructor(scope: App, id: string, props: FirehoseStackProps) {
    super(scope, id, props);

    // Get the S3 bucket containing the logs
    const s3LogBucket = s3.Bucket.fromBucketName(this, 'logBucket', props.logBucketName);
    this.logBucket = s3LogBucket;

    const sourceAccountRolePrincipals = props.allowedAccountIds.map((sourceAccountId) =>
      new iam.AccountPrincipal(sourceAccountId).withConditions({
        StringLike: {
          ['aws:PrincipalArn']: Arn.format({
            partition: 'aws',
            service: 'iam',
            region: '',
            resource: 'role',
            account: sourceAccountId,
            resourceName: `${props.sourceAccountRoleName}-vpc-*`,
          }),
        },
      }),
    );

    //Process the messages that come through
    const lambdaFunction = new nodejs.NodejsFunction(this, 'Processor', {
      runtime: lambda.Runtime.NODEJS_LATEST,
      handler: 'handler',
      entry: path.join(__dirname, '../function/processRecords/index.ts'),
      timeout: Duration.minutes(1),
      bundling: {
        minify: true, // minify code, defaults to false
        sourceMap: true, // include source map, defaults to false
        sourceMapMode: nodejs.SourceMapMode.INLINE, // defaults to nodeLambda.SourceMapMode.DEFAULT
        sourcesContent: false, // do not include original source into source map, defaults to true
        target: 'es2020',
        externalModules: ['aws-sdk'],
      },
    });
    const lambdaProcessor = new firehose.LambdaFunctionProcessor(lambdaFunction, {
      bufferInterval: Duration.minutes(1),
      bufferSize: Size.mebibytes(3),
      retries: 3,
    });

    // VPC flow log delivery resources
    const vpcFlowLogDestination = new firehose.DeliveryStream(this, 'VPCFlowLogDeliveryStream', {
      destination:
        new firehose.S3Bucket(s3LogBucket, {
          dataOutputPrefix: `${props.vpcFlowLogS3Prefix}/!{timestamp:yyyy/MM/dd}/`,
          errorOutputPrefix: `!{firehose:error-output-type}/!{timestamp:yyyy/MM/dd}/`,
          processor: lambdaProcessor,
        }),
    });

    new CfnOutput(this, 'VPCFlowLogDeliveryStreamArn', {
      value: vpcFlowLogDestination.deliveryStreamArn,
    });

    const crossAccountVPCFlowLogWriteRole = new iam.Role(this, 'crossAccountVPCFlowLogWriteRole', {
      roleName: 'AWSLogDeliveryFirehoseCrossAccountRole-VPCFlowLogLogs',
      assumedBy: new iam.CompositePrincipal(...sourceAccountRolePrincipals),
      inlinePolicies: {
        createCrossAccount: new iam.PolicyDocument({
          statements: [
            new iam.PolicyStatement({
              effect: iam.Effect.ALLOW,
              actions: ['iam:CreateServiceLinkedRole', 'firehose:TagDeliveryStream'],
              resources: ['*'],
            }),
          ],
        }),
      },
    });
    crossAccountVPCFlowLogWriteRole.applyRemovalPolicy(RemovalPolicy.DESTROY);

    new CfnOutput(this, 'VPCFlowLogDeliveryRoleArn', {
      value: crossAccountVPCFlowLogWriteRole.roleArn,
    });
  }
}
