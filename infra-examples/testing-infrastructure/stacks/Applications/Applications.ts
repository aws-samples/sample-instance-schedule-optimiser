import * as ec2 from "aws-cdk-lib/aws-ec2";
import { StackProps, Tags } from "aws-cdk-lib";
import { IConstruct } from "constructs";

export interface ApplicationsStackProps extends StackProps {
  vpc: ec2.IVpc;
  publicSubnets: ec2.ISubnet[];
  privateSubnets: ec2.ISubnet[];
}

export function addTags(
  construct: IConstruct,
  tags: {
    applicationID: string;
    powerMgt: string;
    environment: "Development" | "Production";
  }
) {
  const taggingConstruct = Tags.of(construct);
  taggingConstruct.add("ApplicationID", tags.applicationID);
  taggingConstruct.add("PowerMgt", tags.powerMgt);
  taggingConstruct.add("Environment", tags.environment);
}
