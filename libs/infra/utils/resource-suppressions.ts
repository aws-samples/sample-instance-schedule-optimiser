import { PDKNag } from '@aws/pdk/pdk-nag';
import { Resource, Stack } from 'aws-cdk-lib';
import { NagPackSuppression } from 'cdk-nag';
import { NagSuppressions } from 'cdk-nag/lib/nag-suppressions';

export function getResourcePrefix(resource: Resource) {
  return `/${PDKNag.getStackPrefix(resource.stack)}${resource.node.id}`;
}

export class CustomNagSuppressions {
  static addCommonSuppressions(stack: Stack) {
    NagSuppressions.addResourceSuppressions(
      stack,
      [
        {
          id: 'AwsPrototyping-IAMNoManagedPolicies',
          reason: 'Lambda basic execution role grants cloudwatch logging permissions',
          appliesTo: [
            {
              regex: `/^Policy::arn:${PDKNag.getStackPartitionRegex(
                stack,
              )}:iam::aws:policy/service-role/AWSLambdaBasicExecutionRole$/g`,
            },
          ],
        },
        {
          id: 'AwsPrototyping-IAMNoWildcardPermissions',
          reason: 'S3 Permissions have been scoped to appropriate buckets',
          appliesTo: [
            {
              regex: `/^Action::s3:.*$/g`,
            },
          ],
        },
      ],
      true,
    );
  }

  /**
   * Add cdk-nag suppressions to a CfnResource and optionally its children via its path.
   * May be folded into cdk-nag in future: https://github.com/cdklabs/cdk-nag/issues/1373
   * @param stack The Stack the construct belongs to
   * @param pathRegexes The path(s) to the construct in the provided stack
   * @param suppressions A list of suppressions to apply to the resource
   * @param applyToChildren Apply the suppressions to children CfnResources  (default:false)
   */
  static addResourceSuppressionsByPathRegex(
    stack: Stack,
    pathRegexes: RegExp | RegExp[],
    suppressions: NagPackSuppression[],
    applyToChildren = false,
  ): void {
    const pathArray: RegExp[] = Array.isArray(pathRegexes) ? pathRegexes : [pathRegexes];
    if (pathArray.length === 0) {
      throw new Error(`Path cannot be an empty array.`);
    }

    const allStackNodes = stack.node.findAll();

    pathArray.forEach(function testPath(p) {
      let added = false;
      for (const child of allStackNodes) {
        if (p.test(child.node.path)) {
          NagSuppressions.addResourceSuppressions(child, suppressions, applyToChildren);
          added = true;
        }
      }
      if (!added) {
        console.warn(
          `Suppression path "${p}" did not match any resource. This can occur when a resource does not exist or if a suppression is applied before a resource is created.`,
        );
      }
    });
  }
}
