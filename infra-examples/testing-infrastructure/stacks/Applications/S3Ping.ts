import { Duration, Stack, StackProps } from "aws-cdk-lib";
import { Construct } from "constructs";
import { addTags } from "./Applications";
import * as ec2 from "aws-cdk-lib/aws-ec2";
import * as iam from "aws-cdk-lib/aws-iam";

interface S3PingStackProps extends StackProps {
  subnet: ec2.ISubnet;
  vpc: ec2.IVpc;
}

export class S3PingStack extends Stack {
  constructor(scope: Construct, id: string, props: S3PingStackProps) {
    super(scope, id, props);

    const noInboundAllOutboundSecurityGroup = new ec2.SecurityGroup(
      this,
      "NoInboundAllOutboundSecurityGroup",
      {
        vpc: props.vpc,
        allowAllOutbound: true,
        description: "No inbound / all outbound",
        securityGroupName: "noInboundAllOutboundSecurityGroupS3Ping",
      }
    );

    const instance = new ec2.Instance(this, "S3Ping", {
      machineImage: ec2.MachineImage.latestAmazonLinux2({}),
      init: ec2.CloudFormationInit.fromConfigSets({
        configSets: {
          default: ["install"],
        },
        configs: {
          install: new ec2.InitConfig([
            ec2.InitFile.fromString(
              "/home/ec2-user/pingS3.sh",
              "#!/bin/bash\naws s3 ls",
              {
                owner: "ec2-user",
                mode: "000744",
              }
            ),
            ec2.InitFile.fromString(
              "/tmp/mycrontab.txt",
              "*/5 * * * * /home/ec2-user/pingS3.sh\n"
            ),
            ec2.InitCommand.shellCommand(
              "sudo -u ec2-user bash -c 'crontab /tmp/mycrontab.txt'"
            ),
          ]),
        },
      }),
      initOptions: {
        timeout: Duration.minutes(2),
      },
      vpc: props.vpc,
      vpcSubnets: {
        subnets: [props.subnet],
        onePerAz: false,
      },
      blockDevices: [
        {
          deviceName: "/dev/xvda",
          volume: ec2.BlockDeviceVolume.ebs(15, {
            encrypted: true,
          }),
        },
      ],
      instanceType: ec2.InstanceType.of(
        ec2.InstanceClass.T3,
        ec2.InstanceSize.SMALL
      ),
      securityGroup: noInboundAllOutboundSecurityGroup,
      ssmSessionPermissions: true,
    });

    instance.addToRolePolicy(
      new iam.PolicyStatement({
        effect: iam.Effect.ALLOW,
        actions: ["s3:ListAllMyBuckets", "s3:GetBucketLocation"],
        resources: ["arn:aws:s3:::*"],
      })
    );

    addTags(instance, {
      applicationID: "S3Ping",
      powerMgt: "24X7",
      environment: "Development",
    });
  }
}
