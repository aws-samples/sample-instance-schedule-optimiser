import { Stack } from "aws-cdk-lib";
import { ApplicationsStackProps } from "./Applications/Applications";
import { Construct } from "constructs";
import { S3PingStack } from "./Applications/S3Ping";
import { ControlStack } from "./Applications/Control";
import { AuthServerStack } from "./Applications/AuthServer/AuthServer";
import { ExpressServerStack } from "./Applications/ExpressServer/ExpressServer";
import { WebAppStack } from "./Applications/WebApp/WebApp";
import { NginxServerStack } from "./Applications/NginxServer/NginxServer";
import { LoadTesterStack } from "./Applications/LoadTester/LoadTester";

export class ApplicationsStack extends Stack {
  constructor(scope: Construct, id: string, props: ApplicationsStackProps) {
    super(scope, id, props);

    new S3PingStack(this, "S3Ping", {
      vpc: props.vpc,
      subnet: props.privateSubnets[0],
    });

    new ControlStack(this, "Control", {
      vpc: props.vpc,
      subnet: props.privateSubnets[0],
    });

    const { securityGroup, uriParam } = new AuthServerStack(
      this,
      "AuthServer",
      {
        vpc: props.vpc,
        subnets: props.privateSubnets,
      }
    );

    const {
      uri: expressServerUri,
      securityGroup: expressServerSg,
      instance,
    } = new ExpressServerStack(this, "ExpressServer", {
      vpc: props.vpc,
      subnet: props.vpc.privateSubnets[0],
      authSecurityGroupId: securityGroup.securityGroupId,
      authUriParamArn: uriParam.parameterArn,
    });

    const { uri: webAppUri, albSecurityGroup } = new WebAppStack(
      this,
      "WebApp",
      {
        vpc: props.vpc,
        authSecurityGroupId: securityGroup.securityGroupId,
        authUriParamArn: uriParam.parameterArn,
      }
    );

    new LoadTesterStack(this, "LoadTest", {
      vpc: props.vpc,
      webAppUri,
      webAppSecurityGroupId: albSecurityGroup.securityGroupId,
      expressServerUri: instance.instancePrivateIp,
      expressServerSecurityGroupId: expressServerSg.securityGroupId,
    });
  }
}
