import { afterEach, describe, expect, setSystemTime, test } from 'bun:test';

import { addMadridOffset, correctOffset, findRuns, getCurrentHour, listHours } from './hours.ts';

describe('addMadridOffset', () => {
  test.each([
    ['in winter', '2026-11-01T00:00', '2026-11-01T00:00:00+01:00'],
    ['in summer', '2026-09-01T00:00', '2026-09-01T00:00:00+02:00'],
    ['just before the clock goes forward', '2026-03-29T01:30', '2026-03-29T01:30:00+01:00'],
    ['just after the clock goes forward', '2026-03-29T03:00', '2026-03-29T03:00:00+02:00'],
    ['just before the clock goes back', '2025-10-26T01:30', '2025-10-26T01:30:00+02:00'],
    ['in the hour that happens twice', '2025-10-26T02:00', '2025-10-26T02:00:00+01:00'],
  ])('adds the offset %s', (_case, localTime, time) => {
    expect(addMadridOffset(localTime)).toBe(time);
  });
});

describe('correctOffset', () => {
  test.each([
    ['the summer one in winter', '2026-12-16T00:00:00+02:00', '2026-12-16T00:00:00+01:00'],
    ['the winter one in summer', '2026-07-15T11:00:00+01:00', '2026-07-15T11:00:00+02:00'],
    [
      'the winter one just before the clock goes back',
      '2026-10-25T01:00:00+01:00',
      '2026-10-25T01:00:00+02:00',
    ],
    [
      'the summer one just after the clock goes back',
      '2026-10-25T03:00:00+02:00',
      '2026-10-25T03:00:00+01:00',
    ],
    [
      'the summer one just before the clock goes forward',
      '2026-03-29T01:00:00+02:00',
      '2026-03-29T01:00:00+01:00',
    ],
    [
      'the winter one just after the clock goes forward',
      '2026-03-29T03:00:00+01:00',
      '2026-03-29T03:00:00+02:00',
    ],
  ])('replaces %s', (_case, time, corrected) => {
    expect(correctOffset(time)).toBe(corrected);
  });

  test.each([
    ['in winter', '2026-12-16T00:00:00+01:00'],
    ['in summer', '2026-07-15T11:00:00+02:00'],
    ['of the first 02:00 of October', '2026-10-25T02:00:00+02:00'],
    ['of the second 02:00 of October', '2026-10-25T02:00:00+01:00'],
  ])('keeps the offset that Madrid has %s', (_case, time) => {
    expect(correctOffset(time)).toBe(time);
  });
});

describe('listHours', () => {
  test.each([
    ['24 hours in winter', '2026-12-24', '+01:00', '+01:00', 24],
    ['24 hours in summer', '2026-07-15', '+02:00', '+02:00', 24],
    ['23 hours when the clock goes forward', '2026-03-29', '+01:00', '+02:00', 23],
    ['25 hours when the clock goes back', '2025-10-26', '+02:00', '+01:00', 25],
  ] as const)('gives %s', (_case, day, firstOffset, lastOffset, count) => {
    const hours = listHours({ start: day, end: day });

    expect(hours).toHaveLength(count);
    expect(hours.at(0)).toBe(`${day}T00:00:00${firstOffset}`);
    expect(hours.at(-1)).toBe(`${day}T23:00:00${lastOffset}`);
  });

  test('skips 02:00 when the clock goes forward', () => {
    const hours = listHours({ start: '2026-03-29', end: '2026-03-29' });

    expect(hours.slice(0, 4)).toEqual([
      '2026-03-29T00:00:00+01:00',
      '2026-03-29T01:00:00+01:00',
      '2026-03-29T03:00:00+02:00',
      '2026-03-29T04:00:00+02:00',
    ]);
  });

  test('gives 02:00 twice, with different offsets, when the clock goes back', () => {
    const hours = listHours({ start: '2025-10-26', end: '2025-10-26' });

    expect(hours.slice(0, 5)).toEqual([
      '2025-10-26T00:00:00+02:00',
      '2025-10-26T01:00:00+02:00',
      '2025-10-26T02:00:00+02:00',
      '2025-10-26T02:00:00+01:00',
      '2025-10-26T03:00:00+01:00',
    ]);
  });

  test('goes from the first day to the last, both included', () => {
    const hours = listHours({ start: '2025-12-31', end: '2026-01-01' });

    expect(hours).toHaveLength(48);
    expect(hours.slice(23, 25)).toEqual(['2025-12-31T23:00:00+01:00', '2026-01-01T00:00:00+01:00']);
  });
});

describe('findRuns', () => {
  const hours = listHours({ start: '2025-10-26', end: '2025-10-26' }).slice(0, 5);

  test.each([
    ['nothing when no hour meets the condition', [], []],
    [
      'a single hour as a run of its own',
      ['2025-10-26T01:00:00+02:00'],
      [{ firstHour: '2025-10-26T01:00:00+02:00', lastHour: '2025-10-26T01:00:00+02:00' }],
    ],
    [
      'the hours in a row as one run, across the clock change',
      ['2025-10-26T01:00:00+02:00', '2025-10-26T02:00:00+02:00', '2025-10-26T02:00:00+01:00'],
      [{ firstHour: '2025-10-26T01:00:00+02:00', lastHour: '2025-10-26T02:00:00+01:00' }],
    ],
    [
      'the runs at the start and at the end apart',
      ['2025-10-26T00:00:00+02:00', '2025-10-26T01:00:00+02:00', '2025-10-26T03:00:00+01:00'],
      [
        { firstHour: '2025-10-26T00:00:00+02:00', lastHour: '2025-10-26T01:00:00+02:00' },
        { firstHour: '2025-10-26T03:00:00+01:00', lastHour: '2025-10-26T03:00:00+01:00' },
      ],
    ],
  ])('gives %s', (_case, found, runs) => {
    expect(findRuns(hours, (hour) => found.includes(hour))).toEqual(runs);
  });
});

describe('getCurrentHour', () => {
  afterEach(() => {
    setSystemTime();
  });

  test.each([
    ['in winter', '2026-12-24T16:30:00Z', '2026-12-24T17:00:00+01:00'],
    ['in summer', '2026-07-15T15:59:59Z', '2026-07-15T17:00:00+02:00'],
    [
      'at midnight, still the day before in UTC',
      '2026-12-23T23:10:00Z',
      '2026-12-24T00:00:00+01:00',
    ],
    ['in the first 02:00 of October', '2025-10-26T00:30:00Z', '2025-10-26T02:00:00+02:00'],
    ['in the second 02:00 of October', '2025-10-26T01:30:00Z', '2025-10-26T02:00:00+01:00'],
  ])('gives the hour of Madrid %s', (_case, now, hour) => {
    setSystemTime(new Date(now));

    expect(getCurrentHour()).toBe(hour);
  });
});
