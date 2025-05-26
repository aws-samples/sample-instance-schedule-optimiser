import { Arn, ArnFormat, Duration, Fn, Stack, StackProps } from 'aws-cdk-lib';
import * as ec2 from 'aws-cdk-lib/aws-ec2';
import { Instance } from 'aws-cdk-lib/aws-ec2';
import * as iam from 'aws-cdk-lib/aws-iam';
import { NagSuppressions } from 'cdk-nag';
import { Construct } from 'constructs';

interface AppStackProps extends StackProps {
  // Stack props go here

  vpcId: string;
  subnetId: string;
  applicationPermissions: {
    crossAccountIAMRoleName: string;
    glueDatabaseName: string;
    athenaWorkgroupName: string;
    s3AthenaQueryOutputBucketName: string;
    s3LogBucketName: string;
  };
}

export class AppStack extends Stack {
  constructor(scope: Construct, id: string, props: AppStackProps) {
    super(scope, id, props);

    const vpc = ec2.Vpc.fromVpcAttributes(this, 'importedVpc', {
      vpcId: props.vpcId,
      availabilityZones: ['ap-southeast-2a'],
    });

    const subnet = ec2.Subnet.fromSubnetAttributes(this, 'importedSubnet', {
      subnetId: props.subnetId,
      availabilityZone: 'ap-southeast-2a',
    });

    const appSecurityGroup = new ec2.SecurityGroup(this, 'ExpressServerSg', {
      vpc: vpc,
      allowAllOutbound: true,
      description: '443 inbound / all outbound',
      securityGroupName: 'appSecurityGroup',
    });

    const instance = new Instance(this, 'AppInstance', {
      machineImage: ec2.MachineImage.latestAmazonLinux2023({}),
      init: ec2.CloudFormationInit.fromConfigSets({
        configSets: {
          default: ['install'],
        },
        configs: {
          install: new ec2.InitConfig([
            ec2.InitFile.fromString(
              '/home/ec2-user/setupServer.sh',
              Fn.sub(`#!/bin/bash
                yum update -y
                touch ~/.bashrc
                echo "\nexport AWS_REGION=\${AWS::Region}\n" >> ~/.bashrc
                curl -o- https://raw.githubusercontent.com/nvm-sh/nvm/v0.39.3/install.sh | bash
                . ~/.nvm/nvm.sh
                nvm install 20
                `),
              {
                owner: 'ec2-user',
                mode: '000744',
              },
            ),
            ec2.InitCommand.shellCommand("sudo -u ec2-user bash -c '/home/ec2-user/setupServer.sh'"),
          ]),
        },
      }),
      initOptions: {
        timeout: Duration.minutes(2),
      },
      vpc: vpc,
      associatePublicIpAddress: false,
      vpcSubnets: {
        subnets: [subnet],
        onePerAz: false,
      },
      blockDevices: [
        {
          deviceName: '/dev/xvda',
          volume: ec2.BlockDeviceVolume.ebs(15, {
            encrypted: true,
          }),
        },
      ],
      instanceType: ec2.InstanceType.of(ec2.InstanceClass.T3, ec2.InstanceSize.MEDIUM),
      securityGroup: appSecurityGroup,
      ssmSessionPermissions: true,
    });

    NagSuppressions.addResourceSuppressions(instance, [
      {
        reason: 'Network interface is set to a private subnet in the vpc',
        id: 'AwsPrototyping-EC2InstancesInVPC',
      },
    ]);

    if (props.applicationPermissions.crossAccountIAMRoleName) {
      const assumeRole = iam.Role.fromRoleName(
        this,
        'AssumeRole',
        props.applicationPermissions.crossAccountIAMRoleName,
      );
      assumeRole.grantAssumeRole(instance.role);
    }
    const appPolicy = new iam.Policy(this, 'ApplicationRuntimePolicy', {
      document: new iam.PolicyDocument({
        statements: [
          new iam.PolicyStatement({
            sid: 'RunAthenaQueries',
            effect: iam.Effect.ALLOW,
            actions: ['athena:StartQueryExecution', 'athena:GetQueryExecution', 'athena:GetQueryResults'],
            resources: [
              Arn.format({
                partition: 'aws',
                service: 'athena',
                region: Stack.of(this).region,
                account: Stack.of(this).account,
                resource: 'workgroup',
                resourceName: props.applicationPermissions.athenaWorkgroupName,
                arnFormat: ArnFormat.SLASH_RESOURCE_NAME,
              }),
            ],
          }),
          new iam.PolicyStatement({
            sid: 'ListGlueDatabases',
            effect: iam.Effect.ALLOW,
            actions: ['glue:GetDatabase', 'glue:GetDatabases'],
            resources: [
              Arn.format({
                partition: 'aws',
                service: 'glue',
                region: Stack.of(this).region,
                account: Stack.of(this).account,
                resource: 'catalog',
                arnFormat: ArnFormat.NO_RESOURCE_NAME,
              }),
              Arn.format({
                partition: 'aws',
                service: 'glue',
                region: Stack.of(this).region,
                account: Stack.of(this).account,
                resource: 'database',
                resourceName: props.applicationPermissions.glueDatabaseName,
                arnFormat: ArnFormat.SLASH_RESOURCE_NAME,
              }),
            ],
          }),
          new iam.PolicyStatement({
            sid: 'ListGlueTables',
            effect: iam.Effect.ALLOW,
            actions: ['glue:GetTables', 'glue:GetTable'],
            resources: [
              Arn.format({
                partition: 'aws',
                service: 'glue',
                region: Stack.of(this).region,
                account: Stack.of(this).account,
                resource: 'catalog',
                arnFormat: ArnFormat.NO_RESOURCE_NAME,
              }),
              Arn.format({
                partition: 'aws',
                service: 'glue',
                region: Stack.of(this).region,
                account: Stack.of(this).account,
                resource: 'database',
                resourceName: props.applicationPermissions.glueDatabaseName,
                arnFormat: ArnFormat.SLASH_RESOURCE_NAME,
              }),
              Arn.format({
                partition: 'aws',
                service: 'glue',
                region: Stack.of(this).region,
                account: Stack.of(this).account,
                resource: 'table',
                resourceName: `${props.applicationPermissions.glueDatabaseName}/*`,
                arnFormat: ArnFormat.SLASH_RESOURCE_NAME,
              }),
            ],
          }),
          new iam.PolicyStatement({
            sid: 'ListObjectsInBucket',
            effect: iam.Effect.ALLOW,
            actions: ['s3:ListBucket', 's3:GetBucketLocation', 's3:ListBucketMultipartUploads'],
            resources: [
              Arn.format({
                partition: 'aws',
                service: 's3',
                region: '',
                account: '',
                resource: props.applicationPermissions.s3LogBucketName,
                arnFormat: ArnFormat.NO_RESOURCE_NAME,
              }),
            ],
          }),
          new iam.PolicyStatement({
            sid: 'AllObjectActions',
            effect: iam.Effect.ALLOW,
            actions: ['s3:GetObject', 's3:ListMultipartUploadParts', 's3:AbortMultipartUpload', 's3:PutObject'],
            resources: [
              Arn.format({
                partition: 'aws',
                service: 's3',
                region: '',
                account: '',
                resource: props.applicationPermissions.s3LogBucketName,
                resourceName: '*',
                arnFormat: ArnFormat.SLASH_RESOURCE_NAME,
              }),
            ],
          }),
          new iam.PolicyStatement({
            sid: 'ListObjectsInQueryBucket',
            effect: iam.Effect.ALLOW,
            actions: ['s3:ListBucket', 's3:GetBucketLocation', 's3:ListBucketMultipartUploads'],
            resources: [
              Arn.format({
                partition: 'aws',
                service: 's3',
                region: '',
                account: '',
                resource: props.applicationPermissions.s3AthenaQueryOutputBucketName,
                arnFormat: ArnFormat.NO_RESOURCE_NAME,
              }),
            ],
          }),
          new iam.PolicyStatement({
            sid: 'AllObjectActionsInQueryBucket',
            effect: iam.Effect.ALLOW,
            actions: ['s3:GetObject', 's3:ListMultipartUploadParts', 's3:AbortMultipartUpload', 's3:PutObject'],
            resources: [
              Arn.format({
                partition: 'aws',
                service: 's3',
                region: '',
                account: '',
                resource: props.applicationPermissions.s3AthenaQueryOutputBucketName,
                resourceName: '*',
                arnFormat: ArnFormat.SLASH_RESOURCE_NAME,
              }),
            ],
          }),
        ],
      }),
    });
    NagSuppressions.addResourceSuppressions(appPolicy, [
      {
        reason: 'Wildcards are necessary for function of demo, the policies are scopped to a resource path level',
        id: 'AwsPrototyping-IAMNoWildcardPermissions',
      },
    ]);

    instance.role?.attachInlinePolicy(appPolicy);
    NagSuppressions.addResourceSuppressions(instance.role, [
      {
        reason: 'Managed policies are fine for an example. The instance will have a default role created.',
        id: 'AwsPrototyping-IAMNoManagedPolicies',
      },
    ]);
  }
}
