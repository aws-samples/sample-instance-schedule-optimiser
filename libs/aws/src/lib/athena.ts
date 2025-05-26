import {
  AthenaClient,
  GetQueryExecutionCommand,
  GetQueryResultsCommand,
  GetQueryResultsCommandInput,
  GetQueryResultsCommandOutput,
  StartQueryExecutionCommand,
  StartQueryExecutionCommandInput,
  StartQueryExecutionCommandOutput,
} from '@aws-sdk/client-athena';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export type Client = AthenaClient;

export async function runAthenaQuery<T extends Record<string, unknown> = Record<string, unknown>>(
  client: AthenaClient,
  database: string,
  catalog: string,
  workgroup: string,
  outputLocation: string,
  query: string,
  queryIdentifier = '',
) {
  const queryIdentifierPrefix = queryIdentifier ? `[${queryIdentifier}] ` : '';

  // Start the query
  const queryInput: StartQueryExecutionCommandInput = {
    QueryString: query,
    QueryExecutionContext: {
      Database: database,
      Catalog: catalog,
    },
    WorkGroup: workgroup,
    ResultConfiguration: {
      OutputLocation: outputLocation,
    },
  };

  const queryCommand = new StartQueryExecutionCommand(queryInput);

  let queryResponse: StartQueryExecutionCommandOutput;
  try {
    queryResponse = await client.send(queryCommand);
  } catch (e) {
    console.log(`${queryIdentifierPrefix}Failed on query`);
    console.log(JSON.stringify({ queryInput }, null, 2));
    throw e;
  }

  const qId = queryResponse.QueryExecutionId;
  if (!qId) throw new Error(`${queryIdentifierPrefix}No query ID`);

  // Check the query and wait for it to finish
  let complete = false;
  do {
    console.log(`${queryIdentifierPrefix}checking execution status`);
    const checkCommand = new GetQueryExecutionCommand({
      QueryExecutionId: qId,
    });
    const checkResponse = await client.send(checkCommand);
    if (
      checkResponse.QueryExecution?.Status?.State === 'RUNNING' ||
      checkResponse.QueryExecution?.Status?.State === 'QUEUED'
    ) {
      console.log(`${queryIdentifierPrefix}query not complete, sleeping for 1 second`);
      await sleep(1000);
    } else if (checkResponse.QueryExecution?.Status?.State === 'SUCCEEDED') {
      complete = true;
      console.log(`${queryIdentifierPrefix}query complete`);
    } else {
      complete = true;
      console.log(`${queryIdentifierPrefix}query in failure state`);
      console.log(checkResponse.QueryExecution?.Status?.State);
    }
  } while (!complete);

  // Get the results
  let nextToken: string | undefined = undefined;
  const results: NonNullable<NonNullable<GetQueryResultsCommandOutput['ResultSet']>['Rows']> = [];
  do {
    const input: GetQueryResultsCommandInput = {
      QueryExecutionId: qId,
      MaxResults: 1000,
      NextToken: nextToken,
    };
    const command = new GetQueryResultsCommand(input);
    const response = await client.send(command);
    nextToken = response.NextToken;
    results.push(...(response.ResultSet?.Rows ?? []));
    console.log(`${queryIdentifierPrefix}got page, total results: ${results.length}`);
  } while (nextToken !== undefined);

  const flattenedResult = results.map((r) => {
    return r.Data?.map((d) => d.VarCharValue);
  });

  const [key, ...data] = flattenedResult;
  if (key === undefined) {
    throw new Error(`${queryIdentifierPrefix}no keys`);
  }
  const finalResult = data.map((d) => {
    return d!.reduce(
      (accum, v, i) => {
        const k = (key as string[])[i];
        accum[k] = v!;
        return accum;
      },
      {} as Record<string, string>,
    );
  });

  return finalResult as T[];
}

export function getOutputLocation(s3QueryOutputBucketName: string, s3QueryOutputBucketPrefix?: string) {
  return `s3://${s3QueryOutputBucketName}/${s3QueryOutputBucketPrefix ? `${s3QueryOutputBucketPrefix}/` : ''}`;
}
