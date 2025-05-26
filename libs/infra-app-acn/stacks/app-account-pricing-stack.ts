import { Arn, Stack, StackProps } from 'aws-cdk-lib';
import * as iam from 'aws-cdk-lib/aws-iam';
import { NagSuppressions } from 'cdk-nag';
import { Construct } from 'constructs';

interface AppAcnPricingStackProps extends StackProps {
  roleName: string;
  monitoringAccountRoleName: string;
  monitoringAccountId: string;
}

export class AppAcnPricingStack extends Stack {
  constructor(scope: Construct, id: string, props: AppAcnPricingStackProps) {
    super(scope, id, props);

    const crossAccountRole = new iam.Role(this, 'crossAccountDescribeEnvironmentRole', {
      roleName: props.roleName,
      assumedBy: new iam.AccountPrincipal(props.monitoringAccountId).withConditions({
        StringLike: {
          ['aws:PrincipalArn']: [
            Arn.format({
              partition: 'aws',
              service: 'iam',
              region: '',
              resource: 'role',
              account: props.monitoringAccountId,
              resourceName: `${props.monitoringAccountRoleName}`,
            }),
            Arn.format({
              partition: 'aws',
              service: 'sts',
              region: '',
              resource: 'assume-role',
              account: props.monitoringAccountId,
              resourceName: `${props.monitoringAccountRoleName}`,
            }),
          ],
        },
      }),
      inlinePolicies: {
        describeAccountEnivonments: new iam.PolicyDocument({
          statements: [
            new iam.PolicyStatement({
              effect: iam.Effect.ALLOW,
              actions: [
                'elasticloadbalancing:DescribeLoadBalancers',
                'ec2:DescribeInstances',
                'ec2:DescribeNetworkInterfaces',
                'elasticloadbalancing:DescribeListeners',
                'elasticloadbalancing:DescribeTargetGroups',
                'elasticloadbalancing:DescribeTargetHealth',
              ],
              resources: ['*'],
            }),
          ],
        }),
      },
    });

    NagSuppressions.addResourceSuppressions(crossAccountRole, [
      {
        reason: 'IAM role needs * on describe to list details of all resources in application account',
        id: 'AwsPrototyping-IAMNoWildcardPermissions',
      },
    ]);
  }
}
