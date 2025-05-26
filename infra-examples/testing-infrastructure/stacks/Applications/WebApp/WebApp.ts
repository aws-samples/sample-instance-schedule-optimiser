import { Stack, StackProps } from "aws-cdk-lib";
import * as ec2 from "aws-cdk-lib/aws-ec2";
import { DatabaseStack } from "./Database";
import { Construct } from "constructs";
import { FrontendServerStack } from "./Frontend/FrontendServer";
import { BackendServerStack } from "./Backend/BackendServer";

interface WebAppStackProps extends StackProps {
  // Stack props go here
  vpc: ec2.IVpc;
  authSecurityGroupId: string;
  authUriParamArn: string;
}

export class WebAppStack extends Stack {
  uri: string;
  albSecurityGroup: ec2.ISecurityGroup;
  constructor(scope: Construct, id: string, props: WebAppStackProps) {
    super(scope, id, props);

    const {
      securityGroup: dbSecurityGroup,
      databaseArnParamArn,
      clusterArn,
      clusterSecretArn,
      secretArnParamArn,
    } = new DatabaseStack(this, "database", {
      vpc: props.vpc,
    });

    const { backendUriParamArn, securityGroup: backendSecurityGroup } =
      new BackendServerStack(this, "backend", {
        vpc: props.vpc,
        subnets: props.vpc.privateSubnets,
        authSecurityGroupId: props.authSecurityGroupId,
        authUriParamArn: props.authUriParamArn,
        clusterArn: clusterArn,
        clusterSecretArn: clusterSecretArn,
        databaseArnParam: databaseArnParamArn,
        databaseSecretArnParam: secretArnParamArn,
        databaseSecurityGroupId: dbSecurityGroup.securityGroupId,
      });

    const { dns, securityGroup } = new FrontendServerStack(this, "frontend", {
      vpc: props.vpc,
      authSecurityGroupId: props.authSecurityGroupId,
      authUriParamArn: props.authUriParamArn,
      backendUriParamArn: backendUriParamArn,
      backendSecurityGroupId: backendSecurityGroup.securityGroupId,
    });
    this.albSecurityGroup = securityGroup;
    this.uri = dns;
  }
}
