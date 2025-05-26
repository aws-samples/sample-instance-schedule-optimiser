import {
  GetObjectCommand,
  HeadObjectCommand,
  ListObjectsV2CommandInput,
  NotFound,
  paginateListObjectsV2,
  PutObjectCommandInput,
  S3,
  S3Client as SDKS3Client,
} from '@aws-sdk/client-s3';
import { Upload } from '@aws-sdk/lib-storage';
import { JSONValue, stringToJSONSchema } from '@cost-optimiser/helpers';
import * as fs from 'fs';
import * as path from 'path';
import * as tmp from 'tmp';
import { ZodType } from 'zod';

export type S3Client = S3 | SDKS3Client;
export type LocationInformation = { bucket: string; key: string };
const oneMB = 1024 * 1024;

export async function uploadFile(
  client: S3Client,
  locationInfo: LocationInformation,
  body: NonNullable<PutObjectCommandInput['Body']>,
) {
  try {
    const parallelUploads3 = new Upload({
      client: client,
      params: {
        Bucket: locationInfo.bucket,
        Key: locationInfo.key,
        Body: body,
      },
      // concurrency configuration
      queueSize: 4,
      // size of each part, in bytes, at least 5MB
      partSize: 1024 * 1024 * 5,
      leavePartsOnError: false,
    });

    parallelUploads3.on('httpUploadProgress', (progress) => {
      console.log(progress);
    });

    await parallelUploads3.done();
  } catch (e) {
    console.log(e);
  }
}

export async function uploadJSONFile(client: S3Client, locationInfo: LocationInformation, json: JSONValue) {
  return uploadFile(client, locationInfo, JSON.stringify(json, null, 2));
}

export async function downloadJSONFile<T extends ZodType<any, any, any>>(
  client: S3Client,
  locationInfo: LocationInformation,
  validator: Parameters<typeof stringToJSONSchema.pipe<T>>[0],
) {
  // check if the file exists first
  const exists = await checkObjectExists(client, locationInfo.bucket, locationInfo.key);
  if (!exists) {
    return undefined;
  }

  const tmpFile = path.join(tmp.dirSync({ tmpdir: '/tmp', unsafeCleanup: true }).name, path.basename(locationInfo.key));

  const writeStream = fs.createWriteStream(tmpFile).on('error', (err) => {
    console.error(err);
    throw err;
  });

  await downloadInChunks(client, locationInfo, writeStream);

  const file = fs.readFileSync(tmpFile).toString();

  const returnObj = stringToJSONSchema.pipe(validator).parse(file);
  return returnObj;
}

const getObjectRange = (
  client: S3Client,
  { bucket, key, start, end }: { bucket: string; key: string; start: number; end: number },
) => {
  const command = new GetObjectCommand({
    Bucket: bucket,
    Key: key,
    Range: `bytes=${start}-${end}`,
  });

  return client.send(command);
};

export const getRangeAndLength = (contentRange: string) => {
  const [range, length] = contentRange.split('/');
  const [start, end] = range.split('-');
  return {
    start: parseInt(start),
    end: parseInt(end),
    length: parseInt(length),
  };
};

export const isComplete = ({ end, length }: { end: number; length: number }) => end === length - 1;

// When downloading a large file, you might want to break it down into
// smaller pieces. Amazon S3 accepts a Range header to specify the start
// and end of the byte range to be downloaded.
const downloadInChunks = async (
  client: S3Client,
  { bucket, key }: LocationInformation,
  writeStream: fs.WriteStream,
) => {
  let rangeAndLength = { start: -1, end: -1, length: -1 };

  while (!isComplete(rangeAndLength)) {
    const { end } = rangeAndLength;
    const nextRange = { start: end + 1, end: end + oneMB };

    console.log(`Downloading bytes ${nextRange.start} to ${nextRange.end}`);

    const { ContentRange, Body } = await getObjectRange(client, {
      bucket,
      key,
      ...nextRange,
    });

    if (Body) {
      writeStream.write(await Body.transformToByteArray());
    }
    if (ContentRange) {
      rangeAndLength = getRangeAndLength(ContentRange);
    }
  }
};

export async function checkObjectExists(client: S3Client, bucket: string, key: string) {
  try {
    const command = new HeadObjectCommand({
      Bucket: bucket,
      Key: key,
    });

    const response = await client.send(command);
    return response.$metadata.httpStatusCode === 200;
  } catch (e) {
    if (e instanceof NotFound) {
      return false;
    } else {
      throw e;
    }
  }
}

export async function listDirectory(client: S3Client, bucket: string, key: string) {
  const command: ListObjectsV2CommandInput = {
    Bucket: bucket,
    Prefix: key,
  };
  const s3Keys = paginateListObjectsV2({ client }, command);

  const allItems: string[] = [];

  for await (const page of s3Keys) {
    if (page.Contents) {
      // eslint-disable-next-line @typescript-eslint/no-non-null-assertion
      const keys = page.Contents.map((object) => object.Key!).filter(Boolean);

      allItems.push(...keys);
    }
  }

  return allItems;
}
