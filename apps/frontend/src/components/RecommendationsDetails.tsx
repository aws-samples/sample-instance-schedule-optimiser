import Container from '@cloudscape-design/components/container';
import Header from '@cloudscape-design/components/header';
import KeyValuePairs from '@cloudscape-design/components/key-value-pairs';
import SpaceBetween from '@cloudscape-design/components/space-between';
import Spinner from '@cloudscape-design/components/spinner';
import Table, { TableProps } from '@cloudscape-design/components/table';
import { secondsOfDayToHM } from '@cost-optimiser/helpers';
import { useMemo } from 'react';
import useApplicationPricing from '../hooks/useApplicationPricing';
import { calculateSecondsSaved, displayAmountSaved } from '../utils/pricing';

type RecommendationDetailsProps = {
  recommendedPeriods: {
    from: number;
    to: number;
  }[];
  applicationId: string;
};

export default function RecommendationDetails(props: RecommendationDetailsProps) {
  const pricing = useApplicationPricing(props.applicationId);
  const totalApplicationSecondsSaved = calculateSecondsSaved(props.recommendedPeriods);

  const columnDefinitions = useMemo<
    readonly TableProps.ColumnDefinition<(typeof props.recommendedPeriods)[number]>[]
  >(() => {
    return [
      {
        id: 'from',
        header: 'From',
        cell: (item) => secondsOfDayToHM(item.from),
        isRowHeader: true,
        sortingField: 'applicationId',
      },
      {
        id: 'to',
        header: 'To',
        cell: (item) => secondsOfDayToHM(item.to),
      },
      {
        id: 'timeSaved',
        header: 'Seconds saved',
        cell: (item) => item.to - item.from,
      },
      {
        id: 'potentialSavings',
        header: <div className="min-w-fit">Potential Savings</div>,
        cell: (item) =>
          pricing.isLoading ? (
            <Spinner />
          ) : pricing.data ? (
            `${displayAmountSaved(item.to - item.from, pricing.data.pricingPerHour)}/day`
          ) : (
            '?'
          ),
      },
    ];
  }, [pricing]);

  return (
    <SpaceBetween direction="vertical" size="xl">
      <Container header={<Header>Overview</Header>}>
        <KeyValuePairs
          items={[
            {
              label: 'Total Seconds saved',
              value: props.recommendedPeriods.reduce((accum, r) => {
                return accum + r.to - r.from;
              }, 0),
            },
            {
              label: 'Total Savings',
              value: pricing.isLoading ? (
                <Spinner />
              ) : pricing.data ? (
                `${displayAmountSaved(totalApplicationSecondsSaved, pricing.data.pricingPerHour)}/day`
              ) : (
                '?'
              ),
            },
          ]}
          columns={2}
        />
      </Container>
      <Container header={<Header>Saving Recommendations</Header>}>
        <Table
          variant="full-page"
          stickyHeader={true}
          stripedRows={true}
          columnDefinitions={columnDefinitions}
          items={props.recommendedPeriods}
          trackBy="from"
        />
      </Container>
    </SpaceBetween>
  );
}
