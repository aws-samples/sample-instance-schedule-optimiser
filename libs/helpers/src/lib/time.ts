import dayjs from 'dayjs';

export function addMissingTimeRecords<K extends keyof T, T extends Record<string, unknown>>(
  startTime: number,
  endTime: number,
  step: number,
  availableRecords: T[],
  timeField: K,
  defaultValues: Omit<T, K>,
) {
  const availableRecordsTimeMap = availableRecords.reduce(
    (accum, currentValue) => {
      const timeValue = currentValue[timeField] + '';
      accum[timeValue] = currentValue;
      return accum;
    },
    {} as Record<string, T>,
  );
  const filledRecords: T[] = [];

  let currentTime = startTime - (startTime % step);
  while (currentTime <= endTime) {
    const existingRecordForTime = availableRecordsTimeMap[`${currentTime}`];
    if (existingRecordForTime) {
      filledRecords.push(existingRecordForTime);
    } else {
      filledRecords.push({ ...defaultValues, [timeField]: currentTime } as T);
    }
    currentTime += step;
  }
  return filledRecords;
}

export type TimePeriod = {
  startTime: number;
  endTime: number;
  difference: number;
};

export type TimeRecord<T extends string> = Record<string, unknown> & {
  [timestampKey in T]: number;
};

export function calculateTimeDifferences<T extends TimeRecord<K>, K extends string>(
  points: T[],
  timeProperty: K,
  condition?: (timePeriodRecord: TimePeriod, startRecord: T, endRecord: T) => boolean,
): TimePeriod[] {
  const timePeriods: TimePeriod[] = [];

  let lastPoint: T | undefined;

  for (let i = 0; i < points.length; i++) {
    const currentRecord = points[i];
    if (lastPoint === undefined) {
      // if this is the first pass, there is no last point so set it to the current record and continue
      lastPoint = currentRecord;
    } else {
      const timePeriodRecord = {
        startTime: lastPoint[timeProperty],
        endTime: currentRecord[timeProperty],
        difference: currentRecord[timeProperty] - lastPoint[timeProperty],
      };
      if (condition === undefined || condition(timePeriodRecord, lastPoint, currentRecord)) {
        timePeriods.push(timePeriodRecord);
      }
      lastPoint = currentRecord;
    }
  }

  return timePeriods;
}

export function convertUnixTimestampInSecondsToSecondsOfDay(timestamp: number): number {
  const currentTimestamp = dayjs(timestamp * 1000);
  const startOfThatDay = currentTimestamp.clone().startOf('day').unix();
  return currentTimestamp.unix() - startOfThatDay;
}

export function doesOverlap(a: { from: number; to: number }, b: { from: number; to: number }): boolean {
  return a.to > b.from && a.from < b.to;
}

export function calculatePeriodOverlap(
  a: { from: number; to: number },
  b: { from: number; to: number },
): { from: number; to: number } | false {
  if (!doesOverlap(a, b)) {
    return false;
  }

  let first: { from: number; to: number };
  let second: { from: number; to: number };

  if (a.from <= b.from) {
    first = a;
    second = b;
  } else {
    first = b;
    second = a;
  }

  return {
    from: second.from,
    to: Math.min(first.to, second.to),
  };
}

export function findGapPatterns<K extends keyof T, T extends Record<string, unknown> & { [key in K]: number }>(
  startTime: number,
  endTime: number,
  availableRecords: T[],
  timeField: K,
  nonUsageThreshold: number,
): { from: number; to: number }[] {
  const nonUsagePeriods: { from: number; to: number }[] = [];
  let current = startTime;

  availableRecords.forEach((record) => {
    const timestamp = record[timeField];
    if (timestamp - current >= nonUsageThreshold) {
      nonUsagePeriods.push({ from: current, to: timestamp });
    }
    current = timestamp;
  });

  if (endTime - current >= nonUsageThreshold) {
    nonUsagePeriods.push({ from: current, to: endTime });
  }

  return nonUsagePeriods;
}

export function secondsOfDayToHM(seconds: number) {
  return new Date(seconds * 1000).toISOString().substring(11, 16);
}
