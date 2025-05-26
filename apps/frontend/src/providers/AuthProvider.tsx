import { Authenticator, Theme, ThemeProvider, useTheme } from "@aws-amplify/ui-react";
import { fetchAuthSession, signOut } from "aws-amplify/auth";
import { Hub } from "aws-amplify/utils";
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";

type AuthContext = {
  userId?: string;
  email?: string;
  firstName?: string;
  lastName?: string;
  signOut: () => Promise<void>
}

type AuthWrapperProps = {
  children: React.ReactNode
};

type ContextType = AuthContext
const initialContext: ContextType = { signOut: () => Promise.resolve() };
export const AuthContext = createContext<ContextType>(initialContext);

export default function AuthProvider(props: AuthWrapperProps) {
  const [authContext, setAuthContext] = useState<ContextType>(initialContext);
  const { tokens } = useTheme();

  // Customize your login theme
  const theme: Theme = useMemo(
    () => ({
      name: 'AuthTheme',
      tokens: {
        components: {
          passwordfield: {
            button: {
              _hover: {
                backgroundColor: {
                  value: 'white',
                },
                borderColor: {
                  value: tokens.colors.blue['40'].value,
                },
              },
            },
          },
        },
        colors: {
          background: {
            primary: {
              value: tokens.colors.neutral['20'].value,
            },
            secondary: {
              value: tokens.colors.neutral['100'].value,
            },
          },
          brand: {
            primary: {
              10: tokens.colors.blue['20'],
              80: tokens.colors.blue['40'],
              90: tokens.colors.blue['40'],
              100: tokens.colors.blue['40'],
            },
          },
        },
      },
    }),
    [tokens],
  );

  const updateUserContext = useCallback(() => {
    fetchAuthSession().then((session) => {
      setAuthContext({
        userId: session.userSub,
        email: session.tokens?.idToken?.payload?.['email'] as string | undefined,
        firstName: session.tokens?.idToken?.payload?.['given_name'] as string | undefined,
        lastName: session.tokens?.idToken?.payload?.['family_name'] as string | undefined,
        signOut: signOut
      })
    }).catch(e => {
      console.log('error getting user session');
      console.error(e);
    })
  }, []);

  useEffect(() => {
    updateUserContext();
    const stopListening = Hub.listen('auth', (data) => {
      switch (data.payload.event) {
        case 'signedIn':
          console.log('Sign in successful');
          updateUserContext();
          break;

        case 'signedOut':
          console.log('Sign out successful');
          setAuthContext(initialContext);
          break;

        case 'signInWithRedirect':
          console.log('Sign in successful');
          updateUserContext();
          break;

        case 'signInWithRedirect_failure':
          console.log('Sign in failed');
          setAuthContext(initialContext);
          break;

        case 'tokenRefresh_failure':
          console.log('Token refresh failed');
          setAuthContext(initialContext);
          break;

        case 'tokenRefresh':
          updateUserContext();
          break;

        default:
          console.log(`unhandled case ${data.payload.event}`)
      }
    });

    return () => {
      stopListening();
    }
  }, [updateUserContext]);

  return (
    <ThemeProvider theme={theme}>
      <AuthContext.Provider value={authContext}>
        <Authenticator initialState={'signIn'} variation='modal' hideSignUp={true} loginMechanisms={['email']}>
          {props.children}
        </Authenticator>
      </AuthContext.Provider>
    </ThemeProvider>
  )
}

export function useAuth() {
  if (AuthContext === undefined) {
    throw new Error(`useAuth must be used within a AuthProvider`);
  }

  return useContext(AuthContext);
}
