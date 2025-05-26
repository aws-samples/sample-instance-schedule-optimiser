import { SideNavigation, SideNavigationProps } from '@cloudscape-design/components';
import AppLayout from '@cloudscape-design/components/app-layout';
import { I18nProvider } from '@cloudscape-design/components/i18n';
import enMessages from '@cloudscape-design/components/i18n/messages/all.en';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createRootRoute, Outlet, ParseRoute, useNavigate, useRouterState } from '@tanstack/react-router';
import { TanStackRouterDevtools } from '@tanstack/router-devtools';
import { useState } from 'react';
import ApplicationDataProvider from '../providers/AppData';
import { Notifications } from '../providers/Notifications';
import { SplitPanelProvider, useSplitPanel } from '../providers/SplitPanel';
import { routeTree } from '../routeTree.gen';

const queryClient = new QueryClient();

export const Route = createRootRoute({
  component: RootLayout,
});

const header = { text: 'Cost Optimiser', href: '/' };

const items: (SideNavigationProps.Item & { href: ParseRoute<typeof routeTree>['fullPath'] })[] = [
  { type: 'link', text: 'Recommendations', href: '/' },
  { type: 'link', text: 'Analytics', href: '/analytics' },
];

function RootLayout() {
  return (
    <QueryClientProvider client={queryClient}>
      <ApplicationDataProvider>
        <I18nProvider messages={[enMessages]}>
          <SplitPanelProvider>
            <CustomAppLayout />
          </SplitPanelProvider>
          <TanStackRouterDevtools />
        </I18nProvider>
      </ApplicationDataProvider>
    </QueryClientProvider>
  );
}

function CustomAppLayout() {
  const [navOpen, setNavOpen] = useState(true);
  const nav = useNavigate();

  const {
    location: { pathname },
  } = useRouterState();
  const activeHref = '/' + pathname.split('/')[1];

  const { splitPanelOpen, onSplitPanelToggle, splitPanelSize, onSplitPanelResize, splitPanelContent } = useSplitPanel();

  return (
    <AppLayout
      navigationOpen={navOpen}
      navigation={
        <SideNavigation
          items={items}
          header={header}
          activeHref={activeHref}
          onFollow={(e) => {
            e.preventDefault();
            nav({
              to: e.detail.href,
            });
          }}
        />
      }
      onNavigationChange={(e) => {
        setNavOpen(e.detail.open);
      }}
      content={<Outlet />}
      notifications={<Notifications />}
      toolsHide
      disableContentPaddings={true}
      contentType="dashboard"
      splitPanelOpen={splitPanelOpen}
      onSplitPanelToggle={onSplitPanelToggle}
      splitPanelSize={splitPanelSize}
      onSplitPanelResize={onSplitPanelResize}
      splitPanel={splitPanelOpen ? splitPanelContent : undefined}
    />
  );
}
