import { AwsPrototypingChecks, PDKNag } from "@aws/pdk/pdk-nag";
import { NetworkStack } from "./stacks/NetworkStack";
import { ApplicationsStack } from "./stacks/ApplicationsStack";
import { AnalyticsStack } from "./stacks/AnalyticsStack";

const app = PDKNag.app({
  nagPacks: [new AwsPrototypingChecks()],
});

const { vpc, logBucket } = new NetworkStack(app, "Network", {});

const analyticsStack = new AnalyticsStack(app, "Analytics", {
  logBucket,
  vpcFlowLogPrefix: "vpcFlowLogs",
  cloudtrailPrefix: "trailLogs",
});

const applicationStack = new ApplicationsStack(app, "Applications", {
  vpc,
  publicSubnets: vpc.publicSubnets,
  privateSubnets: vpc.privateSubnets,
});

applicationStack.addDependency(analyticsStack);
