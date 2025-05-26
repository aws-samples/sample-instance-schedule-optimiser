import { getApplicationsQuery } from './queries/getApplications';
import { getApplicationUsage } from './queries/getApplicationUsage';
import { getInstanceUsageByApplication } from './queries/getInstanceUsageByApplication';

export const availableQueries = [getApplicationsQuery, getApplicationUsage, getInstanceUsageByApplication] as const;

export function getQuery(queryName: string) {
  const foundQuery = availableQueries.find((q) => q.queryName === queryName);

  if (!foundQuery) {
    throw new Error(`Unknow Query ${queryName}`);
  }

  return foundQuery;
}
