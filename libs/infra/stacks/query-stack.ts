import { Fn, Stack, StackProps } from 'aws-cdk-lib';
import { CfnTable } from 'aws-cdk-lib/aws-glue';
import { Construct } from 'constructs';
import { ProcessedTrafficRecord } from '../functions/findUsageRecords';

interface QueryStackProps extends StackProps {
  // Stack props go here
  glueDatabaseName: string;
  glueTableName: string;
  bucketName: string;
  bucketKeyPrefix: string;
}

export class QueryStack extends Stack {
  constructor(scope: Construct, id: string, props: QueryStackProps) {
    super(scope, id, props);
    type KeysOfUnion<T> = T extends T ? keyof T : never;
    type ProcessedRecordColumnNames = KeysOfUnion<ProcessedTrafficRecord>;
    type Items = (Omit<CfnTable.ColumnProperty, 'name'> & { name: ProcessedRecordColumnNames })[];
    const processedRecordColumns: Items = [
      {
        name: 'ipAddress',
        type: 'string',
      },
      {
        name: 'instanceType',
        type: 'string',
      },
      {
        name: 'instanceId',
        type: 'string',
      },
      {
        name: 'eniId',
        type: 'string',
      },
      {
        name: 'vpcId',
        type: 'string',
      },
      {
        name: 'applicationId',
        type: 'string',
      },
      {
        name: 'recordType',
        type: 'string',
      },
      {
        name: 'fromApplication',
        type: 'struct<type:string,applicationId:string,ipAddress:string,port:string,vpcId:string,eniId:string,instanceType:string,instanceId:string>',
      },
      {
        name: 'timestamp',
        type: 'string',
      },
      {
        name: 'type',
        type: 'string',
      },
      {
        name: 'port',
        type: 'string',
      },
      {
        name: 'accountId',
        type: 'string',
      },
      {
        name: 'region',
        type: 'string',
      },
    ];

    new CfnTable(this, 'ProcessedRecordsTable', {
      databaseName: props.glueDatabaseName,
      catalogId: Stack.of(this).account,

      tableInput: {
        tableType: 'EXTERNAL_TABLE',
        name: props.glueTableName,
        parameters: {
          classification: 'json',
          EXTERNAL: 'true',
          'projection.enabled': 'false',
          'storage.location.template': Fn.join('', ['s3:/', props.bucketName, '/', props.bucketKeyPrefix]),
        },
        partitionKeys: [],
        storageDescriptor: {
          outputFormat: 'org.apache.hadoop.hive.ql.io.HiveIgnoreKeyTextOutputFormat',
          inputFormat: 'org.apache.hadoop.mapred.TextInputFormat',
          location: Fn.join('', ['s3://', props.bucketName, '/', props.bucketKeyPrefix]),
          serdeInfo: {
            parameters: {
              'serialization.format': '1',
            },
            serializationLibrary: 'org.apache.hive.hcatalog.data.JsonSerDe',
          },
          columns: processedRecordColumns,
        },
      },
    });
  }
}
