import { Query } from '../Query';

export type GetApplicationsRecord = {
  applicationid: string;
};

export const getApplicationsQuery: Query<'getApplications', GetApplicationsRecord> = {
  queryName: 'getApplications',
  generateQueryString: (table: string) => `
  SELECT DISTINCT
    applicationid
  FROM
    "${table}"
`,
};
