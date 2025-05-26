import { Stack, StackProps } from 'aws-cdk-lib';
import { Construct } from 'constructs';
import { UserIdentity, UserPoolWithMfa } from '@aws/pdk/identity';

export class AuthStack extends Stack {
  public readonly userPoolId: string;
  public readonly userPoolClientId: string;
  public readonly identityPoolId: string;

  constructor(scope: Construct, id: string, props?: StackProps) {
    super(scope, id, props);

    const userPool = new UserPoolWithMfa(this, 'UserPool', {
      signInAliases: {
        email: true,
      },
      userInvitation: {
        emailSubject: 'Temporary password for UsageRecommender',
        emailBody:
          'Welcome to UsageRecommender!\nYour username is {username}\nYour temporary password is "{####}" without the outside quotes.',
      },
    });

    const userIdentity = new UserIdentity(this, 'UserIdentity', { userPool });

    this.userPoolId = userIdentity.userPool.userPoolId;
    this.userPoolClientId = userIdentity.userPoolClient.userPoolClientId;
    this.identityPoolId = userIdentity.identityPool.identityPoolId;
  }
}
