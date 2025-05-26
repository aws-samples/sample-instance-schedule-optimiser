import {
  EC2Client,
  ELBClient,
  getEC2Instances,
  getELBs,
  getELBTargetGroups,
  getENIs,
  getListenersForLoadBalancer,
  getTargetsHealth,
} from '@cost-optimiser/aws';
import { findMissingProperties, RequiredProperty } from '@cost-optimiser/helpers';
import { ELB, ENI, InstanceData, Listener, TargetGroup, Targets } from '../types';

export async function getInstancesFromSDK(ec2Client: EC2Client) {
  const ec2Instances = await getEC2Instances(ec2Client);
  console.log(`Found ${ec2Instances.length} instances`);

  const filteredInstances = ec2Instances.reduce((accum, instance) => {
    const returnItem: InstanceData = {
      instanceType: instance.InstanceType!,
      tags: instance.Tags ?? [],
      ipAddress: instance.PrivateIpAddress!,
      instanceId: instance.InstanceId!,
      eniId: instance.NetworkInterfaces!.find((i) => i.PrivateIpAddress === instance.PrivateIpAddress)!
        .NetworkInterfaceId!,
      vpcId: instance.VpcId!,
      os: instance.PlatformDetails!,
    };

    const containsMissing = findMissingProperties(returnItem);
    if (containsMissing.length > 0) {
      return accum;
    }

    accum.push(returnItem as RequiredProperty<typeof returnItem>);

    return accum;
  }, [] as InstanceData[]);

  return filteredInstances;
}

export async function getELBENIsFromSDK(ec2Client: EC2Client) {
  const enis = await getENIs(ec2Client);
  console.log(`Found ${enis.length} ENIs`);

  const filteredInstances = enis.reduce((accum, eni) => {
    const isELBENI = eni.Description?.startsWith('ELB');
    if (!isELBENI) {
      return accum;
    }

    const returnItem = {
      ipAddress: eni.PrivateIpAddress,
      eniId: eni.NetworkInterfaceId,
      az: eni.AvailabilityZone,
      loadBalancerName: eni.Description?.split('/')?.[1],
      loadBalancerId: eni.Description?.split('/')?.[2],
      vpcId: eni.VpcId,
    };

    const containsMissing = findMissingProperties(returnItem);
    if (containsMissing.length > 0) {
      return accum;
    }

    accum.push(returnItem as RequiredProperty<typeof returnItem>);

    return accum;
  }, [] as ENI[]);

  return filteredInstances;
}

export async function getELBsFromSDK(elbClient: ELBClient) {
  const elbs = await getELBs(elbClient);

  const filtered = elbs.reduce((accum, elb) => {
    const returnItem = {
      loadBalancerName: elb.LoadBalancerName,
      loadBalancerArn: elb.LoadBalancerArn,
      vpcId: elb.VpcId,
    };

    const containsMissing = findMissingProperties(returnItem);
    if (containsMissing.length > 0) {
      return accum;
    }

    accum.push(returnItem as RequiredProperty<typeof returnItem>);
    return accum;
  }, [] as ELB[]);

  return filtered;
}

export async function getTargetGroupHealth(elbClient: ELBClient, targetGroupArn: string) {
  type Target = {
    port: number;
    id: string;
  };

  const targets = await getTargetsHealth(elbClient, targetGroupArn);

  const filtered = targets.reduce((accum, target) => {
    const returnItem = {
      port: target.Target?.Port,
      id: target.Target?.Id,
    };

    const containsMissing = findMissingProperties(returnItem);
    if (containsMissing.length > 0) {
      return accum;
    }

    accum.push(returnItem as RequiredProperty<typeof returnItem>);
    return accum;
  }, [] as Target[]);

  return filtered;
}

export async function getTargetGroupsFromSDK(elbClient: ELBClient) {
  const targetGroups = await getELBTargetGroups(elbClient);
  console.log(`Found ${targetGroups.length} target groups`);

  const filteredTargetGroups = await targetGroups.reduce(
    async (accum, targetGroup) => {
      const promiseAccum = await accum;

      const returnItem = {
        port: targetGroup.Port ? targetGroup.Port + '' : undefined,
        targetGroupArn: targetGroup.TargetGroupArn,
        targetGroupName: targetGroup.TargetGroupName,
        loadBalancerArns: targetGroup.LoadBalancerArns,
        type: targetGroup.TargetType,
      };

      const containsMissing = findMissingProperties(returnItem);
      if (containsMissing.length > 0) {
        return accum;
      }

      const targets = await getTargetGroupHealth(elbClient, returnItem.targetGroupArn!);

      promiseAccum.push({
        ...(returnItem as RequiredProperty<typeof returnItem>),
        targets: targets.map((t) => t.id),
      });

      return accum;
    },
    Promise.resolve([] as (TargetGroup & Targets)[]),
  );

  return filteredTargetGroups;
}

export async function getListenersFromSDK(elbClient: ELBClient, loadBalancerArn: string) {
  const results = await getListenersForLoadBalancer(elbClient, loadBalancerArn);
  console.log(`Found ${results.length} listeners`);

  const filtered = results.reduce((accum, item) => {
    const returnItem = {
      port: item.Port + '',
      listenerArn: item.ListenerArn,
      loadBalancerArn: item.LoadBalancerArn,
      targetGroupArn: item.DefaultActions?.[0].TargetGroupArn,
    };

    const containsMissing = findMissingProperties(returnItem);
    if (containsMissing.length > 0) {
      return accum;
    }

    accum.push(returnItem as RequiredProperty<typeof returnItem>);
    return accum;
  }, [] as Listener[]);

  return filtered;
}
