import {
  FirehoseRecordTransformationStatus,
  FirehoseTransformationHandler,
} from "aws-lambda";

export const handler: FirehoseTransformationHandler = (event) => {
  const records = event.records.map((record) => {
    // decode base64
    const payload = Buffer.from(record.data, "base64").toString();

    // parse to json and get only property
    const actualMessage = JSON.parse(payload).message + "\n";

    // encode back to base 64
    const data = Buffer.from(actualMessage).toString("base64");

    // return transformation result
    return {
      recordId: record.recordId,
      result: "Ok" as FirehoseRecordTransformationStatus,
      data,
    };
  });

  return Promise.resolve({ records });
};
