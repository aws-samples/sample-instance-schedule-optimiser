import { RuntimeConfig } from '@cost-optimiser/infra';
import React, { createContext, useContext, useEffect, useState } from 'react';
import { z } from 'zod';

const runtimeDataValidator = z.object({
  region: z.string(),
  identityPoolId: z.string(),
  userPoolId: z.string(),
  userPoolWebClientId: z.string(),
  apiUrl: z.string()
}) satisfies z.ZodSchema<RuntimeConfig, any, any>

type RuntimeData = z.infer<typeof runtimeDataValidator>

export type RuntimeContext = {
  error: string
  data: undefined
  loading: false
} | {
  loading: false
  error: undefined
  data: RuntimeData
} | {
  data: undefined
  error: undefined
  loading: true
}

type RuntimeConfigProps = {
  configFilename?: string
  children: React.ReactNode
}

const RuntimeContext = createContext<RuntimeContext>({ loading: true, data: undefined, error: undefined });

export default function RuntimeContextProvider({ children, configFilename }: RuntimeConfigProps) {
  const [runtimeContext, setRuntimeContext] = useState<RuntimeContext>({
    loading: true,
    error: undefined,
    data: undefined
  });

  useEffect(() => {
    fetch(configFilename ?? '/runtime-config.json')
      .then((response) => response.json())
      .then((runtimeCtx) => {

        runtimeDataValidator.parseAsync(runtimeCtx).then(validatedContext => {
          setRuntimeContext({
            data: validatedContext,
            loading: false,
            error: undefined
          })
        }).catch((e) => {
          console.error(e);
          setRuntimeContext({
            data: undefined,
            loading: false,
            error: `retrieved context is malformed`
          })
        })

      })
      .catch(() => {
        setRuntimeContext({
          error: `No ${configFilename} found`,
          loading: false,
          data: undefined
        });
      })
  }, [configFilename, setRuntimeContext]);

  return (
    <RuntimeContext.Provider value={runtimeContext}>
      {children}
    </RuntimeContext.Provider>
  )
};

export function useRuntimeContext() {
  if (RuntimeContext === undefined) {
    throw new Error(`useRuntimeContext must be used within a runtimeContextProvider`);
  }

  return useContext(RuntimeContext);
}
