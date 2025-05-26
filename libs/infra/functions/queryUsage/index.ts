import { AthenaClient } from '@aws-sdk/client-athena';
import { runAthenaQuery } from '@cost-optimiser/aws';
import { stringToJSONSchema, validateEnvs } from '@cost-optimiser/helpers';
import type { APIGatewayProxyHandlerV2WithJWTAuthorizer } from 'aws-lambda';
import { z } from 'zod';
import { availableQueries, getQuery } from './QueryHandler';

export type Envs = {
  WORKGROUP: string;
  DATABASE: string;
  CATALOG: string;
  PROCESSED_TRAFFIC_TABLE: string;
  OUTPUT_LOCATION: string;
};

const client = new AthenaClient();

const validator = z.object({
  queryName: z
    .string()
    .refine((val) => (availableQueries.map((q) => q.queryName) as string[]).includes(val), 'queryName does not exist'),
  input: z.any().optional(),
});

export const handler: APIGatewayProxyHandlerV2WithJWTAuthorizer<z.infer<typeof validator>> = async function handler(
  event,
) {
  try {
    const { WORKGROUP, CATALOG, DATABASE, PROCESSED_TRAFFIC_TABLE, OUTPUT_LOCATION } = validateEnvs<keyof Envs>(
      'WORKGROUP',
      'CATALOG',
      'DATABASE',
      'PROCESSED_TRAFFIC_TABLE',
      'OUTPUT_LOCATION',
    );

    const body = stringToJSONSchema.pipe(validator).parse(event.body);
    console.log(`Validated input:\n${JSON.stringify(body, null, 2)}`);

    const query = getQuery(body.queryName);
    const queryString = query.generateQueryString(PROCESSED_TRAFFIC_TABLE, body.input);
    console.log(`Generated query:\n${queryString}`);

    const finalResult = await runAthenaQuery(
      client,
      DATABASE,
      CATALOG,
      WORKGROUP,
      OUTPUT_LOCATION,
      queryString,
      'UsageRecords',
    );

    return {
      statusCode: 200,
      headers: {
        'Access-Control-Allow-Origin': '*', // Required for CORS support to work
        'Access-Control-Allow-Credentials': true, // Required for cookies, authorization headers with HTTPS
      },
      body: JSON.stringify(finalResult, null, 2),
    };
  } catch (e) {
    console.error(e);
    return {
      statusCode: 502,
      headers: {
        'Access-Control-Allow-Origin': '*', // Required for CORS support to work
        'Access-Control-Allow-Credentials': true, // Required for cookies, authorization headers with HTTPS
      },
      body: 'something went wrong',
    };
  }
};
