import { useCollection } from '@cloudscape-design/collection-hooks';
import { Container, Spinner } from '@cloudscape-design/components';
import Box from '@cloudscape-design/components/box';
import Button from '@cloudscape-design/components/button';
import Header from '@cloudscape-design/components/header';
import SpaceBetween from '@cloudscape-design/components/space-between';
import Table, { TableProps } from '@cloudscape-design/components/table';
import TextFilter from '@cloudscape-design/components/text-filter';
import { useNavigate } from '@tanstack/react-router';
import * as React from 'react';
import { useApplicationData } from '../providers/AppData';
import TableBox from './TableBox';

type ApplicationsTableProps = {
  loading: boolean;
  items: string[] | undefined;
};

export default function ApplicationsTable(props: ApplicationsTableProps) {
  const nav = useNavigate();
  const data = useApplicationData();

  const columnDefinitions = React.useMemo<readonly TableProps.ColumnDefinition<string>[]>(() => {
    return [
      {
        id: 'applicationId',
        header: 'Applicaiton ID',
        cell: (item) => <div>{item}</div>,
        isRowHeader: true,
        sortingField: 'applicationId',
      },
      {
        id: 'actions',
        header: 'Actions',
        cell: (item) => (
          <SpaceBetween size="xl" direction="horizontal">
            <Button
              variant="inline-link"
              onClick={() => nav({ to: '/analytics/$applicationId', params: { applicationId: item } })}
              ariaLabel={`View ${item} usage`}>
              View usage
            </Button>
          </SpaceBetween>
        ),
        minWidth: 170,
      },
    ];
  }, [nav]);

  const { items, filteredItemsCount, filterProps } = useCollection(props.items || [], {
    filtering: {
      empty: TableBox('No applications'),
      noMatch: TableBox('No matching applications'),
    },
    sorting: { defaultState: { sortingColumn: columnDefinitions[0] } },
    selection: {},
  });

  return (
    <Container>
      <Table
        loading={props.loading}
        variant="full-page"
        filter={
          <TextFilter
            {...filterProps}
            filteringPlaceholder="Find Application"
            filteringAriaLabel="Filter Applications"
            filteringClearAriaLabel="Clear"
            countText={`${filteredItemsCount} recommendations`}
          />
        }
        stickyHeader={true}
        stripedRows={true}
        renderAriaLive={({ firstIndex, lastIndex, totalItemsCount }) =>
          `Displaying items ${firstIndex} to ${lastIndex} of ${totalItemsCount}`
        }
        columnDefinitions={columnDefinitions}
        items={items}
        loadingText="Loading recommendations"
        trackBy="applicationId"
        empty={
          <Box margin={{ vertical: 'xs' }} textAlign="center" color="inherit">
            <SpaceBetween size="m">
              <b>No recommendations</b>
            </SpaceBetween>
          </Box>
        }
        header={
          <Header
            counter={`(${(props.items ?? []).length})`}
            description={
              data.isLoading ? (
                <Spinner />
              ) : (
                `Last Updated: ${data.data?.lastRun ? new Date(data.data?.lastRun).toLocaleString() : '?'}`
              )
            }>
            Applications
          </Header>
        }
      />
    </Container>
  );
}
