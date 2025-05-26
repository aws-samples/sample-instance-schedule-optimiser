import * as path from 'path';
import * as fs from 'fs';

export type JSONValue =
  | string
  | number
  | boolean
  | undefined
  | { [x: string]: JSONValue }
  | Array<JSONValue>;

export function writeJSONtoFile(data: JSONValue, outputFullPath: string) {
  if (!fs.existsSync(path.dirname(outputFullPath))) {
    fs.mkdirSync(path.dirname(outputFullPath));
  }

  fs.writeFileSync(outputFullPath, JSON.stringify(data, null, 2));
}
