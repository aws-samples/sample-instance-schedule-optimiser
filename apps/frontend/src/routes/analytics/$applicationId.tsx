import { Container, ContentLayout, Spinner } from '@cloudscape-design/components';
import Button from '@cloudscape-design/components/button';
import DateRangePicker, { DateRangePickerProps } from '@cloudscape-design/components/date-range-picker';
import Header from '@cloudscape-design/components/header';
import SpaceBetween from '@cloudscape-design/components/space-between';
import '@cloudscape-design/global-styles/index.css';
import { addMissingTimeRecords } from '@cost-optimiser/helpers';
import { createFileRoute } from '@tanstack/react-router';
import dayjs from 'dayjs';
import { EChartsCoreOption } from 'echarts';
import ReactEcharts from 'echarts-for-react';
import { useMemo, useRef, useState } from 'react';
import { useGetApplicationsUsage } from '../../providers/Api';

export const Route = createFileRoute('/analytics/$applicationId')({
  component: AnalyticsPage,
});

function AnalyticsPage() {
  const { applicationId } = Route.useParams();
  const [dateRange, setDateRange] = useState<DateRangePickerProps.Value | null>({
    type: 'relative',
    amount: 1,
    unit: 'day',
  });

  const timeFilters = useMemo(() => {
    // Filter based on selected time from the time filter dropdown
    let startDate: number;
    let endDate: number;
    if (dateRange?.type === 'relative') {
      endDate = Date.now() / 1000;
      startDate = dayjs().subtract(dateRange.amount, dateRange.unit).toDate().getTime() / 1000;
    } else if (dateRange?.type === 'absolute') {
      startDate = new Date(dateRange.startDate).getTime() / 1000;
      endDate = new Date(dateRange.endDate).getTime() / 1000;
    } else {
      throw new Error('unknown daterange type received');
    }

    return {
      startDate,
      endDate,
    };
  }, [dateRange]);

  const {
    isLoading: usageLoading,
    data: usageData,
    refetch,
  } = useGetApplicationsUsage(applicationId, timeFilters.startDate, timeFilters.endDate);

  const echartRef = useRef<ReactEcharts | null>(null);

  const graphData = useMemo(() => {
    // Fill in missing datapoints for each step in the application
    const convertedRecords = (usageData ?? []).map((r) => {
      return {
        ...r,
        eventCount: +r.eventCount,
        fiveMinuteWindow: +r.fiveMinuteWindow,
      };
    });

    const filledInRecords =
      convertedRecords.length > 0
        ? addMissingTimeRecords(timeFilters.startDate, timeFilters.endDate, 300, convertedRecords, 'fiveMinuteWindow', {
            applicationId,
            eventCount: 0,
          })
        : convertedRecords;

    const groupedApplicationUsageMap = Object.values(filledInRecords).reduce(
      (appAccum, usageEntry) => {
        const applicationRecord = appAccum[usageEntry.applicationId] ?? {
          applicationId: usageEntry.applicationId,
          usage: [],
        };

        applicationRecord.usage.push({
          timestamp: new Date(usageEntry.fiveMinuteWindow * 1000),
          eventCount: usageEntry.eventCount,
        });

        appAccum[usageEntry.applicationId] = applicationRecord;
        return appAccum;
      },
      {} as { [applicaitonId: string]: { applicationId: string; usage: { timestamp: Date; eventCount: number }[] } },
    );

    const groupedData = Object.values(groupedApplicationUsageMap);
    console.log({
      groupedData: groupedData.find((a) => a.applicationId === applicationId)?.usage.length,
      convertedRecords: convertedRecords.length,
      filledInRecords: filledInRecords.length,
    });

    // Split the X and Y data
    const groupedSeriesData = groupedData.map((g, i) => ({
      type: 'line',
      datasetIndex: i,
      name: `${g.applicationId}`,
      large: true,
    }));
    const groupedDatasetData = groupedData.map((g) => ({
      dimensions: ['timestamp', 'eventCount'],
      source: g.usage,
    }));

    const option: EChartsCoreOption['baseOption'] = {
      tooltip: {
        trigger: 'axis',
      },
      grid: {
        left: 10,
        right: 20,
        bottom: 70,
        top: '5%',
        containLabel: true,
      },
      toolbox: {
        trigger: 'axis',
        axisPointer: {
          type: 'shadow',
        },
        feature: {
          magicType: { show: true, type: ['line', 'bar'] },
          restore: { show: true },
          dataZoom: {},
          saveAsImage: { show: true },
        },
      },
      xAxis: {
        type: 'time',
        axisLabel: {
          formatter: (val: string) => new Date(val).toISOString().replace('T', '\n').replace('Z', ''),
        },
        silent: false,
        splitLine: {
          show: true,
        },
        splitArea: {
          show: false,
        },
        connectNulls: false,
      },
      dataZoom: [
        {
          type: 'inside',
        },
        {
          type: 'slider',
        },
      ],
      yAxis: {
        type: 'value',
        connectNulls: false,
      },
      dataset: groupedDatasetData,
      series: groupedSeriesData,
    };

    echartRef?.current?.getEchartsInstance().clear();
    return {
      groupedSeriesData,
      groupedDatasetData,
      option,
    };
  }, [usageData, applicationId, timeFilters]);

  return (
    <ContentLayout
      headerVariant="high-contrast"
      defaultPadding={true}
      header={
        <Header
          variant="h1"
          description={'Deep dive into application usage analytics'}
          actions={
            <SpaceBetween direction="horizontal" size="xs">
              <Button
                variant="primary"
                loading={usageLoading}
                onClick={() => {
                  refetch();
                }}>
                Reload
              </Button>
            </SpaceBetween>
          }>
          Analytics - {applicationId}
        </Header>
      }>
      <div className="flex flex-col h-full">
        <Container header={<Header>Filters</Header>}>
          <div
            style={{
              display: 'flex',
              gap: '20px',
              flexDirection: 'row',
              justifyContent: 'space-between',
              alignItems: 'start',
            }}>
            <DateRangePicker
              onChange={({ detail }) => setDateRange(detail.value ?? { type: 'relative', amount: 1, unit: 'day' })}
              value={dateRange}
              relativeOptions={[
                {
                  key: 'previous-5-minutes',
                  amount: 5,
                  unit: 'minute',
                  type: 'relative',
                },
                {
                  key: 'previous-30-minutes',
                  amount: 30,
                  unit: 'minute',
                  type: 'relative',
                },
                {
                  key: 'previous-1-hour',
                  amount: 1,
                  unit: 'hour',
                  type: 'relative',
                },
                {
                  key: 'previous-6-hours',
                  amount: 6,
                  unit: 'hour',
                  type: 'relative',
                },
              ]}
              isValidRange={(range) => {
                if (range?.type === 'absolute') {
                  const [startDateWithoutTime] = range.startDate.split('T');
                  const [endDateWithoutTime] = range.endDate.split('T');
                  if (!startDateWithoutTime || !endDateWithoutTime) {
                    return {
                      valid: false,
                      errorMessage:
                        'The selected date range is incomplete. Select a start and end date for the date range.',
                    };
                  }
                  if (new Date(range.startDate).getTime() - new Date(range.endDate).getTime() > 0) {
                    return {
                      valid: false,
                      errorMessage: 'The selected date range is invalid. The start date must be before the end date.',
                    };
                  }
                }
                return { valid: true };
              }}
              placeholder="Filter by a date and time range"
            />
          </div>
        </Container>
        {usageLoading && (
          <div className="w-full h-6 flex items-center justify-center mt-3">
            <Spinner size="large" />
          </div>
        )}
        <ReactEcharts
          ref={echartRef}
          option={graphData.option}
          style={{ flex: 1, visibility: usageLoading ? 'hidden' : 'visible' }}
        />
      </div>
    </ContentLayout>
  );
}
