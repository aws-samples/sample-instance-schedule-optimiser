import { RouterProvider, createRouter } from '@tanstack/react-router';
import React from 'react';
import ReactDOM from 'react-dom/client';
import './index.css';
import '@aws-amplify/ui-react/styles.css';
import RuntimeContextProvider from './providers/RuntimeContextProvider';
import AuthWrapper from './providers/AuthWrapper';
import { I18nProvider } from '@cloudscape-design/components/i18n';
import messages from '@cloudscape-design/components/i18n/messages/all.en';

// Import the generated route tree
import { routeTree } from './routeTree.gen';

// Create a new router instance
const router = createRouter({ routeTree });

// Register the router instance for type safety
declare module '@tanstack/react-router' {
  interface Register {
    router: typeof router;
  }
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <I18nProvider locale="en" messages={[messages]}>
      <RuntimeContextProvider>
        <AuthWrapper>
          <RouterProvider router={router} />
        </AuthWrapper>
      </RuntimeContextProvider>
    </I18nProvider>
  </React.StrictMode>,
);

