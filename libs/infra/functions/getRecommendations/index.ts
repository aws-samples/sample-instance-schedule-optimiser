import { S3Client } from '@aws-sdk/client-s3';
import { downloadJSONFile, listDirectory } from '@cost-optimiser/aws';
import { validateEnvs } from '@cost-optimiser/helpers';
import { APIGatewayProxyHandlerV2 } from 'aws-lambda';
import { z, ZodType } from 'zod';
import { RecommendationsFile } from '../calculateRecommendations';

export type Envs = {
  RECOMMENDATIONS_BUCKET: string;
  RECOMMENDATIONS_PREFIX: string;
};

const s3Client = new S3Client();

const recommendationErrorValidator = z.object({
  applicationId: z.string(),
  status: z.literal('NOT_ENOUGH_DATA'),
  message: z.string(),
}) satisfies z.ZodType<Extract<RecommendationsFile['recommendations'][number], { status: 'NOT_ENOUGH_DATA' }>>;

const recommendationsValidator = z.object({
  applicationId: z.string(),
  status: z.literal('RECOMMENDATIONS'),
  recommendedPeriods: z
    .object({
      from: z.number(),
      to: z.number(),
    })
    .array(),
}) satisfies z.ZodType<Extract<RecommendationsFile['recommendations'][number], { status: 'RECOMMENDATIONS' }>>;

const recommendationFileValidator = z.object({
  runAt: z.number(),
  from: z.number(),
  to: z.number(),
  recommendations: z.discriminatedUnion('status', [recommendationErrorValidator, recommendationsValidator]).array(),
}) satisfies ZodType<RecommendationsFile>;

export type BodyReturnType =
  | {
      status: 'NO_RESULTS';
    }
  | {
      status: 'RESULTS';
      data: z.infer<typeof recommendationFileValidator>;
    };

export const handler: APIGatewayProxyHandlerV2 = async () => {
  try {
    const { RECOMMENDATIONS_BUCKET, RECOMMENDATIONS_PREFIX } = validateEnvs<keyof Envs>(
      'RECOMMENDATIONS_BUCKET',
      'RECOMMENDATIONS_PREFIX',
    );

    // Find the last time this was run
    const existingScans = await listDirectory(s3Client, RECOMMENDATIONS_BUCKET, RECOMMENDATIONS_PREFIX);
    const lastFile =
      existingScans.length > 0 ? existingScans.sort((a, b) => a.localeCompare(b))[existingScans.length - 1] : undefined;

    let body: BodyReturnType = {
      status: 'NO_RESULTS',
    };

    if (lastFile) {
      // Timestamps are in seconds
      console.log(`latest file: ${lastFile}`);

      const lastRunRecommendations = await downloadJSONFile(
        s3Client,
        {
          bucket: RECOMMENDATIONS_BUCKET,
          key: lastFile,
        },
        recommendationFileValidator,
      );
      if (lastRunRecommendations) {
        body = {
          status: 'RESULTS',
          data: lastRunRecommendations,
        };
      }
    }

    console.log(JSON.stringify({ response: body }, null, 2));

    return {
      statusCode: 200,
      headers: {
        'Access-Control-Allow-Origin': '*', // Required for CORS support to work
        'Access-Control-Allow-Credentials': true, // Required for cookies, authorization headers with HTTPS
      },
      body: JSON.stringify(body, null, 2),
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
