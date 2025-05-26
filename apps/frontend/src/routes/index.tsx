import { Container, SpaceBetween, Spinner } from '@cloudscape-design/components';
import ContentLayout from '@cloudscape-design/components/content-layout';
import Header from '@cloudscape-design/components/header';
import KeyValuePairs from '@cloudscape-design/components/key-value-pairs';
import { createFileRoute } from '@tanstack/react-router';
import { useMemo } from 'react';
import RecommendationsTable from '../components/RecommendationsTable';
import { useGetPricing, useGetRecommendations } from '../providers/Api';
import { useApplicationData } from '../providers/AppData';
import { calculatePricePerHour, calculateSecondsSaved, displayPrice } from '../utils/pricing';

export const Route = createFileRoute('/')({
  component: Recommendations,
});

function Recommendations() {
  const { isLoading, isError, data } = useApplicationData();
  const { isLoading: recLoading, isError: recError, data: recData } = useGetRecommendations();
  const { isLoading: pricingLoading, isError: pricingError, data: pricingData } = useGetPricing();

  const totalCostSaved = useMemo(() => {
    let savings = 0;
    let dataAvailable = false;

    if (recData && recData.status === 'RESULTS' && pricingData && recData.data.recommendations) {
      recData.data.recommendations.forEach((rec) => {
        const appId = rec.applicationId;
        const appPricing = pricingData[appId];
        if (rec.status === 'RECOMMENDATIONS' && appPricing) {
          const secondsSaved = calculateSecondsSaved(rec.recommendedPeriods);
          const totalAppSavings = calculatePricePerHour(secondsSaved, appPricing.pricingPerHour);
          savings += totalAppSavings;
          dataAvailable = true;
        }
      });
    }
    if (!dataAvailable) return undefined;
    return savings;
  }, [recData, pricingData]);

  return (
    <ContentLayout
      headerVariant="high-contrast"
      defaultPadding={true}
      header={
        <Header description={'Recommendations on potential cost saving activites for application'} variant="h1">
          Recommendations
        </Header>
      }>
      <SpaceBetween size="l">
        <Container variant="default">
          <KeyValuePairs
            columns={3}
            items={[
              {
                label: 'Applications',
                value: isLoading ? (
                  <Spinner />
                ) : (
                  <div className="text-3xl text-gray-500">{isError ? '?' : data.applications.length}</div>
                ),
              },
              {
                label: 'Recommendations',
                value: recLoading ? (
                  <Spinner />
                ) : (
                  <div className="text-3xl text-gray-500">
                    {recError || !recData
                      ? '?'
                      : recData.status === 'NO_RESULTS'
                        ? 'N/A'
                        : recData.data.recommendations.filter(
                            (r) => r.status === 'RECOMMENDATIONS' && r.recommendedPeriods.length > 0,
                          ).length}
                  </div>
                ),
              },
              {
                label: 'Potential Savings',
                value: pricingLoading ? (
                  <Spinner />
                ) : (
                  <div className="text-3xl text-gray-500">
                    {pricingError || !totalCostSaved ? '?' : `${displayPrice(totalCostSaved)}/day`}
                  </div>
                ),
              },
            ]}
          />
        </Container>
        <RecommendationsTable
          isLoading={recLoading}
          recommendations={recData?.status === 'RESULTS' ? recData.data.recommendations : []}
        />
      </SpaceBetween>
    </ContentLayout>
  );
}
