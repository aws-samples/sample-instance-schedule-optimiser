import { Duration, Stack, StackProps } from "aws-cdk-lib";
import { Construct } from "constructs";
import { addTags } from "./Applications";
import * as ec2 from "aws-cdk-lib/aws-ec2";
import * as iam from "aws-cdk-lib/aws-iam";

interface ControlStackProps extends StackProps {
  subnet: ec2.ISubnet;
  vpc: ec2.IVpc;
}

export class ControlStack extends Stack {
  constructor(scope: Construct, id: string, props: ControlStackProps) {
    super(scope, id, props);

    const instance = new ec2.Instance(this, "Control", {
      machineImage: ec2.MachineImage.latestAmazonLinux2({}),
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
      ssmSessionPermissions: true,
    });

    addTags(instance, {
      applicationID: "Control",
      powerMgt: "24X7",
      environment: "Development",
    });
  }
}
