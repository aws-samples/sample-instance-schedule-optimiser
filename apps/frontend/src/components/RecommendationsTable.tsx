import { useCollection } from '@cloudscape-design/collection-hooks';
import {
  Box,
  Button,
  Container,
  SpaceBetween,
  Spinner,
  Table,
  TableProps,
  TextFilter,
} from '@cloudscape-design/components';
import Header from '@cloudscape-design/components/header';
import type { GetRecommendations } from '@cost-optimiser/infra';
import { useNavigate } from '@tanstack/react-router';
import * as React from 'react';
import { useGetPricing } from '../providers/Api';
import { useSplitPanel } from '../providers/SplitPanel';
import { calculateSecondsSaved, displayAmountSaved } from '../utils/pricing';
import RecommendationDetails from './RecommendationsDetails';
import TableBox from './TableBox';

type RecommendationsTableProps = {
  isLoading: boolean;
  recommendations: Extract<GetRecommendations, { status: 'RESULTS' }>['data']['recommendations'];
};

export default function RecommendationsTable(props: RecommendationsTableProps) {
  const { recommendations } = props;

  const { setSplitPanelContent } = useSplitPanel();
  const { isLoading: pricingLoading, isError: pricingError, data: pricingData } = useGetPricing();

  const nav = useNavigate();

  const availableRecommendations = React.useMemo(() => {
    const filteredRecommendations = recommendations.filter(
      (r) => r.status === 'RECOMMENDATIONS' && r.recommendedPeriods.length > 0,
    ) as Extract<(typeof recommendations)[number], { status: 'RECOMMENDATIONS' }>[];
    return filteredRecommendations;
  }, [recommendations]);

  const columnDefinitions = React.useMemo<
    readonly TableProps.ColumnDefinition<(typeof availableRecommendations)[number]>[]
  >(() => {
    return [
      {
        id: 'applicationId',
        header: 'Applicaiton ID',
        cell: (item) => item.applicationId,
        isRowHeader: true,
        sortingField: 'applicationId',
      },
      {
        id: 'recommendedPeriods',
        header: 'Recommended shutdowns',
        cell: (item) => item.recommendedPeriods.length,
      },
      {
        id: 'potentialSavings',
        header: <div className="min-w-fit">Potential Savings</div>,
        cell: (item) => {
          const secondsSaved = calculateSecondsSaved(item.recommendedPeriods);
          const appPricing = pricingData ? pricingData[item.applicationId] : undefined;
          return pricingLoading ? (
            <Spinner />
          ) : appPricing !== undefined && pricingError === false ? (
            `${displayAmountSaved(secondsSaved, appPricing.pricingPerHour)}/day`
          ) : (
            '?'
          );
        },
      },
      {
        id: 'actions',
        header: 'Actions',
        cell: (item) => (
          <SpaceBetween size="xl" direction="horizontal">
            <Button
              variant="inline-link"
              onClick={() => {
                setSplitPanelContent(
                  `${item.applicationId} Recommendations`,
                  <RecommendationDetails
                    applicationId={item.applicationId}
                    recommendedPeriods={item.recommendedPeriods}
                  />,
                );
              }}
              ariaLabel={`View ${item.applicationId} recommendations`}>
              View recommendations
            </Button>
            <Button
              variant="inline-link"
              onClick={() => nav({ to: '/analytics/$applicationId', params: { applicationId: item.applicationId } })}
              ariaLabel={`View ${item.applicationId} usage`}>
              View usage
            </Button>
          </SpaceBetween>
        ),
        minWidth: 170,
      },
    ];
  }, [nav, pricingData, pricingError, pricingLoading, setSplitPanelContent]);

  const { items, filteredItemsCount, filterProps } = useCollection(availableRecommendations, {
    filtering: {
      empty: TableBox('No recommendations'),
      noMatch: TableBox('No matching recommendations'),
    },
    sorting: { defaultState: { sortingColumn: columnDefinitions[0] } },
    selection: {},
  });

  return (
    <Container>
      <Table
        loading={props.isLoading}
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
        header={<Header counter={`(${availableRecommendations.length})`}>Recommendations</Header>}
      />
    </Container>
  );
}
