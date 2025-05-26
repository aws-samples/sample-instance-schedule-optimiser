import { App, Arn, Fn, Stack, StackProps } from "aws-cdk-lib";
import * as iam from "aws-cdk-lib/aws-iam";
import * as ec2 from "aws-cdk-lib/aws-ec2";

interface FlowLogsStackProps extends StackProps {
  vpcIds: string[];
  destinationAccountId: string;
  sourceAccountRoleName: string;
  destinationDeliverRoleArn: string;
  destinationDeliverStreamArn: string;
  destinationAccountDescribeEnvironmentRoleName: string;
}

export class FlowLogsStack extends Stack {
  constructor(scope: App, id: string, props: FlowLogsStackProps) {
    super(scope, id, props);

    props.vpcIds.forEach((vpcId) => {
      const deliveryRole = new iam.Role(this, `deliveryRole`, {
        assumedBy: new iam.ServicePrincipal("delivery.logs.amazonaws.com"),
        roleName: `${props.sourceAccountRoleName}-${vpcId}`,
        inlinePolicies: {
          crossAccountFlowLogDelivery: new iam.PolicyDocument({
            statements: [
              new iam.PolicyStatement({
                effect: iam.Effect.ALLOW,
                actions: ["iam:PassRole"],
                resources: [
                  Fn.sub(
                    "arn:aws:iam::${AWS::AccountId}:role/${sourceAccountRoleName}-${vpcId}",
                    {
                      vpcId,
                      sourceAccountRoleName: props.sourceAccountRoleName,
                    }
                  ),
                ],
                conditions: {
                  StringEquals: {
                    "iam:PassedToService": "delivery.logs.amazonaws.com",
                  },
                  StringLike: {
                    "iam:AssociatedResourceARN": [
                      Fn.sub(
                        "arn:aws:ec2:${AWS::Region}:${AWS::AccountId}:vpc/${vpcId}",
                        { vpcId }
                      ),
                    ],
                  },
                },
              }),
              new iam.PolicyStatement({
                effect: iam.Effect.ALLOW,
                actions: [
                  "logs:CreateLogDelivery",
                  "logs:DeleteLogDelivery",
                  "logs:ListLogDeliveries",
                  "logs:GetLogDelivery",
                ],
                resources: ["*"],
              }),
              new iam.PolicyStatement({
                effect: iam.Effect.ALLOW,
                actions: ["sts:AssumeRole"],
                resources: [props.destinationDeliverRoleArn],
              }),
            ],
          }),
        },
      });

      const lf = ec2.LogFormat;
      new ec2.CfnFlowLog(this, `vpcFlowLogs-${vpcId}`, {
        resourceType: "VPC",
        resourceId: vpcId,
        deliverLogsPermissionArn: deliveryRole.roleArn,
        deliverCrossAccountRole: props.destinationDeliverRoleArn,
        logDestination: props.destinationDeliverStreamArn,
        logDestinationType: "kinesis-data-firehose",
        trafficType: ec2.FlowLogTrafficType.ALL,
        logFormat: [
          // update athena grouping in analytics stack if you touch this
          lf.INTERFACE_ID,
          lf.SRC_ADDR,
          lf.DST_ADDR,
          lf.SRC_PORT,
          lf.DST_PORT,
          lf.PROTOCOL,
          lf.PACKETS,
          lf.BYTES,
          lf.START_TIMESTAMP,
          lf.END_TIMESTAMP,
          lf.INSTANCE_ID,
          lf.PKT_SRC_ADDR,
          lf.PKT_DST_ADDR,
          lf.PKT_SRC_AWS_SERVICE,
          lf.PKT_DST_AWS_SERVICE,
          lf.FLOW_DIRECTION,

          lf.VERSION,
          lf.ACTION,
          lf.ACCOUNT_ID,
          lf.LOG_STATUS,
          lf.VPC_ID,
          lf.SUBNET_ID,
          lf.TCP_FLAGS,
          lf.TRAFFIC_TYPE,
          lf.REGION,
          lf.AZ_ID,
          lf.SUBLOCATION_TYPE,
          lf.SUBLOCATION_ID,
          lf.TRAFFIC_PATH,
        ]
          .map((v) => v.value)
          .join(" "),
      });
    });

    new iam.Role(this, "crossAccountDescribeEnvironmentRole", {
      roleName: props.destinationAccountDescribeEnvironmentRoleName,
      assumedBy: new iam.AccountPrincipal(
        props.destinationAccountId
      ).withConditions({
        StringLike: {
          ["aws:PrincipalArn"]: [
            Arn.format({
              partition: "aws",
              service: "iam",
              region: "",
              resource: "role",
              account: props.destinationAccountId,
              resourceName: `${props.destinationAccountDescribeEnvironmentRoleName}`,
            }),
            Arn.format({
              partition: "aws",
              service: "sts",
              region: "",
              resource: "assume-role",
              account: props.destinationAccountId,
              resourceName: `${props.destinationAccountDescribeEnvironmentRoleName}`,
            }),
          ],
        },
      }),
      inlinePolicies: {
        describeAccountEnivonments: new iam.PolicyDocument({
          statements: [
            new iam.PolicyStatement({
              effect: iam.Effect.ALLOW,
              actions: [
                "elasticloadbalancing:DescribeLoadBalancers",
                "ec2:DescribeInstances",
                "ec2:DescribeNetworkInterfaces",
                "elasticloadbalancing:DescribeListeners",
                "elasticloadbalancing:DescribeTargetGroups",
                "elasticloadbalancing:DescribeTargetHealth",
              ],
              resources: ["*"],
            }),
          ],
        }),
      },
    });
  }
}
