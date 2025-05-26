import { Stack, StackProps } from 'aws-cdk-lib';
import { Construct } from 'constructs';
import { StaticWebsite } from '@aws/pdk/static-website';
import { StringParameter } from 'aws-cdk-lib/aws-ssm';
import { NagSuppressions } from 'cdk-nag';
import { RuntimeConfig } from '..';
import * as path from 'path';

interface FrontendStackProps extends StackProps {
  userPoolId: string;
  userPoolClientId: string;
  identityPoolId: string;
  apiUrl: string;
}

export class FrontendStack extends Stack {
  constructor(scope: Construct, id: string, props: FrontendStackProps) {
    super(scope, id, props);

    const crossStackReference = (referenceId: string, value: string) =>
      new StringParameter(this, referenceId, {
        stringValue: value,
      }).stringValue;

    const runtimeConfig: RuntimeConfig = {
      region: Stack.of(this).region,
      identityPoolId: crossStackReference('identityPoolId', props.identityPoolId),
      userPoolId: crossStackReference('userPoolId', props.userPoolId),
      userPoolWebClientId: crossStackReference('userPoolWebClientId', props.userPoolClientId),
      apiUrl: crossStackReference('apiUrl', props.apiUrl),
    };

    const frontend = new StaticWebsite(this, 'StaticWebsite', {
      websiteContentPath: path.resolve(__dirname, '../../../dist/apps/frontend'),
      runtimeOptions: {
        jsonPayload: runtimeConfig,
      },
    });

    NagSuppressions.addResourceSuppressions(
      frontend.cloudFrontDistribution,
      [
        {
          id: 'AwsPrototyping-CloudFrontDistributionGeoRestrictions',
          reason: 'Demo needs to be accessed by team members overseas',
        },
      ],
      true,
    );
  }
}
