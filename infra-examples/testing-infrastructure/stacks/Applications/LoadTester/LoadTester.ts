import { Fn, Stack, StackProps } from "aws-cdk-lib";
import { Construct } from "constructs";
import * as ec2 from "aws-cdk-lib/aws-ec2";
import * as path from "path";
import { NagSuppressions } from "cdk-nag";

interface LoadTesterStackProps extends StackProps {
  vpc: ec2.IVpc;
  webAppUri: string;
  webAppSecurityGroupId: string;
  expressServerUri: string;
  expressServerSecurityGroupId: string;
}

export class LoadTesterStack extends Stack {
  constructor(scope: Construct, id: string, props: LoadTesterStackProps) {
    super(scope, id, props);

    const securityGroup = new ec2.SecurityGroup(this, "load-sg", {
      vpc: props.vpc,
      allowAllOutbound: true,
      securityGroupName: "load-sg",
    });

    const expressServerSg = ec2.SecurityGroup.fromSecurityGroupId(
      this,
      "expressServerSG",
      props.expressServerSecurityGroupId
    );
    expressServerSg.addIngressRule(
      ec2.Peer.securityGroupId(securityGroup.securityGroupId),
      ec2.Port.tcp(3000)
    );

    const webAppSg = ec2.SecurityGroup.fromSecurityGroupId(
      this,
      "webAppSG",
      props.webAppSecurityGroupId
    );
    webAppSg.addIngressRule(
      ec2.Peer.securityGroupId(securityGroup.securityGroupId),
      ec2.Port.tcp(80)
    );

    // Finally lets provision our ec2 instance
    const loadTestingInstance = new ec2.Instance(this, "load-instance", {
      vpc: props.vpc,
      ssmSessionPermissions: true,
      securityGroup: securityGroup,
      instanceName: "load-instance",
      instanceType: ec2.InstanceType.of(
        ec2.InstanceClass.T3,
        ec2.InstanceSize.MEDIUM
      ),
      associatePublicIpAddress: false,
      blockDevices: [
        {
          deviceName: "/dev/xvda",
          volume: ec2.BlockDeviceVolume.ebs(15, {
            encrypted: true,
          }),
        },
      ],
      machineImage: ec2.MachineImage.latestAmazonLinux2023({
        cpuType: ec2.AmazonLinuxCpuType.X86_64,
      }),
      vpcSubnets: {
        subnetType: ec2.SubnetType.PRIVATE_WITH_EGRESS,
        onePerAz: false,
      },
      init: ec2.CloudFormationInit.fromConfigSets({
        configSets: {
          default: ["install", "deploy", "webapp", "express"],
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
            ec2.InitPackage.yum("libXcomposite"),
            ec2.InitPackage.yum("libXdamage"),
            ec2.InitPackage.yum("libXrandr"),
            ec2.InitPackage.yum("libxkbcommon"),
            ec2.InitPackage.yum("pango"),
            ec2.InitPackage.yum("alsa-lib"),
            ec2.InitPackage.yum("atk"),
            ec2.InitPackage.yum("at-spi2-atk"),
            ec2.InitPackage.yum("cups-libs"),
            ec2.InitPackage.yum("libdrm"),
            ec2.InitPackage.yum("mesa-libgbm"),
          ]),
          deploy: new ec2.InitConfig([
            ec2.InitCommand.shellCommand("mkdir -p /home/ec2-user/app"),
            ec2.InitFile.fromFileInline(
              "/home/ec2-user/app/index.ts",
              path.resolve(__dirname, "./app/index.ts")
            ),
            ec2.InitFile.fromFileInline(
              "/home/ec2-user/app/package.json",
              path.resolve(__dirname, "./app/package.json")
            ),
            ec2.InitFile.fromFileInline(
              "/home/ec2-user/app/package-lock.json",
              path.resolve(__dirname, "./app/package-lock.json")
            ),
            ec2.InitFile.fromFileInline(
              "/home/ec2-user/app/tsconfig.json",
              path.resolve(__dirname, "./app/tsconfig.json")
            ),
            ec2.InitFile.fromString(
              "/home/ec2-user/app/setupApp.sh",
              `#!/bin/bash
                . ~/.nvm/nvm.sh
                npm install
                npx puppeteer browsers install chrome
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
          webapp: new ec2.InitConfig([
            ec2.InitFile.fromString(
              "/usr/local/bin/webapp.sh",
              Fn.sub(
                "#!/bin/bash\n. /home/ec2-user/.nvm/nvm.sh\ncd /home/ec2-user/app\nuri=${uri} node --loader ts-node/esm ./index.ts",
                {
                  uri: props.webAppUri,
                }
              ),
              {
                mode: "000744",
                owner: "ec2-user",
              }
            ),
            ec2.InitCommand.shellCommand(
              "sudo chown -R ec2-user /usr/local/bin/webapp.sh"
            ),
            ec2.InitFile.fromFileInline(
              "/etc/systemd/system/webapp.service",
              path.resolve(__dirname, "webapp.service")
            ),
            ec2.InitFile.fromFileInline(
              "/etc/systemd/system/webapp.timer",
              path.resolve(__dirname, "webapp.timer")
            ),
            ec2.InitCommand.shellCommand("systemctl start webapp.timer"),
            ec2.InitCommand.shellCommand("systemctl enable webapp.timer"),
          ]),
          express: new ec2.InitConfig([
            ec2.InitFile.fromString(
              "/usr/local/bin/express.sh",
              Fn.sub("#!/bin/bash\ncurl http://${uri}:3000", {
                uri: props.expressServerUri,
              }),
              {
                mode: "000744",
              }
            ),
            ec2.InitFile.fromFileInline(
              "/etc/systemd/system/express.service",
              path.resolve(__dirname, "express.service")
            ),
            ec2.InitFile.fromFileInline(
              "/etc/systemd/system/express.timer",
              path.resolve(__dirname, "express.timer")
            ),
            ec2.InitCommand.shellCommand("systemctl start express.timer"),
            ec2.InitCommand.shellCommand("systemctl enable express.timer"),
          ]),
        },
      }),
    });

    NagSuppressions.addResourceSuppressions(loadTestingInstance, [
      {
        reason: "Network interface is set to a private subnet in the vpc",
        id: "AwsPrototyping-EC2InstancesInVPC",
      },
    ]);
  }
}
