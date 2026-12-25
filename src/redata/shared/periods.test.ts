import { describe, expect, test } from 'bun:test';

import { countPoints, findMissing, lastDayOf } from './periods.ts';

describe('lastDayOf', () => {
  test.each([
    ['2024-02-29', 'day', '2024-02-29'],
    ['2024-02-01', 'month', '2024-02-29'],
    ['2023-02-01', 'month', '2023-02-28'],
    ['2024-01-31', 'month', '2024-01-31'],
    ['2024-12-15', 'month', '2024-12-31'],
    ['2024-02-29', 'year', '2024-12-31'],
    ['2024-01-01', 'quarter', '2024-03-31'],
    ['2024-05-31', 'quarter', '2024-06-30'],
    ['2024-09-30', 'quarter', '2024-09-30'],
    ['2024-12-31', 'quarter', '2024-12-31'],
  ] as const)('of %s by %s is %s', (day, granularity, lastDay) => {
    expect(lastDayOf(day, granularity)).toBe(lastDay);
  });
});

describe('countPoints', () => {
  const periodWithDayOf23Hours = { start: '2024-03-30', end: '2024-04-01' };

  test.each([
    ['day', { start: '2024-02-28', end: '2024-03-01' }, 3],
    ['day', { start: '2023-02-28', end: '2023-03-01' }, 2],
    ['day', periodWithDayOf23Hours, 3],
    ['month', { start: '2023-11-01', end: '2024-02-29' }, 4],
    ['month', { start: '2026-12-01', end: '2026-12-23' }, 1],
    ['year', { start: '2022-01-01', end: '2024-12-31' }, 3],
  ] as const)('by %s in %j is %d', (granularity, period, points) => {
    expect(countPoints(period, granularity)).toBe(points);
  });
});

const pointsOn = (...days: readonly string[]) => days.map((day) => ({ day }));

describe('findMissing', () => {
  test('finds nothing when every point is there', () => {
    const period = { start: '2024-01-01', end: '2024-03-31' };
    const points = pointsOn('2024-01-01', '2024-02-01', '2024-03-01');

    expect(findMissing(period, 'month', points)).toEqual([]);
  });

  test('finds the whole period when there are no points', () => {
    const period = { start: '2024-01-01', end: '2024-03-31' };

    expect(findMissing(period, 'month', [])).toEqual([period]);
  });

  test('finds the gaps at the start, in the middle and at the end', () => {
    const period = { start: '2024-01-01', end: '2024-08-31' };
    const points = pointsOn('2024-02-01', '2024-05-01', '2024-06-01');

    expect(findMissing(period, 'month', points)).toEqual([
      { start: '2024-01-01', end: '2024-01-31' },
      { start: '2024-03-01', end: '2024-04-30' },
      { start: '2024-07-01', end: '2024-08-31' },
    ]);
  });

  test('finds a gap across the end of a leap February', () => {
    const period = { start: '2024-02-28', end: '2024-03-02' };
    const points = pointsOn('2024-02-28', '2024-03-02');

    expect(findMissing(period, 'day', points)).toEqual([
      { start: '2024-02-29', end: '2024-03-01' },
    ]);
  });

  test('finds a gap across the end of a year', () => {
    const period = { start: '2023-11-01', end: '2024-02-29' };
    const points = pointsOn('2023-11-01', '2024-02-01');

    expect(findMissing(period, 'month', points)).toEqual([
      { start: '2023-12-01', end: '2024-01-31' },
    ]);
  });

  test('finds nothing after a point that the period cuts', () => {
    const period = { start: '2026-12-01', end: '2026-12-23' };

    expect(findMissing(period, 'month', pointsOn('2026-12-01'))).toEqual([]);
  });
});
