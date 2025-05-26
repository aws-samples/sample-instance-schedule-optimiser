import { Duration, Stack, StackProps } from 'aws-cdk-lib';
import { Rule, Schedule } from 'aws-cdk-lib/aws-events';
import { LambdaFunction } from 'aws-cdk-lib/aws-events-targets';
import { Construct } from 'constructs';
import { Envs as CalculateRecommendationsEnvs } from '../functions/calculateRecommendations';
import { Envs } from '../functions/findUsageRecords';
import { getAthenaQueryPolicies } from '../utils/athena';
import { createFunction } from '../utils/functions';
import { CustomNagSuppressions } from '../utils/resource-suppressions';

interface ProcessingStackProps extends StackProps {
  workgroup: string;
  glueDatabaseName: string;
  glueCatalog: string;
  cloudTrailGlueTableName: string;
  vpcFlowLogGlueTableName: string;
  athenaQueryOutputBucketName: string;
  athenaQueryOutputKeyPrefix: string;
  infrastructureSnapshotBucketName: string;
  infrastructureSnapshotKey: string;
  rawDataBucketName: string;
  processedDataBucketName: string;
  processedDataKeyPrefix: string;
  processedRecordsGlueTableName: string;
  recommendationsReportPeriod: number;
  recommendationsNonUsagePeriod: number;
  recommendationsDataBucketName: string;
  recommendationsDataKeyPrefix: string;
}

export class ProcessingStack extends Stack {
  constructor(scope: Construct, id: string, props: ProcessingStackProps) {
    super(scope, id, props);

    // Create the lambda function to process usage records
    const findUsageRecordsFunction = createFunction(
      this,
      'findUsageRecords',
      {
        WORKGROUP: props.workgroup,
        DATABASE: props.glueDatabaseName,
        CATALOG: props.glueCatalog,
        CLOUDTRAIL_TABLE: props.cloudTrailGlueTableName,
        FLOW_LOG_TABLE: props.vpcFlowLogGlueTableName,
        QUERY_OUTPUT_BUCKET: props.athenaQueryOutputBucketName,
        QUERY_OUTPUT_PREFIX: props.athenaQueryOutputKeyPrefix,
        SNAPSHOT_BUCKET: props.infrastructureSnapshotBucketName,
        SNAPSHOT_KEY: props.infrastructureSnapshotKey,
        PROCESSED_TRAFIC_BUCKET: props.processedDataBucketName,
        PROCESSED_TRAFFIC_PREFIX: props.processedDataKeyPrefix,
      } satisfies Envs,
      {
        timeout: Duration.minutes(5),
        memorySize: 1536,
      },
    );

    // Give it permission to use Athena queries
    const athenaRequirements = getAthenaQueryPolicies(
      this,
      props.workgroup,
      props.glueDatabaseName,
      props.rawDataBucketName,
      props.processedDataBucketName,
    );
    athenaRequirements.forEach((policy) => {
      findUsageRecordsFunction.addToRolePolicy(policy);
    });

    // Automatically run it every hour
    const eventRule = new Rule(this, 'ProcessUsageRecordsTimer', {
      schedule: Schedule.rate(Duration.hours(1)),
    });
    eventRule.addTarget(new LambdaFunction(findUsageRecordsFunction));

    //
    // Recomendations
    //

    // Create a function to calculate recommended usage tags
    const calculateRecommendations = createFunction(
      this,
      'calculateRecommendations',
      {
        WORKGROUP: props.workgroup,
        DATABASE: props.glueDatabaseName,
        CATALOG: props.glueCatalog,
        CLOUDTRAIL_TABLE: props.cloudTrailGlueTableName,
        FLOW_LOG_TABLE: props.vpcFlowLogGlueTableName,
        OUTPUT_LOCATION: `s3://${props.athenaQueryOutputBucketName}/${props.athenaQueryOutputKeyPrefix}`,
        PROCESSED_TRAFIC_TABLE: props.processedRecordsGlueTableName,
        RECOMMENDATIONS_REPORT_PERIOD: props.recommendationsReportPeriod + '',
        RECOMMENDATIONS_NON_USAGE_PERIOD: props.recommendationsNonUsagePeriod + '',
        RECOMMENDATIONS_BUCKET: props.recommendationsDataBucketName,
        RECOMMENDATIONS_PREFIX: props.recommendationsDataKeyPrefix,
      } satisfies CalculateRecommendationsEnvs,
      {
        timeout: Duration.minutes(5),
        memorySize: 1536,
      },
    );

    // Give it permission to use Athena queries
    athenaRequirements.forEach((policy) => {
      calculateRecommendations.addToRolePolicy(policy);
    });

    // Automatically run it every day
    const recommendationsEventRule = new Rule(this, 'CalculateRecommendationsTimer', {
      schedule: Schedule.rate(Duration.days(1)),
    });
    recommendationsEventRule.addTarget(new LambdaFunction(calculateRecommendations));

    this.addNagSuppressions();
  }

  addNagSuppressions() {
    CustomNagSuppressions.addCommonSuppressions(this);
    CustomNagSuppressions.addResourceSuppressionsByPathRegex(
      this,
      [/.*\/ServiceRole\/DefaultPolicy\/Resource$/g],
      [
        {
          id: 'AwsPrototyping-IAMNoWildcardPermissions',
          reason: 'Wildcard permissions are resticted to resource ARNs and part of the cdk helper functions',
        },
      ],
      true,
    );
  }
}
