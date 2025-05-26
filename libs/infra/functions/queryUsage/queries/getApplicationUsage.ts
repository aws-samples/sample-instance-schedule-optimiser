import { z } from 'zod';
import { Query } from '../Query';

export type Record = {
  applicationid: string;
  fiveMinuteWindow: string;
  eventCount: string;
};

const validator = z.object({
  applicationId: z.string(),
  startTime: z.number().optional(),
  endTime: z.number().optional(),
});

export const getApplicationUsage: Query<'getApplicationUsage', Record> = {
  queryName: 'getApplicationUsage',
  generateQueryString: (table, input) => {
    const { applicationId, startTime, endTime } = validator.parse(input ?? {});
    const filters: string[] = [`applicationId = '${applicationId}'`];

    if (startTime !== undefined) {
      filters.push(`timestamp >= '${startTime}'`);
    }
    if (endTime !== undefined) {
      filters.push(`timestamp <= '${endTime}'`);
    }

    return `
    SELECT
      applicationId,
      FLOOR(
        CAST(timestamp as integer)/300
      ) * 300 AS fiveMinuteWindow,
      COUNT(*) as eventCount
    FROM "${table}"
    ${filters.length > 0 ? `WHERE ${filters.join(' AND ')}` : ''}
    GROUP BY 1,2
    ORDER BY fiveMinuteWindow ASC
    `;
  },
};
