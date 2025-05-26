import { _InstanceType, Tag } from '@aws-sdk/client-ec2';

export type CloudTrailRecord<T> = ExpandRecursively<
  {
    eventname: string;
    eventtime: string; // 2024-08-13T17:33:28Z format
    accountId: string;
    region: string;
  } & T
>;

export type InstanceData = {
  tags: Tag[];
  instanceType: _InstanceType;
  instanceId: string;
  ipAddress: string;
  eniId: string;
  vpcId: string;
  os: string;
};

export type Instances = InstanceData & {
  applicationId: string;
};

export type ENI = {
  ipAddress: string;
  eniId: string;
  loadBalancerName: string;
  loadBalancerId: string;
  vpcId: string;
};

export type ELB = {
  loadBalancerName: string;
  loadBalancerArn: string;
  vpcId: string;
};

export type Listener = {
  port: string;
  listenerArn: string;
  loadBalancerArn: string;
  targetGroupArn: string;
};

export type TargetGroup = {
  port: string;
  targetGroupName: string;
  targetGroupArn: string;
};

export type Targets = {
  targets: string[];
  targetGroupArn: string;
};

export type RecordAccountDetails = {
  accountId: string;
  region: string;
  vpcId: string;
};

type RecordAccountChangeDetails = {
  from?: number;
};

export type ApplicationIpAddressRecord =
  | {
      type: 'elb';
      applicationId: string;
      ipAddress: string;
      port: string;
      vpcId: string;
    }
  | ({
      type: 'instance';
      ipAddress: string;
    } & Omit<Instances, 'tags'>);

export type ApplicationIpAddressRecordWithRegion = ApplicationIpAddressRecord & RecordAccountDetails;
export type CloudTrailChangeRecord = ApplicationIpAddressRecordWithRegion & RecordAccountChangeDetails;

export type ApplicationTargetArray = ApplicationIpAddressRecord[];
export type ApplicationTargetChangeArray = CloudTrailChangeRecord[];

export type SingleIPCurrentRecord = ApplicationIpAddressRecordWithRegion;
export type MultipleIPChangeRecords = (ApplicationIpAddressRecordWithRegion & RecordAccountChangeDetails)[];

export type AccountApplicationIpMap<T extends 'current' | 'change'> = {
  [accountId: string]: {
    [region: string]: {
      [vpcId: string]: {
        [ipAddress: string]: T extends 'current' ? SingleIPCurrentRecord : MultipleIPChangeRecords;
      };
    };
  };
};

// Account, Region, Vpc, Ip Map = ARVI Map
export type ARVIMap<T> = {
  [accountId: string]: {
    [region: string]: {
      [vpcId: string]: {
        [ipAddress: string]: T;
      };
    };
  };
};

export type AthenaQueryConfig = {
  workgroup: string;
  databaseName: string;
  catalogName: string;
  outputLocation: string;
  // s3QueryOutputBucketName: string;
  // s3QueryOutputBucketPrefix: string;
};

export type CrossAccountConfig = {
  awsAccountId: string;
  crossAccountRoleName: string;
  regions: string[];
}[];

export type Expand<T> = T extends (...args: infer A) => infer R
  ? (...args: Expand<A>) => Expand<R>
  : T extends infer O
    ? { [K in keyof O]: O[K] }
    : never;

export type ExpandRecursively<T> = T extends (...args: infer A) => infer R
  ? (...args: ExpandRecursively<A>) => ExpandRecursively<R>
  : T extends object
    ? T extends infer O
      ? { [K in keyof O]: ExpandRecursively<O[K]> }
      : never
    : T;

export type ApplicationUsageRecord = ExpandRecursively<
  RecordAccountDetails & {
    applicationId: string;
    instanceId: string;
    ipAddress: string;
    fromIpAddress: string;
    fromApplicationId?: string;
    elbId?: string;
    port?: string;
    eniId: string;
  }
>;
