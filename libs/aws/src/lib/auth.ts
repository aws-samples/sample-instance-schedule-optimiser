import {
  AssumeRoleCommand,
  GetCallerIdentityCommand,
  GetCallerIdentityCommandOutput,
  STSClient,
} from '@aws-sdk/client-sts';

export async function whoAmI(
  params: ConstructorParameters<typeof STSClient>[0] = {}
): Promise<GetCallerIdentityCommandOutput> {
  const client = new STSClient(params);
  const assumeRole = await client.send(new GetCallerIdentityCommand({}));

  return { ...assumeRole };
}

export async function getCredsForAssumedRole(
  roleArn: string,
  sessionName: string,
  currentClientConfig: ConstructorParameters<typeof STSClient>[0] = {}
) {
  const client = new STSClient(currentClientConfig);

  const assumeRole = await client.send(
    new AssumeRoleCommand({
      RoleArn: roleArn,
      RoleSessionName: sessionName,
    })
  );

  return assumeRole.Credentials;
}

export function getRoleArn(accountId: string, roleName: string) {
  return `arn:aws:iam::${accountId}:role/${roleName}`;
}
