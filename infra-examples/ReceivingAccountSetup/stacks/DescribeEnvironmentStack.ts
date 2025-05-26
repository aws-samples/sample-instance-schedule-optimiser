import { App, Stack, StackProps, Arn } from 'aws-cdk-lib';
import * as iam from 'aws-cdk-lib/aws-iam';

interface DescribeEnvironmentStackProps extends StackProps {
  allowedAccountIds: string[];
  sourceAccountDescribeEnvironmentRoleName: string;
}

export class DescribeEnvironmentStack extends Stack {
  constructor(scope: App, id: string, props: DescribeEnvironmentStackProps) {
    super(scope, id, props);

    const sourceAccountDescribeRoles = props.allowedAccountIds.map(
      (sourceAccountId) =>
        Arn.format({
          partition: 'aws',
          service: 'iam',
          region: '',
          resource: 'role',
          account: sourceAccountId,
          resourceName: `${props.sourceAccountDescribeEnvironmentRoleName}`,
        })
    );

    new iam.Role(this, 'crossAccountDescribeEnvironmentRole', {
      roleName: props.sourceAccountDescribeEnvironmentRoleName,
      assumedBy: new iam.AccountRootPrincipal(),
      inlinePolicies: {
        createCrossAccount: new iam.PolicyDocument({
          statements: [
            new iam.PolicyStatement({
              effect: iam.Effect.ALLOW,
              actions: ['sts:AssumeRole'],
              resources: sourceAccountDescribeRoles,
            }),
          ],
        }),
      },
    });
  }
}
