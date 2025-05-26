import { downloadJSONFile, S3Client, uploadJSONFile } from '@cost-optimiser/aws';
import { z, ZodType } from 'zod';
import { ApplicationIpAddressRecordWithRegion } from '../types';
import { accountIpValidator } from './currentState';

export type AccountSnapshot = {
  firstRun: number;
  lastRun: number;
  inventory: ApplicationIpAddressRecordWithRegion[];
  included: {
    awsAccountId: string;
    regions: string[];
  }[];
};

const validator: ZodType<AccountSnapshot> = z.object({
  firstRun: z.number(),
  lastRun: z.number(),
  inventory: accountIpValidator,
  included: z
    .object({
      awsAccountId: z.string(),
      regions: z.string().array(),
    })
    .array(),
});

export async function getAccountSnapshot(
  s3client: S3Client,
  bucket: string,
  key: string,
): Promise<AccountSnapshot | undefined> {
  return downloadJSONFile(s3client, { bucket, key }, validator);
}

export async function setAccountSnapshot(
  s3Client: S3Client,
  snapshot: Omit<AccountSnapshot, 'lastRun' | 'firstRun'> & Partial<Pick<AccountSnapshot, 'firstRun' | 'lastRun'>>,
  bucket: string,
  key: string,
): Promise<void> {
  const now = Date.now();
  if (!snapshot.firstRun) {
    snapshot.firstRun = now;
  }
  snapshot.lastRun = now;

  const validatedEntries = validator.parse(snapshot);
  await uploadJSONFile(s3Client, { bucket, key }, validatedEntries);
}
