import dayjs from 'dayjs';
import duration from 'dayjs/plugin/duration';
import { describe, expect, it } from 'vitest';
import * as lib from './time';

dayjs.extend(duration);

describe('time', () => {
  describe('padMissingTime', () => {
    it('should fill in missing times', () => {
      const startTime = 1724647800;
      const step = dayjs.duration(5, 'minutes').asSeconds();
      const endTime = startTime + step * 3;
      const input = [
        {
          applicationId: 'Control',
          fiveMinuteWindow: 1724647800,
          eventCount: 3,
        },
        {
          applicationId: 'Control',
          fiveMinuteWindow: 1724648400,
          eventCount: 1,
        },
      ];
      const timeField: keyof (typeof input)[number] = 'fiveMinuteWindow';
      const filler: Omit<(typeof input)[number], typeof timeField> = {
        applicationId: 'Control',
        eventCount: 0,
      };
      const expected = [
        {
          applicationId: 'Control',
          fiveMinuteWindow: 1724647800,
          eventCount: 3,
        },
        {
          applicationId: 'Control',
          fiveMinuteWindow: 1724648100,
          eventCount: 0,
        },
        {
          applicationId: 'Control',
          fiveMinuteWindow: 1724648400,
          eventCount: 1,
        },
        {
          applicationId: 'Control',
          fiveMinuteWindow: 1724648700,
          eventCount: 0,
        },
      ];

      const output = lib.addMissingTimeRecords(startTime, endTime, step, input, timeField, filler);
      expect(output).toStrictEqual(expected);
    });
  });

  describe('calculateTimeDifferences', () => {
    it('should be empty if there are 0 records', () => {
      const output = lib.calculateTimeDifferences([], 'timestamp');
      expect(output).toStrictEqual([]);
    });
    it('should be empty if there is only 1 record', () => {
      const output = lib.calculateTimeDifferences([{ timestamp: 123 }], 'timestamp');
      expect(output).toStrictEqual([]);
    });
    it('should calculate a single difference if there are 2 records', () => {
      const expected: lib.TimePeriod[] = [
        {
          startTime: 123,
          endTime: 126,
          difference: 3,
        },
      ];
      const output = lib.calculateTimeDifferences([{ timestamp: 123 }, { timestamp: 126 }], 'timestamp');
      expect(output).toStrictEqual(expected);
    });
    it('should calculate two differences if there are 3 records', () => {
      const expected: lib.TimePeriod[] = [
        {
          startTime: 123,
          endTime: 126,
          difference: 3,
        },
        {
          startTime: 126,
          endTime: 226,
          difference: 100,
        },
      ];
      const output = lib.calculateTimeDifferences(
        [{ timestamp: 123 }, { timestamp: 126 }, { timestamp: 226 }],
        'timestamp',
      );
      expect(output).toStrictEqual(expected);
    });
    it('should calculate a one difference if there are 3 records and a condition', () => {
      const expected: lib.TimePeriod[] = [
        {
          startTime: 126,
          endTime: 226,
          difference: 100,
        },
      ];
      const output = lib.calculateTimeDifferences(
        [{ timestamp: 123 }, { timestamp: 126 }, { timestamp: 226 }],
        'timestamp',
        (differenceRecord) => differenceRecord.difference > 10,
      );
      expect(output).toStrictEqual(expected);
    });
  });

  describe('convertUnixTimestampInSecondsToSecondsOfDay', () => {
    it('should return 0 for the start of the day', () => {
      const startOfThisDay = dayjs().startOf('day').unix();
      const output = lib.convertUnixTimestampInSecondsToSecondsOfDay(startOfThisDay);
      expect(output).toBe(0);
    });
    it('should return 60 for an hour past the start of the day', () => {
      const startOfThisDay = dayjs().startOf('day').add(1, 'hours').unix();
      const output = lib.convertUnixTimestampInSecondsToSecondsOfDay(startOfThisDay);
      expect(output).toBe(dayjs.duration(1, 'hour').asSeconds());
    });
  });

  describe('doesOverlap', () => {
    type RecordType = { from: number; to: number };
    const testTable: [string, RecordType, RecordType, boolean][] = [
      ["a and b don't overlap", { from: 1, to: 4 }, { from: 5, to: 6 }, false],
      ["a and b don't overlap with no gap", { from: 1, to: 4 }, { from: 4, to: 6 }, false],
      ['a and b overlap at the end of a', { from: 1, to: 4 }, { from: 3, to: 6 }, true],
      ['b is longer than a', { from: 2, to: 4 }, { from: 1, to: 6 }, true],
      ['b is longer than a and starts at the same time', { from: 1, to: 4 }, { from: 1, to: 6 }, true],
      ['b in in the middle of a', { from: 1, to: 6 }, { from: 2, to: 4 }, true],
      ['b is in a and ends the same time', { from: 1, to: 4 }, { from: 3, to: 4 }, true],
    ];
    it.each(testTable)('%s', (_testCase, a, b, expectedResult) => {
      const actualResult = lib.doesOverlap(a, b);
      expect(expectedResult).toBe(actualResult);
    });
  });

  describe('calculatePeriodOverlap', () => {
    type RecordType = { from: number; to: number };
    const testTable: [string, RecordType, RecordType, RecordType | false][] = [
      ["doesn't overlap", { from: 1, to: 4 }, { from: 5, to: 6 }, false],
      ["doesn't overlap but touches", { from: 1, to: 4 }, { from: 4, to: 6 }, false],
      ['a starts before b and b finishes first', { from: 1, to: 4 }, { from: 2, to: 4 }, { from: 2, to: 4 }],
      ['b starts before a and a finishes first', { from: 1, to: 6 }, { from: 2, to: 4 }, { from: 2, to: 4 }],
      ['b is longer than a and starts at the same time', { from: 1, to: 4 }, { from: 1, to: 6 }, { from: 1, to: 4 }],
      ['a is longer than b and starts at the same time', { from: 1, to: 4 }, { from: 1, to: 6 }, { from: 1, to: 4 }],
      ['b is in the middle of a', { from: 1, to: 6 }, { from: 2, to: 4 }, { from: 2, to: 4 }],
      ['a is in the middle of b', { from: 2, to: 4 }, { from: 1, to: 6 }, { from: 2, to: 4 }],
    ];
    it.each(testTable)('%s', (_testCase, a, b, expectedResult) => {
      const actualResult = lib.calculatePeriodOverlap(a, b);
      expect(expectedResult).toStrictEqual(actualResult);
    });
  });

  describe('findGapPatterns', () => {
    const oneDayInSeconds = dayjs.duration(1, 'day').asSeconds();
    type RecordType = { from: number; to: number };

    function generateBetween(start: number, end: number, interval: number) {
      const timeRecords: { timeOfDay: number }[] = [];
      let current = start;
      while (current <= end) {
        current += interval;
        timeRecords.push({ timeOfDay: current });
      }
      return timeRecords;
    }

    const testTable: [string, number, number, { timeOfDay: number }[], number, RecordType[]][] = [
      ['sanity test', 0, 20, [{ timeOfDay: 1 }, { timeOfDay: 8 }], 10, [{ from: 8, to: 20 }]],
      [
        'whole day',
        0,
        oneDayInSeconds,
        [],
        dayjs.duration(5, 'minutes').asSeconds(),
        [{ from: 0, to: oneDayInSeconds }],
      ],
      [
        'no time free',
        0,
        oneDayInSeconds,
        generateBetween(0, oneDayInSeconds, dayjs.duration(4, 'minutes').asSeconds()),
        dayjs.duration(5, 'minutes').asSeconds(),
        [],
      ],
      [
        'one free period',
        0,
        dayjs.duration(1, 'hour').asSeconds(),
        [
          ...generateBetween(0, dayjs.duration(30, 'minutes').asSeconds(), dayjs.duration(4, 'minutes').asSeconds()),
          { timeOfDay: dayjs.duration(30, 'minutes').asSeconds() },
          { timeOfDay: dayjs.duration(40, 'minutes').asSeconds() },
          ...generateBetween(
            dayjs.duration(40, 'minutes').asSeconds(),
            dayjs.duration(1, 'hour').asSeconds(),
            dayjs.duration(4, 'minutes').asSeconds(),
          ),
        ],
        dayjs.duration(5, 'minutes').asSeconds(),
        [
          {
            from: dayjs.duration(30, 'minutes').asSeconds(),
            to: dayjs.duration(40, 'minutes').asSeconds(),
          },
        ],
      ],
      [
        'two free periods',
        0,
        dayjs.duration(24, 'hours').asSeconds(),
        [
          ...generateBetween(0, dayjs.duration(30, 'minutes').asSeconds(), dayjs.duration(4, 'minutes').asSeconds()),
          { timeOfDay: dayjs.duration(30, 'minutes').asSeconds() },
          { timeOfDay: dayjs.duration(40, 'minutes').asSeconds() },
          ...generateBetween(
            dayjs.duration(40, 'minutes').asSeconds(),
            dayjs.duration(1, 'hour').asSeconds(),
            dayjs.duration(4, 'minutes').asSeconds(),
          ),
          { timeOfDay: dayjs.duration(1, 'hour').asSeconds() },
          { timeOfDay: dayjs.duration(6, 'hours').asSeconds() },
          ...generateBetween(
            dayjs.duration(6, 'hours').asSeconds(),
            dayjs.duration(24, 'hours').asSeconds(),
            dayjs.duration(4, 'minutes').asSeconds(),
          ),
        ],
        dayjs.duration(5, 'minutes').asSeconds(),
        [
          {
            from: dayjs.duration(30, 'minutes').asSeconds(),
            to: dayjs.duration(40, 'minutes').asSeconds(),
          },
          {
            from: dayjs.duration(1, 'hour').asSeconds(),
            to: dayjs.duration(6, 'hours').asSeconds(),
          },
        ],
      ],
    ];

    it.each(testTable)('%s', (_testCase, startTime, endTime, records, nonUsageThreshold, expectedResult) => {
      const actualResult = lib.findGapPatterns(startTime, endTime, records, 'timeOfDay', nonUsageThreshold);
      expect(expectedResult).toStrictEqual(actualResult);
    });
  });

  describe('secondsOfDayToHM', () => {
    const testTable: [number, string][] = [
      [0, '00:00'],
      [55, '00:00'],
      [65, '00:01'],
      [120, '00:02'],
      [dayjs.duration(1, 'hour').asSeconds() - 1, '00:59'],
      [dayjs.duration(1, 'hour').asSeconds(), '01:00'],
      [dayjs.duration(8, 'hours').asSeconds(), '08:00'],
      [dayjs.duration(8, 'hours').asSeconds() + dayjs.duration(20, 'minutes').asSeconds(), '08:20'],
    ];

    it.each(testTable)('%d should be %s', (seconds, hm) => {
      const actualResult = lib.secondsOfDayToHM(seconds);
      expect(hm).toBe(actualResult);
    });
  });
});
