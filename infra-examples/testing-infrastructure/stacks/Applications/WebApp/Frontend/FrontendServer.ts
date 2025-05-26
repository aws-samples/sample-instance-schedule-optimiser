import { Duration, Fn, Stack, StackProps } from "aws-cdk-lib";
import * as loadbalancers from "aws-cdk-lib/aws-elasticloadbalancingv2";
import * as ec2 from "aws-cdk-lib/aws-ec2";
import * as asg from "aws-cdk-lib/aws-autoscaling";
import * as iam from "aws-cdk-lib/aws-iam";
import { Construct } from "constructs";
import { addTags } from "../../Applications";
import * as path from "path";
import { NagSuppressions } from "cdk-nag";

interface FrontendServerStackProps extends StackProps {
  vpc: ec2.IVpc;
  backendUriParamArn: string;
  backendSecurityGroupId: string;
  authSecurityGroupId: string;
  authUriParamArn: string;
}

// ALB will forward port 80 to port 3000
const appPort = 3000;

export class FrontendServerStack extends Stack {
  loadBalancer: loadbalancers.ApplicationLoadBalancer;
  dns: string;
  securityGroup: ec2.ISecurityGroup;

  constructor(scope: Construct, id: string, props: FrontendServerStackProps) {
    super(scope, id, props);

    const {
      autoscalingGroup,
      securityGroup: asgSg,
      instanceRole,
    } = this.createAutoScalingGroup(props.vpc);

    const { alb, securityGroup: albSg } = this.createLoadBalancer(
      props.vpc,
      autoscalingGroup
    );
    this.loadBalancer = alb;
    this.dns = alb.loadBalancerDnsName;
    this.securityGroup = albSg;

    asgSg.addIngressRule(albSg, ec2.Port.HTTP);

    instanceRole.addToPolicy(
      new iam.PolicyStatement({
        effect: iam.Effect.ALLOW,
        actions: ["ssm:GetParameter"],
        resources: [props.backendUriParamArn, props.authUriParamArn],
      })
    );

    // EC2 instances can call the auth security group in port 80
    const authSecurityGroup = ec2.SecurityGroup.fromSecurityGroupId(
      this,
      "authSecurityGroup",
      props.authSecurityGroupId
    );
    authSecurityGroup.addIngressRule(asgSg, ec2.Port.HTTP);

    // EC2 instances can call backend security group on port 80
    const backendSecurityGroup = ec2.SecurityGroup.fromSecurityGroupId(
      this,
      "backendSecurityGroup",
      props.backendSecurityGroupId
    );
    backendSecurityGroup.addIngressRule(asgSg, ec2.Port.HTTP);
  }

  createAutoScalingGroup(vpc: ec2.IVpc) {
    const instanceRole = new iam.Role(this, "instance-role", {
      assumedBy: new iam.ServicePrincipal("ec2.amazonaws.com"),
      managedPolicies: [
        iam.ManagedPolicy.fromAwsManagedPolicyName("AmazonSSMFullAccess"),
        iam.ManagedPolicy.fromAwsManagedPolicyName("CloudWatchLogsFullAccess"),
      ],
    });

    const securityGroup = new ec2.SecurityGroup(this, "app-security-group", {
      allowAllOutbound: true,
      vpc,
    });

    const userDataInf1 = ec2.UserData.forLinux();

    const launchTemplate = new ec2.LaunchTemplate(this, "LaunchTemplate", {
      instanceType: ec2.InstanceType.of(
        ec2.InstanceClass.T3,
        ec2.InstanceSize.MEDIUM
      ),
      role: instanceRole,
      securityGroup: securityGroup,
      machineImage: ec2.MachineImage.latestAmazonLinux2023(),
      associatePublicIpAddress: false,
      blockDevices: [
        {
          deviceName: "/dev/xvda",
          volume: asg.BlockDeviceVolume.ebs(15, {
            encrypted: true,
          }),
        },
      ],
      userData: userDataInf1,
    });

    const autoscalingGroup = new asg.AutoScalingGroup(
      this,
      "auto-scaling-group",
      {
        vpc,
        cooldown: Duration.minutes(2),
        vpcSubnets: {
          onePerAz: true,
          subnetType: ec2.SubnetType.PRIVATE_WITH_EGRESS,
        },
        init: ec2.CloudFormationInit.fromConfigSets({
          configSets: {
            default: [
              "nginxInstall",
              "nginxConfigure",
              "apiInstall",
              "apiConfigure",
            ],
          },
          configs: {
            nginxInstall: new ec2.InitConfig([
              ec2.InitCommand.shellCommand("sudo yum update -y"),
              ec2.InitPackage.yum("nginx"),
              ec2.InitFile.fromFileInline(
                "/usr/share/nginx/html/index.html",
                path.resolve(__dirname, "./app/index.html"),
                {
                  owner: "root",
                  mode: "000644",
                }
              ),
            ]),
            nginxConfigure: new ec2.InitConfig([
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
            apiInstall: new ec2.InitConfig([
              ec2.InitFile.fromString(
                "/home/ec2-user/setupServer.sh",
                `#!/bin/bash
                  yum update -y
                  touch ~/.bashrc
                  curl -o- https://raw.githubusercontent.com/nvm-sh/nvm/v0.39.3/install.sh | bash
                  . ~/.nvm/nvm.sh
                  nvm install 20
                  `,
                {
                  owner: "ec2-user",
                  mode: "000744",
                }
              ),
              ec2.InitCommand.shellCommand(
                "sudo -u ec2-user bash -c '/home/ec2-user/setupServer.sh'"
              ),
            ]),
            apiConfigure: new ec2.InitConfig([
              ec2.InitCommand.shellCommand("mkdir -p /home/ec2-user/app"),
              ec2.InitFile.fromFileInline(
                "/home/ec2-user/app/index.js",
                path.resolve(__dirname, "./api/index.js")
              ),
              ec2.InitFile.fromFileInline(
                "/home/ec2-user/app/package.json",
                path.resolve(__dirname, "./api/package.json")
              ),
              ec2.InitFile.fromFileInline(
                "/home/ec2-user/app/package-lock.json",
                path.resolve(__dirname, "./api/package-lock.json")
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
        signals: asg.Signals.waitForAll(),
        minCapacity: 2,
        maxCapacity: 4,
        healthCheck: asg.HealthCheck.ec2({
          grace: Duration.minutes(2),
        }),
        launchTemplate,
      }
    );
    NagSuppressions.addResourceSuppressions(
      autoscalingGroup,
      [
        {
          reason:
            "This is meant to represent a private Frontend server, publicIP adresses are not desired",
          id: "AwsPrototyping-AutoScalingLaunchConfigPublicIpDisabled",
        },
      ],
      true
    );

    autoscalingGroup.scaleOnCpuUtilization("scale-on-cpu-rule", {
      targetUtilizationPercent: 70,
      estimatedInstanceWarmup: Duration.minutes(2),
      cooldown: Duration.minutes(1),
    });

    addTags(autoscalingGroup, {
      applicationID: "WebApp",
      powerMgt: "24X7",
      environment: "Development",
    });

    return { autoscalingGroup, securityGroup, instanceRole };
  }

  createLoadBalancer(vpc: ec2.IVpc, autoscalingGroup: asg.AutoScalingGroup) {
    const securityGroup = new ec2.SecurityGroup(this, "alb-security-group", {
      allowAllOutbound: true,
      vpc,
    });

    NagSuppressions.addResourceSuppressions(securityGroup, [
      {
        id: "AwsPrototyping-EC2RestrictedInbound",
        reason:
          "Public security group by design, its suppose to be internet accessible",
      },
    ]);

    const alb = new loadbalancers.ApplicationLoadBalancer(
      this,
      "load-balancer",
      {
        vpc: vpc,
        internetFacing: false,
        securityGroup: securityGroup,
      }
    );

    const listener = alb.addListener("load-balancer-listener", {
      port: 80,
      open: false,
      protocol: loadbalancers.ApplicationProtocol.HTTP,
    });

    listener.addTargets("load-balancer-target", {
      port: appPort,
      targets: [autoscalingGroup],
      protocol: loadbalancers.ApplicationProtocol.HTTP,
    });

    return { alb, securityGroup };
  }
}
