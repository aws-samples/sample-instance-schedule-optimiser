import { S3Client } from '@aws-sdk/client-s3';
import { listDirectory } from '@cost-optimiser/aws';
import { validateEnvs } from '@cost-optimiser/helpers';
import type { APIGatewayProxyHandlerV2WithJWTAuthorizer } from 'aws-lambda';

const s3Client = new S3Client();

export type Envs = {
  PROCESSED_TRAFIC_BUCKET: string;
  PROCESSED_TRAFFIC_PREFIX: string;
};

export const handler: APIGatewayProxyHandlerV2WithJWTAuthorizer<never> = async function handler() {
  try {
    const { PROCESSED_TRAFIC_BUCKET, PROCESSED_TRAFFIC_PREFIX } = validateEnvs<keyof Envs>(
      'PROCESSED_TRAFIC_BUCKET',
      'PROCESSED_TRAFFIC_PREFIX',
    );

    // Find the last time this was run
    const existingScans = await listDirectory(s3Client, PROCESSED_TRAFIC_BUCKET, PROCESSED_TRAFFIC_PREFIX);
    const previousTimestamps = existingScans.map((path) =>
      path.replace(PROCESSED_TRAFFIC_PREFIX, '').replace('.json', ''),
    );
    const lastTimestamp =
      previousTimestamps.length > 0
        ? previousTimestamps.sort((a, b) => a.localeCompare(b))[previousTimestamps.length - 1]
        : undefined;

    // Timestamps are in milliseconds
    console.log(`last run: ${lastTimestamp}`);

    return {
      statusCode: 200,
      headers: {
        'Access-Control-Allow-Origin': '*', // Required for CORS support to work
        'Access-Control-Allow-Credentials': true, // Required for cookies, authorization headers with HTTPS
      },
      body: JSON.stringify({ lastRun: lastTimestamp ? +lastTimestamp : undefined }, null, 2),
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
