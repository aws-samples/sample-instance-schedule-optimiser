import { getConfig } from '@cost-optimiser/helpers';
import { Arn, ArnFormat, CfnOutput, Stack, StackProps } from 'aws-cdk-lib';
import {
  AuthorizationType,
  ApiKeySourceType,
  LambdaIntegration,
  RestApi,
  CognitoUserPoolsAuthorizer,
  Cors,
} from 'aws-cdk-lib/aws-apigateway';

import { UserPool } from 'aws-cdk-lib/aws-cognito';
import { CorsHttpMethod } from 'aws-cdk-lib/aws-apigatewayv2';
import {
  ArnPrincipal,
  Effect,
  ManagedPolicy,
  PolicyDocument,
  PolicyStatement,
  Role,
  ServicePrincipal,
} from 'aws-cdk-lib/aws-iam';
import { NagSuppressions } from 'cdk-nag';
import { Construct } from 'constructs';
import { Envs as CurrentPricingEnv } from '../functions/getCurrentApplicationCost';
import { Envs as GetLastRunEnv } from '../functions/getLastRun';
import { Envs as GetRecommendationsEnv } from '../functions/getRecommendations';
import { Envs as RunQueryEnvs } from '../functions/queryUsage';
import { getAthenaQueryPolicies } from '../utils/athena';
import { createFunction } from '../utils/functions';
import { CustomNagSuppressions } from '../utils/resource-suppressions';

interface APIStackProps extends StackProps {
  workgroup: string;
  glueDatabase: string;
  catalog: string;
  processedRecordsGlueTableName: string;
  sourceDataBucket: string;
  resultsBucket: string;
  s3QueryOutputLocation: string;
  processedDataBucketName: string;
  processedDataKeyPrefix: string;
  recommendationsDataBucketName: string;
  recommendationsDataKeyPrefix: string;
  crossAccountRoleName: string;
  userPoolId: string;
}

export class APIStack extends Stack {
  public readonly api: RestApi;

  constructor(scope: Construct, id: string, props: APIStackProps) {
    super(scope, id, props);

    const userPool = UserPool.fromUserPoolId(this, 'UserPool', props.userPoolId);
    const cognitoUPAuthorizer = new CognitoUserPoolsAuthorizer(this, 'Authorizer', {
      cognitoUserPools: [userPool],
    });

    // Create the Rest API
    const api = new RestApi(this, 'DashboardApi', {
      defaultCorsPreflightOptions: {
        allowHeaders: ['Content-Type', 'X-Amz-Date', 'Authorization', 'X-Api-Key'],
        allowMethods: [CorsHttpMethod.OPTIONS, CorsHttpMethod.GET, CorsHttpMethod.POST],
        allowCredentials: true,
        allowOrigins: Cors.ALL_ORIGINS,
      },
      defaultMethodOptions: {
        authorizationType: AuthorizationType.COGNITO,
        authorizer: cognitoUPAuthorizer,
      },
    });
    this.api = api;

    // Export the API url and API key so it can be used on the frontend
    new CfnOutput(this, 'APIURL', {
      value: api.url,
    });

    this.addQueryFunction(api, props);
    this.addGetLastRunFunction(api, props);
    this.addGetRecommendationsFunction(api, props);
    this.addGetApplicationPricingFunction(api, props);

    this.addNagSuppressions(api);
  }

  addQueryFunction(api: RestApi, props: APIStackProps) {
    // Create the lambda function to query athena
    const runQueryFunction = createFunction(this, 'queryUsage', {
      WORKGROUP: props.workgroup,
      DATABASE: props.glueDatabase,
      CATALOG: 'AwsDataCatalog',
      PROCESSED_TRAFFIC_TABLE: props.processedRecordsGlueTableName,
      OUTPUT_LOCATION: `s3://${props.resultsBucket}/${props.s3QueryOutputLocation}`,
    } satisfies RunQueryEnvs);

    // Attach all the policies needed for a lambda function to query athena
    const queryPolicies = getAthenaQueryPolicies(
      this,
      props.workgroup,
      props.glueDatabase,
      props.sourceDataBucket,
      props.resultsBucket,
    );

    queryPolicies.forEach((policy) => {
      runQueryFunction.addToRolePolicy(policy);
    });

    // Add the lambda function to the Rest API
    const runQueryIntegration = new LambdaIntegration(runQueryFunction);
    const queryResource = api.root.addResource('query');
    queryResource.addMethod('POST', runQueryIntegration);
  }

  addGetLastRunFunction(api: RestApi, props: APIStackProps) {
    // Create the lambda function to query athena
    const lastRunFunction = createFunction(this, 'getLastRun', {
      PROCESSED_TRAFIC_BUCKET: props.processedDataBucketName,
      PROCESSED_TRAFFIC_PREFIX: props.processedDataKeyPrefix,
    } satisfies GetLastRunEnv);

    // Add permission to read the processed traffic bucket
    lastRunFunction.addToRolePolicy(
      new PolicyStatement({
        sid: 'ReadSourceBucket',
        effect: Effect.ALLOW,
        actions: ['s3:ListBucket'],
        resources: [
          Arn.format({
            partition: 'aws',
            service: 's3',
            account: '',
            region: '',
            resource: props.processedDataBucketName,
            arnFormat: ArnFormat.NO_RESOURCE_NAME,
          }),
        ],
      }),
    );
    lastRunFunction.addToRolePolicy(
      new PolicyStatement({
        sid: 'GetSourceBucketData',
        effect: Effect.ALLOW,
        actions: ['s3:GetObject'],
        resources: [
          Arn.format({
            partition: 'aws',
            service: 's3',
            account: '',
            region: '',
            resource: props.processedDataBucketName,
            resourceName: `${props.processedDataKeyPrefix}*`,
            arnFormat: ArnFormat.SLASH_RESOURCE_NAME,
          }),
        ],
      }),
    );

    // Add the lambda function to the Rest API
    const lastRunIntegration = new LambdaIntegration(lastRunFunction);
    const infoResource = api.root.addResource('info');
    infoResource.addMethod('GET', lastRunIntegration);
  }

  addGetRecommendationsFunction(api: RestApi, props: APIStackProps) {
    // Create the lambda function to query athena
    const getRecommendationsFunction = createFunction(this, 'getRecommendations', {
      RECOMMENDATIONS_BUCKET: props.recommendationsDataBucketName,
      RECOMMENDATIONS_PREFIX: props.recommendationsDataKeyPrefix,
    } satisfies GetRecommendationsEnv);

    // Add permission to read the processed traffic bucket
    getRecommendationsFunction.addToRolePolicy(
      new PolicyStatement({
        sid: 'ReadSourceBucket',
        effect: Effect.ALLOW,
        actions: ['s3:ListBucket'],
        resources: [
          Arn.format({
            partition: 'aws',
            service: 's3',
            account: '',
            region: '',
            resource: props.recommendationsDataBucketName,
            arnFormat: ArnFormat.NO_RESOURCE_NAME,
          }),
        ],
      }),
    );
    getRecommendationsFunction.addToRolePolicy(
      new PolicyStatement({
        sid: 'GetSourceBucketData',
        effect: Effect.ALLOW,
        actions: ['s3:GetObject'],
        resources: [
          Arn.format({
            partition: 'aws',
            service: 's3',
            account: '',
            region: '',
            resource: props.recommendationsDataBucketName,
            resourceName: `${props.recommendationsDataKeyPrefix}*`,
            arnFormat: ArnFormat.SLASH_RESOURCE_NAME,
          }),
        ],
      }),
    );

    // Add the lambda function to the Rest API
    const getRecommendationsIntegration = new LambdaIntegration(getRecommendationsFunction);
    const infoResource = api.root.addResource('recommendations');
    infoResource.addMethod('GET', getRecommendationsIntegration);
  }

  addNagSuppressions(api: RestApi) {
    CustomNagSuppressions.addCommonSuppressions(this);
    NagSuppressions.addResourceSuppressions(
      api,
      [
        {
          id: 'AwsPrototyping-IAMNoManagedPolicies',
          reason: "Managed policies aren't a problem for CDK built in constructs",
        },
        {
          id: 'AwsPrototyping-APIGWRequestValidation',
          reason: 'Request validation is not required, lambda functions contain validators in their handler',
        },
        {
          id: 'AwsPrototyping-APIGWAssociatedWithWAF',
          reason: "WAF isn't required for this application, API Gateway will be removed prior to production",
        },
        {
          id: 'AwsPrototyping-APIGWAuthorization',
          reason: 'The API has an API key enabled at the top level',
        },
        {
          id: 'AwsPrototyping-CognitoUserPoolAPIGWAuthorizer',
          reason: 'Congito is not an approved service. API Gateway will be removed prior to production',
        },
      ],
      true,
    );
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

  addGetApplicationPricingFunction(api: RestApi, props: APIStackProps) {
    // Give the function permission to assume roles in different accounts
    const crossAccountConfig = getConfig().crossAccountConfig;
    if (!crossAccountConfig) {
      throw new Error(`Unable to get cross account config from config file`);
    }

    // Create a role in the current account that allows it to assume the cross account role in each of the application accounts
    const appAccountDescribeRoles = crossAccountConfig.map((account) =>
      Arn.format({
        partition: 'aws',
        service: 'iam',
        region: '',
        resource: 'role',
        account: account.awsAccountId,
        resourceName: account.crossAccountRoleName,
      }),
    );

    console.log(`${appAccountDescribeRoles.length} assume roles added to pricing function`);

    const lambdaPricingFnRole = new Role(this, 'getCurrentApplicationCostRole', {
      assumedBy: new ServicePrincipal('lambda.amazonaws.com'),
      managedPolicies: [
        ManagedPolicy.fromAwsManagedPolicyName('service-role/AWSLambdaVPCAccessExecutionRole'),
        ManagedPolicy.fromAwsManagedPolicyName('service-role/AWSLambdaBasicExecutionRole'),
      ],
    });

    NagSuppressions.addResourceSuppressions(
      lambdaPricingFnRole,
      [
        {
          id: 'AwsPrototyping-IAMNoManagedPolicies',
          reason: 'Managed policies used are the defaults for lambda functions and do not pose a security risk',
        },
        {
          id: 'AwsPrototyping-IAMNoWildcardPermissions',
          reason: 'Wildcard permissions are required for pricing api',
        },
      ],
      true,
    );

    const crossAccountDescribeRole = new Role(this, 'crossAccountDescribeEnvironmentRole', {
      roleName: props.crossAccountRoleName,
      assumedBy: new ArnPrincipal(lambdaPricingFnRole.roleArn),
      inlinePolicies: {
        createCrossAccount: new PolicyDocument({
          statements: [
            new PolicyStatement({
              effect: Effect.ALLOW,
              actions: ['sts:AssumeRole'],
              resources: appAccountDescribeRoles,
            }),
          ],
        }),
      },
    });

    // Create the lambda function to query cross account instances and pricing api
    const getCurrentApplicationCostFunction = createFunction(
      this,
      'getCurrentApplicationCost',
      {
        CROSS_ACCOUNT_ROLE: props.crossAccountRoleName,
      } satisfies CurrentPricingEnv,
      {
        role: lambdaPricingFnRole,
      },
    );

    // Give the function permission to assume the role that has permission to assume other roles in the applicaiton accounts
    getCurrentApplicationCostFunction.addToRolePolicy(
      new PolicyStatement({
        effect: Effect.ALLOW,
        actions: ['sts:AssumeRole'],
        resources: [crossAccountDescribeRole.roleArn],
      }),
    );

    // crossAccountDescribeRole.grantAssumeRole(getCurrentApplicationCostFunction.grantPrincipal);

    // Give the function permission to call the pricing API
    getCurrentApplicationCostFunction.addToRolePolicy(
      new PolicyStatement({
        effect: Effect.ALLOW,
        actions: ['pricing:GetProducts'],
        resources: ['*'],
      }),
    );

    CustomNagSuppressions.addResourceSuppressionsByPathRegex(
      this,
      [/.*\/getCurrentApplicationCostRole\/DefaultPolicy\/Resource$/g],
      [
        {
          id: 'AwsPrototyping-IAMNoWildcardPermissions',
          reason: 'Wildcard permissions are required for pricing api and lambda function execution',
        },
      ],
      true,
    );

    // Add the pricing function to the API under GET /pricing
    const runQueryIntegration = new LambdaIntegration(getCurrentApplicationCostFunction);
    const queryResource = api.root.addResource('pricing');
    queryResource.addMethod('GET', runQueryIntegration);
  }
}
