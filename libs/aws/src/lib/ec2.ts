import {
  EC2Client as SDKEC2Client,
  Instance,
  paginateDescribeInstances,
  paginateDescribeNetworkInterfaces,
  NetworkInterface,
} from "@aws-sdk/client-ec2";
import {
  ElasticLoadBalancingV2Client,
  Listener,
  LoadBalancer,
  paginateDescribeListeners,
  paginateDescribeLoadBalancers,
  paginateDescribeTargetGroups,
  DescribeTargetHealthCommand,
  TargetGroup,
  DescribeTargetHealthCommandInput,
} from "@aws-sdk/client-elastic-load-balancing-v2";

export type EC2Client = SDKEC2Client;
export type ELBClient = ElasticLoadBalancingV2Client;

export async function getEC2Instances(client: SDKEC2Client) {
  const ec2Instances = paginateDescribeInstances(
    {
      client,
    },
    {}
  );

  let complete = false;
  const allItems: Instance[] = [];

  while (!complete) {
    const results = await ec2Instances.next();
    const resultItems = results.value?.Reservations ?? [];
    if (resultItems.length > 0) {
      allItems.push(...resultItems.flatMap((r) => r.Instances ?? []));
    }
    complete = results.done !== undefined || results.done !== true;
  }

  return allItems;
}

export async function getENIs(client: SDKEC2Client) {
  const ec2Instances = paginateDescribeNetworkInterfaces(
    {
      client,
    },
    {}
  );

  let complete = false;
  const allItems: NetworkInterface[] = [];

  while (!complete) {
    const results = await ec2Instances.next();
    const resultItems = results.value?.NetworkInterfaces ?? [];
    if (resultItems.length > 0) {
      allItems.push(...resultItems);
    }
    complete = results.done !== undefined || results.done !== true;
  }

  return allItems;
}

export async function getELBTargetGroups(client: ElasticLoadBalancingV2Client) {
  const ec2Instances = paginateDescribeTargetGroups(
    {
      client,
    },
    {}
  );

  let complete = false;
  const allItems: TargetGroup[] = [];

  while (!complete) {
    const results = await ec2Instances.next();
    const resultItems = results.value?.TargetGroups ?? [];
    if (resultItems.length > 0) {
      allItems.push(...resultItems);
    }
    complete = results.done !== undefined || results.done !== true;
  }

  return allItems;
}

export async function getELBs(client: ElasticLoadBalancingV2Client) {
  const ec2Instances = paginateDescribeLoadBalancers(
    {
      client,
    },
    {}
  );

  let complete = false;
  const allItems: LoadBalancer[] = [];

  while (!complete) {
    const results = await ec2Instances.next();
    const resultItems = results.value?.LoadBalancers ?? [];
    if (resultItems.length > 0) {
      allItems.push(...resultItems);
    }
    complete = results.done !== undefined || results.done !== true;
  }

  return allItems;
}

export async function getListenersForLoadBalancer(
  client: ElasticLoadBalancingV2Client,
  loadBalancerArn: string
) {
  const ec2Instances = paginateDescribeListeners(
    {
      client,
    },
    {
      LoadBalancerArn: loadBalancerArn,
    }
  );

  let complete = false;
  const allItems: Listener[] = [];

  while (!complete) {
    const results = await ec2Instances.next();
    const resultItems = results.value?.Listeners ?? [];
    if (resultItems.length > 0) {
      allItems.push(...resultItems);
    }
    complete = results.done !== undefined || results.done !== true;
  }

  return allItems;
}

export async function getTargetsHealth(
  client: ElasticLoadBalancingV2Client,
  targetGroupArn: string
) {
  const input: DescribeTargetHealthCommandInput = {
    TargetGroupArn: targetGroupArn,
  };

  const results = await client.send(new DescribeTargetHealthCommand(input));

  return results.TargetHealthDescriptions ?? [];
}
