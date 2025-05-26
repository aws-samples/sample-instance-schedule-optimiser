import { Annotations, Duration } from 'aws-cdk-lib';
import { Runtime, Tracing } from 'aws-cdk-lib/aws-lambda';
import { NodejsFunction, NodejsFunctionProps, SourceMapMode } from 'aws-cdk-lib/aws-lambda-nodejs';
import { Construct } from 'constructs';
import * as path from 'path';

export const createFunction = (
  construct: Construct,
  id: string,
  envs?: Record<string, string | undefined>,
  overrides?: NodejsFunctionProps,
) => {
  const lambdaFunction = new NodejsFunction(construct, `${id.charAt(0).toUpperCase() + id.slice(1)}`, {
    entry: path.resolve(__dirname, `../functions/${id}/index.ts`),
    functionName: `${id}`,
    memorySize: 256,
    timeout: Duration.seconds(10),
    runtime: Runtime.NODEJS_20_X,
    handler: 'handler',
    tracing: Tracing.PASS_THROUGH,
    environment: {
      NODE_OPTIONS: '--enable-source-maps',
      ...envs,
    },
    bundling: {
      minify: false, // minify code, defaults to false
      sourceMap: true, // include source map, defaults to false
      sourceMapMode: SourceMapMode.INLINE, // defaults to nodeLambda.SourceMapMode.DEFAULT
      sourcesContent: true, // include original source into source map, defaults to true
      target: 'es2020',
    },
    ...overrides,
  });
  Annotations.of(lambdaFunction).acknowledgeWarning('@aws-cdk/aws-lambda-nodejs:variableRuntimeExternals');
  return lambdaFunction;
};
