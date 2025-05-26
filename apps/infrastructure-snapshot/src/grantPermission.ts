import { GetCallerIdentityCommand, STSClient } from '@aws-sdk/client-sts';
import { GetRoleCommand, IAMClient, UpdateAssumeRolePolicyCommand } from '@aws-sdk/client-iam';
import { getConfig } from '@cost-optimiser/helpers';

type AssumeRolePolicyDocument = {
  Version: string;
  Statement: {
    Effect: 'Allow' | 'Deny';
    Principal: {
      AWS?: string | string[];
      Service?: string | string[];
    };
    Action: string;
  }[];
};

const stsClient = new STSClient();
const iamClient = new IAMClient();

const { currentAccountCrossAccountRole } = getConfig();

async function getCallerRole() {
  const response = await stsClient.send(new GetCallerIdentityCommand({}));
  const callerRole = response.Arn;
  if (!callerRole) {
    throw new Error('Unable to get role of calling principal');
  }
  return callerRole;
}

async function getRolePolicyDocument(roleName: string) {
  const response = await iamClient.send(new GetRoleCommand({ RoleName: roleName }));

  const encodedPolicyDocument = response.Role?.AssumeRolePolicyDocument;
  if (!encodedPolicyDocument) {
    throw new Error('unable to get policy document for role');
  }

  const decodedPolicyDocuemnt = decodeURIComponent(encodedPolicyDocument);

  return JSON.parse(decodedPolicyDocuemnt) as AssumeRolePolicyDocument;
}

function canAssumeRole(role: AssumeRolePolicyDocument, arn: string) {
  let canAssume = false;

  role.Statement.filter((s) => s.Action === 'sts:AssumeRole' && s.Effect === 'Allow').forEach((statement) => {
    if (statement.Principal.AWS) {
      if (typeof statement.Principal.AWS === 'string' && statement.Principal.AWS === arn) {
        canAssume = true;
      }
    }
  });

  return canAssume;
}

function addPrincipalToRole(role: AssumeRolePolicyDocument, arn: string) {
  const newRole = JSON.parse(JSON.stringify(role)) as AssumeRolePolicyDocument;
  newRole.Statement.push({
    Effect: 'Allow',
    Action: 'sts:AssumeRole',
    Principal: {
      AWS: arn,
    },
  });
  return newRole;
}

async function updateAssumeRolePolicy(roleName: string, role: AssumeRolePolicyDocument) {
  await iamClient.send(
    new UpdateAssumeRolePolicyCommand({
      RoleName: roleName,
      PolicyDocument: JSON.stringify(role),
    }),
  );
}

(async function run() {
  const callerRole = await getCallerRole();
  console.log(`Current caller role ARN: ${callerRole}`);

  const roleAssumePolicy = await getRolePolicyDocument(currentAccountCrossAccountRole);

  if (canAssumeRole(roleAssumePolicy, callerRole)) {
    console.log('Caller can already assume role');
  } else {
    console.log('Caller unable to assume role, adding to principal');
    const newAssumeRolePolicy = addPrincipalToRole(roleAssumePolicy, callerRole);
    await updateAssumeRolePolicy(currentAccountCrossAccountRole, newAssumeRolePolicy);
    console.log(`Added caller as principal to ${currentAccountCrossAccountRole} Role`);
  }
})();
