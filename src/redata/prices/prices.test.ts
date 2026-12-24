import {
  afterEach,
  beforeEach,
  describe,
  expect,
  mock,
  setSystemTime,
  spyOn,
  test,
} from 'bun:test';

import { getPrices } from '../index.ts';

type Values = Readonly<Record<string, number>>;

const indicatorWith = (id: string, values: Values) => ({
  id,
  attributes: {
    values: Object.entries(values).map(([datetime, value]) => ({ value, datetime })),
  },
});

const respondWith = ({ pvpc, spot }: Readonly<{ pvpc?: Values; spot?: Values }>) => {
  const fetch = spyOn(globalThis, 'fetch').mockResolvedValueOnce(
    Response.json({
      included: [
        ...(pvpc ? [indicatorWith('1001', pvpc)] : []),
        ...(spot ? [indicatorWith('600', spot)] : []),
      ],
    }),
  );

  return () => {
    const [input] = fetch.mock.lastCall ?? [];

    return input instanceof URL ? input : new URL('about:blank');
  };
};

const everyHour = (day: string, offset: string, price: number, [first, last] = [0, 23]): Values =>
  Object.fromEntries(
    Array.from({ length: last - first + 1 }, (_, index) => [
      `${day}T${String(first + index).padStart(2, '0')}:00:00.000${offset}`,
      price,
    ]),
  );

const onlyDay = (day: string) => ({ start: day, end: day });

describe('getPrices', () => {
  beforeEach(() => {
    setSystemTime(new Date('2026-12-24T17:30:00+01:00'));
  });

  afterEach(() => {
    mock.restore();
    setSystemTime();
  });

  test.each(['hour', 'day'] as const)(
    'asks for the hours of the only scope, by %s',
    async (granularity) => {
      const requestedUrl = respondWith({ spot: { '2024-01-01T00:00:00.000+01:00': 63.33 } });

      await getPrices({ period: { start: '2024-01-01', end: '2024-01-02' }, granularity });

      const { origin, pathname, searchParams } = requestedUrl();

      expect(origin + pathname).toBe(
        'https://apidatos.ree.es/es/datos/mercados/precios-mercados-tiempo-real',
      );
      expect(Object.fromEntries(searchParams)).toEqual({
        start_date: '2024-01-01T00:00',
        end_date: '2024-01-02T23:59',
        time_trunc: 'hour',
      });
    },
  );

  test('gives the spot price of an hour as the average of its four quarters', async () => {
    respondWith({
      pvpc: { '2025-11-12T09:00:00.000+01:00': 180.5 },
      spot: {
        '2025-11-12T09:00:00.000+01:00': 105.1,
        '2025-11-12T09:15:00.000+01:00': 104.24,
        '2025-11-12T09:30:00.000+01:00': 98.7,
        '2025-11-12T09:45:00.000+01:00': 90,
      },
    });

    const { points } = await getPrices({ period: onlyDay('2025-11-12'), granularity: 'hour' });

    expect(points).toEqual([{ time: '2025-11-12T09:00:00+01:00', pvpc: 180.5, spot: 99.51 }]);
  });

  test('gives the spot price as it is when the hour has only one', async () => {
    respondWith({ spot: { '2024-11-12T09:00:00.000+01:00': 105.13 } });

    const { points } = await getPrices({ period: onlyDay('2024-11-12'), granularity: 'hour' });

    expect(points).toEqual([{ time: '2024-11-12T09:00:00+01:00', spot: 105.13 }]);
  });

  test('keeps the two 02:00 of October apart', async () => {
    respondWith({
      pvpc: {
        '2025-10-26T02:00:00.000+02:00': 91.1,
        '2025-10-26T02:00:00.000+01:00': 85.2,
      },
      spot: {
        '2025-10-26T02:00:00.000+02:00': 40,
        '2025-10-26T02:15:00.000+02:00': 42,
        '2025-10-26T02:00:00.000+01:00': 30,
        '2025-10-26T02:15:00.000+01:00': 31,
      },
    });

    const { points } = await getPrices({ period: onlyDay('2025-10-26'), granularity: 'hour' });

    expect(points).toEqual([
      { time: '2025-10-26T02:00:00+02:00', pvpc: 91.1, spot: 41 },
      { time: '2025-10-26T02:00:00+01:00', pvpc: 85.2, spot: 30.5 },
    ]);
  });

  test('accepts prices of zero and below', async () => {
    respondWith({
      spot: {
        '2026-04-12T14:00:00.000+02:00': 0,
        '2026-04-12T15:00:00.000+02:00': -4.5,
        '2026-04-12T16:00:00.000+02:00': 3,
      },
    });

    const { points, summary } = await getPrices({
      period: onlyDay('2026-04-12'),
      granularity: 'hour',
    });

    expect(points.map(({ spot }) => spot)).toEqual([0, -4.5, 3]);
    expect(summary.spot).toEqual({
      average: -0.5,
      min: { time: '2026-04-12T15:00:00+02:00', price: -4.5 },
      max: { time: '2026-04-12T16:00:00+02:00', price: 3 },
    });
  });

  describe('when the hours have fractions of a cent', () => {
    const threeHours = {
      '2025-11-12T00:00:00.000+01:00': 50,
      '2025-11-12T00:15:00.000+01:00': 50.01,
      '2025-11-12T00:30:00.000+01:00': 50.01,
      '2025-11-12T00:45:00.000+01:00': 50.01,
      '2025-11-12T01:00:00.000+01:00': 50,
      '2025-11-12T01:15:00.000+01:00': 50.01,
      '2025-11-12T01:30:00.000+01:00': 50.01,
      '2025-11-12T01:45:00.000+01:00': 50.01,
      '2025-11-12T02:00:00.000+01:00': 50,
      '2025-11-12T02:15:00.000+01:00': 50,
      '2025-11-12T02:30:00.000+01:00': 50,
      '2025-11-12T02:45:00.000+01:00': 49.99,
    };

    test('averages the period before rounding them', async () => {
      respondWith({ spot: threeHours });

      const { summary } = await getPrices({ period: onlyDay('2025-11-12'), granularity: 'hour' });

      expect(summary.spot?.average).toBe(50);
    });

    test('averages a day before rounding them', async () => {
      respondWith({ spot: threeHours });

      const { points } = await getPrices({ period: onlyDay('2025-11-12'), granularity: 'day' });

      expect(points).toEqual([{ time: '2025-11-12T00:00:00+01:00', spot: 50 }]);
    });
  });

  describe('by day, over a day of 25 hours', () => {
    const dayOf25Hours = {
      ...everyHour('2025-10-26', '+02:00', 100, [0, 2]),
      ...everyHour('2025-10-26', '+01:00', 100, [2, 23]),
      '2025-10-26T02:00:00.000+01:00': 350,
    };

    test('averages its 25 hours', async () => {
      respondWith({ spot: dayOf25Hours });

      const { points } = await getPrices({ period: onlyDay('2025-10-26'), granularity: 'day' });

      expect(points).toEqual([{ time: '2025-10-26T00:00:00+02:00', spot: 110 }]);
    });

    test('averages the period over its hours, not over its days', async () => {
      respondWith({ spot: { ...everyHour('2025-10-25', '+02:00', 10), ...dayOf25Hours } });

      const { points, summary } = await getPrices({
        period: { start: '2025-10-25', end: '2025-10-26' },
        granularity: 'day',
      });

      expect(points.map(({ spot }) => spot)).toEqual([10, 110]);
      expect(summary.spot?.average).toBe(61.02);
    });
  });
});
