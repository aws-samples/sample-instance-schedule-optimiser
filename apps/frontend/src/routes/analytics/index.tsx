import ContentLayout from '@cloudscape-design/components/content-layout';
import Header from '@cloudscape-design/components/header';
import { createFileRoute } from '@tanstack/react-router';
import ApplicationsTable from '../../components/ApplicationsTable';
import { useApplicationData } from '../../providers/AppData';

export const Route = createFileRoute('/analytics/')({
  component: () => <Analytics />,
});

function Analytics() {
  const { isLoading, isError, data } = useApplicationData();
  return (
    <ContentLayout
      headerVariant="high-contrast"
      defaultPadding={true}
      header={
        <Header variant="h1" description={'Deep dive into application usage analytics'}>
          Analytics
        </Header>
      }>
      <ApplicationsTable loading={isLoading} items={data?.applications} />
    </ContentLayout>
  );
}
