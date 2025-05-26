import { Arn, ArnFormat, Stack } from 'aws-cdk-lib';
import { Effect, PolicyStatement } from 'aws-cdk-lib/aws-iam';

export function getAthenaQueryPolicies(
  stack: Stack,
  workgroup: string,
  glueDatabaseName: string,
  sourceBucketName: string,
  resultsBucketName: string,
): PolicyStatement[] {
  return [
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
          resource: sourceBucketName,
          arnFormat: ArnFormat.NO_RESOURCE_NAME,
        }),
      ],
    }),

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
          resource: sourceBucketName,
          resourceName: '*',
          arnFormat: ArnFormat.SLASH_RESOURCE_NAME,
        }),
      ],
    }),

    new PolicyStatement({
      sid: 'PlaceResults',
      effect: Effect.ALLOW,
      actions: [
        's3:GetBucketLocation',
        's3:GetObject',
        's3:ListBucket',
        's3:ListBucketMultipartUploads',
        's3:AbortMultipartUpload',
        's3:PutObject',
        's3:ListMultipartUploadParts',
      ],
      resources: [
        Arn.format({
          partition: 'aws',
          service: 's3',
          account: '',
          region: '',
          resource: resultsBucketName,
          arnFormat: ArnFormat.NO_RESOURCE_NAME,
        }),
        Arn.format({
          partition: 'aws',
          service: 's3',
          account: '',
          region: '',
          resource: resultsBucketName,
          resourceName: '*',
          arnFormat: ArnFormat.SLASH_RESOURCE_NAME,
        }),
      ],
    }),
    new PolicyStatement({
      sid: 'PerformAthenaQuery',
      effect: Effect.ALLOW,
      actions: ['athena:StartQueryExecution', 'athena:GetQueryExecution', 'athena:GetQueryResults'],
      resources: [
        Arn.format(
          {
            service: 'athena',
            resource: 'workgroup',
            resourceName: workgroup,
            arnFormat: ArnFormat.SLASH_RESOURCE_NAME,
          },
          stack,
        ),
      ],
    }),
    new PolicyStatement({
      sid: 'GetDatabase',
      effect: Effect.ALLOW,
      actions: [
        'glue:GetDatabase',
        'glue:GetDatabases',
        'glue:GetTable',
        'glue:GetTables',
        'glue:GetPartition',
        'glue:GetPartitions',
        'glue:BatchGetPartition',
      ],
      resources: [
        Arn.format(
          {
            service: 'glue',
            resource: 'catalog',
            arnFormat: ArnFormat.NO_RESOURCE_NAME,
          },
          stack,
        ),
        Arn.format(
          {
            service: 'glue',
            resource: 'database',
            resourceName: glueDatabaseName,
            arnFormat: ArnFormat.SLASH_RESOURCE_NAME,
          },
          stack,
        ),
        Arn.format(
          {
            service: 'glue',
            resource: 'database',
            resourceName: `${glueDatabaseName}/*`,
            arnFormat: ArnFormat.SLASH_RESOURCE_NAME,
          },
          stack,
        ),
        Arn.format(
          {
            service: 'glue',
            resource: 'table',
            resourceName: `${glueDatabaseName}/*`,
            arnFormat: ArnFormat.SLASH_RESOURCE_NAME,
          },
          stack,
        ),
      ],
    }),
  ];
}
