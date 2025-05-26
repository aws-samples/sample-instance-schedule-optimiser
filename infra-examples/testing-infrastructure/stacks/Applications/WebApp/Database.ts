import { Stack, StackProps } from "aws-cdk-lib";
import * as ec2 from "aws-cdk-lib/aws-ec2";
import * as rds from "aws-cdk-lib/aws-rds";
import { Construct } from "constructs";
import * as ssm from "aws-cdk-lib/aws-ssm";

interface DatabaseStackProps extends StackProps {
  vpc: ec2.IVpc;
}

export class DatabaseStack extends Stack {
  cluster: rds.IDatabaseCluster;
  securityGroup: ec2.ISecurityGroup;
  clusterArn: string;
  clusterSecretArn: string;
  databaseArnParamArn: string;
  secretArnParamArn: string;

  constructor(scope: Construct, id: string, props: DatabaseStackProps) {
    super(scope, id, props);

    const rdsSecurityGroup = new ec2.SecurityGroup(this, "rds-security-group", {
      vpc: props.vpc,
      securityGroupName: "rds-security-group",
      description: "Security group for RDS",
    });

    const writerInstance = rds.ClusterInstance.provisioned("writer-instance", {
      instanceType: ec2.InstanceType.of(
        ec2.InstanceClass.R6G,
        ec2.InstanceSize.LARGE
      ),
      instanceIdentifier: "writer-instance",
      publiclyAccessible: false,
    });

    const readerInstance = rds.ClusterInstance.provisioned("reader-instance", {
      instanceType: ec2.InstanceType.of(
        ec2.InstanceClass.R6G,
        ec2.InstanceSize.LARGE
      ),
      instanceIdentifier: "reader-instance",
      publiclyAccessible: false,
    });

    const engineVersion = rds.AuroraPostgresEngineVersion.VER_16_2;

    const cluster = new rds.DatabaseCluster(this, "AuroraPostgresCluster", {
      engine: rds.DatabaseClusterEngine.auroraPostgres({
        version: engineVersion,
      }),
      vpc: props.vpc,
      vpcSubnets: { subnetType: ec2.SubnetType.PUBLIC },
      clusterIdentifier: "sample",
      writer: writerInstance,
      readers: [readerInstance],
      credentials: rds.Credentials.fromGeneratedSecret("sampleadmin", {}),
      storageEncrypted: true,
      securityGroups: [rdsSecurityGroup],
      enableDataApi: true,
    });
    this.clusterSecretArn = cluster.secret!.secretArn;
    this.clusterArn = cluster.clusterArn;

    const databaseArnParamArn = new ssm.StringParameter(
      this,
      "databaseArnParam",
      {
        parameterName: "webAppDatabaseArn",
        stringValue: cluster.clusterArn,
      }
    );

    const secretArnParam = new ssm.StringParameter(
      this,
      "databaseSecretArnParam",
      {
        parameterName: "webAppDatabaseSecretArn",
        stringValue: cluster.secret!.secretArn,
      }
    );

    this.databaseArnParamArn = databaseArnParamArn.parameterArn;
    this.secretArnParamArn = secretArnParam.parameterArn;
    this.cluster = cluster;
    this.securityGroup = rdsSecurityGroup;
  }
}
