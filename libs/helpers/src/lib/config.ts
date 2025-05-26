import path from 'path';
// eslint-disable-next-line @nx/enforce-module-boundaries
import config from '../../../../config';
import { writeJSONtoFile } from './file';

export function getConfig() {
  const defaults = {
    outputDirectory: 'output',
    performCurrentStateCheck: false,
  } as const;

  return {
    ...defaults,
    ...config,
  };
}

export function writeToOutput(data: Parameters<typeof writeJSONtoFile>[0], filename: string) {
  const { outputDirectory } = getConfig();
  const outputFullPath = path.join(__dirname, '../../../../', outputDirectory, filename);
  writeJSONtoFile(data, outputFullPath);
}
