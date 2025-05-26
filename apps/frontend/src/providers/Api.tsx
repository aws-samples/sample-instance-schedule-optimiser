import type { GetPricing, GetRecommendations } from '@cost-optimiser/infra';
import { useQuery } from '@tanstack/react-query';
import dayjs from 'dayjs';
import { get, post } from 'aws-amplify/api'

const queryPath = 'query';

export function useGetApplications() {
  return useQuery({
    queryKey: ['applications'],
    queryFn: async () => {
      return post({
        apiName: 'main',
        path: queryPath,
        options: {
          body: {
            queryName: 'getApplications',
          },
        },
      }).response
        .then((response) => response.body.json())
        .then((d) => (d as { applicationid: string }[]).map((r) => r.applicationid).sort((a, b) => a.localeCompare(b)))
    },
  });
}

export function useGetApplicationsUsage(
  applicationId: string,
  startTime?: number | undefined,
  endTime?: number | undefined,
) {
  return useQuery({
    queryKey: ['applications', 'usage', applicationId, { startTime, endTime }],
    queryFn: async () => {
      return post(
        {
          apiName: 'main',
          path: queryPath,
          options: {
            // eslint-disable-next-line @typescript-eslint/ban-ts-comment
            // @ts-ignore
            body: {
              queryName: 'getApplicationUsage',
              input: {
                applicationId,
                startTime,
                endTime,
              },
            },
          },
        }).response.then((response) => response.body.json()) as Promise<{ applicationId: string; fiveMinuteWindow: string; eventCount: string }[]>;
    },
  });
}

export function useGetInstanceUsageByApplication(applicationId: string) {
  return useQuery({
    queryKey: ['application', { applicationId }],
    queryFn: async ({ signal }) => {
      return post({
        apiName: 'main',
        path: queryPath,
        options: {
          body: {
            queryName: 'getInstanceUsageByApplication',
            input: {
              applicationId,
              startTime: dayjs().subtract(1, 'day').toDate().getTime() / 1000,
            },
          }
        }
      }).response
        .then((d) => d.body.json()) as Promise<{ applicationId: string; fiveMinuteWindow: string; eventCount: string }[]>;
    },
  });
}

export function useGetRecommendations() {
  return useQuery({
    queryKey: ['recommendations'],
    queryFn: async ({ signal }) => {
      return get({
        apiName: 'main',
        path: 'recommendations',
      }).response
        .then((d) => d.body.json()) as Promise<GetRecommendations>;
    },
  });
}

export function useGetLastRun() {
  return useQuery({
    queryKey: ['info'],
    queryFn: async ({ signal }) => {
      return get({
        apiName: 'main',
        path: 'info',
      }).response
        .then((d) => d.body.json() as Promise<{ lastRun?: number }>)
        .then((d) => d.lastRun ?? -1) as Promise<{ lastRun: number | undefined }>
    },
  });
}

export function useGetPricing() {
  return useQuery({
    queryKey: ['pricing'],
    queryFn: async ({ signal }) => {
      return get({
        apiName: 'main',
        path: 'pricing',
      }).response
        .then((d) => d.body.json() as Promise<GetPricing>);
    },
  });
}
