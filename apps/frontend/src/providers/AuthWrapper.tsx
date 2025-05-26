import React, { useEffect, useState } from "react";
import { useRuntimeContext } from "./RuntimeContextProvider";
import { Spinner } from "@cloudscape-design/components";
import AuthProvider from "./AuthProvider";
import { Amplify } from "aws-amplify";
import { fetchAuthSession } from 'aws-amplify/auth'

type AuthWrapperProps = {
  children: React.ReactNode
};

export default function AuthWrapper(props: AuthWrapperProps) {
  const runtimeContext = useRuntimeContext();
  const [authConfigured, setAuthConfigured] = useState(false);

  useEffect(() => {
    if (runtimeContext.data) {
      Amplify.configure({
        Auth: {
          Cognito: {
            userPoolId: runtimeContext.data.userPoolId,
            userPoolClientId: runtimeContext.data.userPoolWebClientId,
          },
        },
        API: {
          REST: {
            main: {
              endpoint: runtimeContext.data.apiUrl,
              region: runtimeContext.data.region,
            }
          }
        },
      },
        {
          API: {
            REST: {
              headers: async () => {
                const session = await fetchAuthSession();
                return { Authorization: session.tokens?.idToken?.toString() || "" };
              }
            }
          }
        });
      setAuthConfigured(true);
    }
  }, [runtimeContext.data]);

  if (runtimeContext.loading) {
    return <Spinner />
  } else if (runtimeContext.error) {
    return <p>{runtimeContext.error}</p>
  } else if (authConfigured) {
    return (
      <AuthProvider>
        {props.children}
      </AuthProvider>
    );
  } else {
    return <Spinner />
  }
}
