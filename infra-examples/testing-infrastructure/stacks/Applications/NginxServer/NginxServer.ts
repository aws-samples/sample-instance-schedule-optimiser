import {
  CfnOutput,
  Duration,
  RemovalPolicy,
  Stack,
  StackProps,
} from "aws-cdk-lib";
import { Construct } from "constructs";
import { addTags } from "../Applications";
import * as ec2 from "aws-cdk-lib/aws-ec2";
import { NagSuppressions } from "cdk-nag";
import * as path from "path";

interface NginxServerStackProps extends StackProps {
  subnet: ec2.ISubnet;
  vpc: ec2.IVpc;
  authSecurityGroup: ec2.ISecurityGroup;
}

export class NginxServerStack extends Stack {
  constructor(scope: Construct, id: string, props: NginxServerStackProps) {
    super(scope, id, props);

    const nginxServerSg = new ec2.SecurityGroup(this, "NginxServerSg", {
      vpc: props.vpc,
      allowAllOutbound: true,
      description: "80 inbound / all outbound",
      securityGroupName: "nginxServerSg",
    });

    props.authSecurityGroup.addIngressRule(nginxServerSg, ec2.Port.HTTP);

    nginxServerSg.applyRemovalPolicy(RemovalPolicy.DESTROY);
    nginxServerSg.addIngressRule(ec2.Peer.anyIpv4(), ec2.Port.tcp(3000));
    NagSuppressions.addResourceSuppressions(nginxServerSg, [
      {
        reason: "Open to all ip addresses by design, it's a public web server",
        id: "AwsPrototyping-EC2RestrictedInbound",
      },
    ]);

    const instance = new ec2.Instance(this, "NginxServer", {
      machineImage: ec2.MachineImage.latestAmazonLinux2023({}),
      init: ec2.CloudFormationInit.fromConfigSets({
        configSets: {
          default: ["install", "configure"],
        },
        configs: {
          install: new ec2.InitConfig([
            ec2.InitCommand.shellCommand("sudo yum update -y"),
            ec2.InitPackage.yum("nginx"),
            ec2.InitFile.fromString(
              "/usr/share/nginx/html/index.html",
              `<title>Web app</title><h1>Welcome to the demo webapp</h1>`,
              {
                owner: "root",
                mode: "000644",
              }
            ),
          ]),
          configure: new ec2.InitConfig([
            ec2.InitFile.fromFileInline(
              "/etc/nginx/nginx.conf",
              path.resolve(__dirname, "./nginx.conf")
            ),
            ec2.InitService.enable("nginx", {
              enabled: true,
              ensureRunning: true,
              serviceRestartHandle: new ec2.InitServiceRestartHandle(),
              serviceManager: ec2.ServiceManager.SYSTEMD,
            }),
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
        ec2.InstanceSize.MEDIUM
      ),
      securityGroup: nginxServerSg,
      ssmSessionPermissions: true,
    });

    addTags(instance, {
      applicationID: "NginxServer",
      powerMgt: "24X7",
      environment: "Development",
    });

    const elasticIP = new ec2.CfnEIP(this, "ElasticIP", {
      instanceId: instance.instanceId,
    });

    new CfnOutput(this, "EIP", {
      value: elasticIP.attrPublicIp,
    });
  }
}
