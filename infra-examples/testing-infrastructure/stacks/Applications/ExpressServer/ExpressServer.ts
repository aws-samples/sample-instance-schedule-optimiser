import {
  CfnOutput,
  Duration,
  Fn,
  RemovalPolicy,
  Stack,
  StackProps,
} from "aws-cdk-lib";
import { Construct } from "constructs";
import { addTags } from "../Applications";
import * as ec2 from "aws-cdk-lib/aws-ec2";
import * as ssm from "aws-cdk-lib/aws-ssm";
import * as iam from "aws-cdk-lib/aws-iam";
import * as path from "path";
import { NagSuppressions } from "cdk-nag";

interface ExpressServerStackProps extends StackProps {
  subnet: ec2.ISubnet;
  vpc: ec2.IVpc;
  authSecurityGroupId: string;
  authUriParamArn: string;
}

export class ExpressServerStack extends Stack {
  uri: string;
  securityGroup: ec2.SecurityGroup;
  instance: ec2.Instance;
  constructor(scope: Construct, id: string, props: ExpressServerStackProps) {
    super(scope, id, props);

    const expressServerSg = new ec2.SecurityGroup(this, "ExpressServerSg", {
      vpc: props.vpc,
      allowAllOutbound: true,
      description: "80 inbound / all outbound",
      securityGroupName: "expressServerSg",
    });
    this.securityGroup = expressServerSg;

    const authSecurityGroup = ec2.SecurityGroup.fromSecurityGroupId(
      this,
      "authSecurityGroup",
      props.authSecurityGroupId
    );
    authSecurityGroup.addIngressRule(expressServerSg, ec2.Port.HTTP);

    expressServerSg.applyRemovalPolicy(RemovalPolicy.DESTROY);
    // expressServerSg.addIngressRule(ec2.Peer.anyIpv4(), ec2.Port.tcp(3000));
    NagSuppressions.addResourceSuppressions(expressServerSg, [
      {
        reason: "Open to all ip addresses by design, it's a public web server",
        id: "AwsPrototyping-EC2RestrictedInbound",
      },
    ]);

    const instance = new ec2.Instance(this, "ExpressServer", {
      machineImage: ec2.MachineImage.latestAmazonLinux2023({}),
      init: ec2.CloudFormationInit.fromConfigSets({
        configSets: {
          default: ["install", "deploy"],
        },
        configs: {
          install: new ec2.InitConfig([
            ec2.InitFile.fromString(
              "/home/ec2-user/setupServer.sh",
              Fn.sub(`#!/bin/bash
                yum update -y
                touch ~/.bashrc
                echo "\nexport AWS_REGION=\${AWS::Region}\n" >> ~/.bashrc
                curl -o- https://raw.githubusercontent.com/nvm-sh/nvm/v0.39.3/install.sh | bash
                . ~/.nvm/nvm.sh
                nvm install 20
                `),
              {
                owner: "ec2-user",
                mode: "000744",
              }
            ),
            ec2.InitCommand.shellCommand(
              "sudo -u ec2-user bash -c '/home/ec2-user/setupServer.sh'"
            ),
            // ec2.InitFile.fromString(
            //   "/etc/profile.d/cdk_envs.sh",
            //   Fn.join("", ["export AWS_REGION=", Stack.of(this).region]),
            //   {
            //     owner: "ec2-user",
            //     mode: "000744",
            //   }
            // ),
          ]),
          deploy: new ec2.InitConfig([
            ec2.InitCommand.shellCommand("mkdir -p /home/ec2-user/app"),
            ec2.InitFile.fromFileInline(
              "/home/ec2-user/app/index.js",
              path.resolve(__dirname, "./app/index.js")
            ),
            ec2.InitFile.fromFileInline(
              "/home/ec2-user/app/package.json",
              path.resolve(__dirname, "./app/package.json")
            ),
            ec2.InitFile.fromFileInline(
              "/home/ec2-user/app/package-lock.json",
              path.resolve(__dirname, "./app/package-lock.json")
            ),
            ec2.InitFile.fromString(
              "/home/ec2-user/app/ecosystem.config.cjs",
              Fn.sub(`
              module.exports = {
                apps : [{
                  name: "express_server",
                  script: "./index.js",
                  env: {
                    NODE_ENV: "development",
                    AWS_REGION: "\${AWS::Region}"
                  },
                  env_production: {
                    NODE_ENV: "production",
                  }
                }]
              }
              `)
            ),
            ec2.InitFile.fromString(
              "/home/ec2-user/app/setupApp.sh",
              `#!/bin/bash
                . ~/.nvm/nvm.sh
                npm install
                npm install -g pm2
                pm2 start ecosystem.config.cjs
                pm2 startup systemd | tail -n1 | bash
                `,
              {
                owner: "ec2-user",
                mode: "000744",
              }
            ),
            ec2.InitCommand.shellCommand(
              "sudo chown -R ec2-user /home/ec2-user/app"
            ),
            ec2.InitCommand.shellCommand(
              "sudo -u ec2-user bash -c '/home/ec2-user/app/setupApp.sh'",
              { cwd: "/home/ec2-user/app" }
            ),
          ]),
        },
      }),
      initOptions: {
        timeout: Duration.minutes(2),
      },
      vpc: props.vpc,
      associatePublicIpAddress: false,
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
      securityGroup: expressServerSg,
      ssmSessionPermissions: true,
    });

    NagSuppressions.addResourceSuppressions(instance, [
      {
        reason: "Network interface is set to a private subnet in the vpc",
        id: "AwsPrototyping-EC2InstancesInVPC",
      },
    ]);

    instance.addToRolePolicy(
      new iam.PolicyStatement({
        effect: iam.Effect.ALLOW,
        actions: ["ssm:GetParameter"],
        resources: [props.authUriParamArn],
      })
    );

    addTags(instance, {
      applicationID: "ExpressServer",
      powerMgt: "24X7",
      environment: "Development",
    });

    // const elasticIP = new ec2.CfnEIP(this, "ElasticIP", {
    //   instanceId: instance.instanceId,
    // });

    this.uri = instance.instancePrivateIp;
    this.instance = instance;
    this.exportValue(this.uri);

    new CfnOutput(this, "IP", {
      value: instance.instancePrivateIp,
    });
  }
}
