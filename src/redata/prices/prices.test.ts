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

const respondToEachRequest = (respond: (firstDay: string) => Promise<Response> | Response) => {
  const requestedUrls: string[] = [];

  spyOn(globalThis, 'fetch').mockImplementation(
    Object.assign(
      async (input: string | URL | Request) => {
        const url = new URL(input instanceof Request ? input.url : input);

        requestedUrls.push(decodeURIComponent(url.href));

        return respond(url.searchParams.get('start_date')?.slice(0, 10) ?? '');
      },
      { preconnect: () => {} },
    ),
  );

  return requestedUrls;
};

const respondWithFirstHour = (firstDay: string) => {
  const isSummerTime = firstDay.slice(5) >= '04-01' && firstDay.slice(5) <= '10-01';
  const firstHour = `${firstDay}T00:00:00.000${isSummerTime ? '+02:00' : '+01:00'}`;

  return Response.json({ included: [indicatorWith('600', { [firstHour]: 50 })] });
};

const urlOf = (firstDay: string, lastDay: string) =>
  `https://apidatos.ree.es/es/datos/mercados/precios-mercados-tiempo-real?start_date=${firstDay}T00:00&end_date=${lastDay}T23:59&time_trunc=hour`;

const everyHour = (day: string, offset: string, price: number, [first, last] = [0, 23]): Values =>
  Object.fromEntries(
    Array.from({ length: last - first + 1 }, (_, index) => [
      `${day}T${String(first + index).padStart(2, '0')}:00:00.000${offset}`,
      price,
    ]),
  );

const inQuarters = (hourlyPrices: Values): Values =>
  Object.fromEntries(
    Object.entries(hourlyPrices).flatMap(([hour, price]) =>
      ['00', '15', '30', '45'].map((minute) => [
        hour.replace(':00:00.000', `:${minute}:00.000`),
        price,
      ]),
    ),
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

  test.each(['month', 'year'] as const)(
    'asks for each month of a year on its own, by %s',
    async (granularity) => {
      const requestedUrls = respondToEachRequest(respondWithFirstHour);

      await getPrices({ period: { start: '2024-01-01', end: '2024-12-31' }, granularity });

      expect(requestedUrls).toEqual([
        urlOf('2024-01-01', '2024-01-31'),
        urlOf('2024-02-01', '2024-02-29'),
        urlOf('2024-03-01', '2024-03-31'),
        urlOf('2024-04-01', '2024-04-30'),
        urlOf('2024-05-01', '2024-05-31'),
        urlOf('2024-06-01', '2024-06-30'),
        urlOf('2024-07-01', '2024-07-31'),
        urlOf('2024-08-01', '2024-08-31'),
        urlOf('2024-09-01', '2024-09-30'),
        urlOf('2024-10-01', '2024-10-31'),
        urlOf('2024-11-01', '2024-11-30'),
        urlOf('2024-12-01', '2024-12-31'),
      ]);
    },
  );

  test('asks for the 48 months of four years, at most 12 at the same time', async () => {
    let inFlight = 0;
    let mostInFlight = 0;

    const requestedUrls = respondToEachRequest(async (firstDay) => {
      inFlight += 1;
      mostInFlight = Math.max(mostInFlight, inFlight);

      await Bun.sleep(1);

      inFlight -= 1;

      return respondWithFirstHour(firstDay);
    });

    const { points } = await getPrices({
      period: { start: '2022-01-01', end: '2025-12-31' },
      granularity: 'year',
    });

    expect(new Set(requestedUrls).size).toBe(48);
    expect(requestedUrls).toHaveLength(48);
    expect(mostInFlight).toBe(12);
    expect(points).toHaveLength(4);
  });

  test.each([
    ['hour', '2025-01-28', '2025-02-03'],
    ['day', '2025-01-15', '2025-02-14'],
  ] as const)(
    'asks for a period across two months at once, by %s',
    async (granularity, start, end) => {
      const requestedUrls = respondToEachRequest(respondWithFirstHour);

      await getPrices({ period: { start, end }, granularity });

      expect(requestedUrls).toEqual([urlOf(start, end)]);
    },
  );

  test('does not ask for the months that start after tomorrow', async () => {
    const requestedUrls = respondToEachRequest(respondWithFirstHour);

    await getPrices({ period: { start: '2026-11-01', end: '2027-02-28' }, granularity: 'month' });

    expect(requestedUrls).toEqual([
      urlOf('2026-11-01', '2026-11-30'),
      urlOf('2026-12-01', '2026-12-31'),
    ]);
  });

  test('asks for the month that starts tomorrow', async () => {
    setSystemTime(new Date('2026-12-31T17:30:00+01:00'));

    const requestedUrls = respondToEachRequest(respondWithFirstHour);

    await getPrices({ period: { start: '2026-12-01', end: '2027-02-28' }, granularity: 'month' });

    expect(requestedUrls).toEqual([
      urlOf('2026-12-01', '2026-12-31'),
      urlOf('2027-01-01', '2027-01-31'),
    ]);
  });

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

  test('takes an hour as whole with one spot price until 2024, and with four since 2025', async () => {
    respondWith({
      spot: {
        '2024-12-31T23:00:00.000+01:00': 120,
        '2025-01-01T00:00:00.000+01:00': 130,
        '2025-01-01T01:00:00.000+01:00': 140,
        '2025-01-01T01:15:00.000+01:00': 140,
        '2025-01-01T01:30:00.000+01:00': 140,
        '2025-01-01T01:45:00.000+01:00': 140,
      },
    });

    const { points } = await getPrices({
      period: { start: '2024-12-31', end: '2025-01-01' },
      granularity: 'hour',
    });

    expect(points).toEqual([
      { time: '2024-12-31T23:00:00+01:00', spot: 120 },
      { time: '2025-01-01T00:00:00+01:00', spot: 130, partial: true },
      { time: '2025-01-01T01:00:00+01:00', spot: 140 },
    ]);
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
        '2025-10-26T02:30:00.000+02:00': 40,
        '2025-10-26T02:45:00.000+02:00': 42,
        '2025-10-26T02:00:00.000+01:00': 30,
        '2025-10-26T02:15:00.000+01:00': 31,
        '2025-10-26T02:30:00.000+01:00': 30,
        '2025-10-26T02:45:00.000+01:00': 31,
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
      spot: inQuarters({
        '2026-04-12T14:00:00.000+02:00': 0,
        '2026-04-12T15:00:00.000+02:00': -4.5,
        '2026-04-12T16:00:00.000+02:00': 3,
      }),
    });

    const { points, summary } = await getPrices({
      period: onlyDay('2026-04-12'),
      granularity: 'hour',
    });

    expect(points.map(({ spot }) => spot)).toEqual([0, -4.5, 3]);
    expect(summary.spot).toEqual({
      average: -0.5,
      partial: true,
      min: { time: '2026-04-12T15:00:00+02:00', price: -4.5 },
      max: { time: '2026-04-12T16:00:00+02:00', price: 3 },
      hoursWithNegativeSpot: 1,
      hoursWithZeroSpot: 1,
    });
  });

  describe('hours with a spot price of zero or below', () => {
    const windyDay = inQuarters({
      ...everyHour('2026-01-01', '+01:00', 20),
      ...everyHour('2026-01-01', '+01:00', 0, [11, 12]),
      ...everyHour('2026-01-01', '+01:00', -4.5, [13, 15]),
    });

    test.each(['hour', 'day', 'month', 'year'] as const)(
      'counts those of the period in its summary, by %s',
      async (granularity) => {
        respondWith({ spot: windyDay });

        const { summary } = await getPrices({ period: onlyDay('2026-01-01'), granularity });

        expect(summary.spot).toMatchObject({ hoursWithNegativeSpot: 3, hoursWithZeroSpot: 2 });
      },
    );

    test.each([
      ['day', '2025-12-31', '2026-01-01'],
      ['month', '2025-12-01', '2026-01-31'],
      ['year', '2025-01-01', '2026-01-31'],
    ] as const)('counts those of each %s in its point', async (granularity, start, end) => {
      const lastDayOfTheYear = inQuarters(everyHour('2025-12-31', '+01:00', -1, [0, 3]));

      const pricesByRequest: Readonly<Record<string, Values>> = {
        '2025-12-31': { ...lastDayOfTheYear, ...windyDay },
        '2025-12-01': lastDayOfTheYear,
        '2026-01-01': windyDay,
      };

      respondToEachRequest((firstDay) =>
        Response.json({ included: [indicatorWith('600', pricesByRequest[firstDay] ?? {})] }),
      );

      const { points } = await getPrices({ period: { start, end }, granularity });

      expect(points).toMatchObject([
        { hoursWithNegativeSpot: 4, hoursWithZeroSpot: 0 },
        { hoursWithNegativeSpot: 3, hoursWithZeroSpot: 2 },
      ]);
    });

    test('takes as zero the hours that round to it, as they are given by hour', async () => {
      const spot = {
        '2026-01-01T00:00:00.000+01:00': -0.01,
        '2026-01-01T00:15:00.000+01:00': 0,
        '2026-01-01T00:30:00.000+01:00': 0,
        '2026-01-01T00:45:00.000+01:00': 0,
        '2026-01-01T01:00:00.000+01:00': 0.01,
        '2026-01-01T01:15:00.000+01:00': 0,
        '2026-01-01T01:30:00.000+01:00': 0,
        '2026-01-01T01:45:00.000+01:00': 0,
        '2026-01-01T02:00:00.000+01:00': -0.01,
        '2026-01-01T02:15:00.000+01:00': -0.01,
        '2026-01-01T02:30:00.000+01:00': -0.01,
        '2026-01-01T02:45:00.000+01:00': 0,
      };

      respondWith({ spot });

      const { points, summary } = await getPrices({
        period: onlyDay('2026-01-01'),
        granularity: 'hour',
      });

      expect(points.map((point) => point.spot)).toEqual([0, 0, -0.01]);
      expect(summary.spot).toMatchObject({ hoursWithNegativeSpot: 1, hoursWithZeroSpot: 2 });
    });

    test('leaves out the hours that lack a quarter', async () => {
      const {
        '2026-01-01T11:15:00.000+01:00': _zero,
        '2026-01-01T13:15:00.000+01:00': _negative,
        ...spot
      } = windyDay;

      respondWith({ spot });

      const { points, summary } = await getPrices({
        period: onlyDay('2026-01-01'),
        granularity: 'day',
      });

      const counts = { partial: true, hoursWithNegativeSpot: 2, hoursWithZeroSpot: 1 };

      expect(points).toMatchObject([counts]);
      expect(summary.spot).toMatchObject(counts);
    });

    test.each([
      ['there is no spot price', { pvpc: everyHour('2026-01-01', '+01:00', 0) }],
      ['no hour is whole', { spot: { '2026-01-01T00:00:00.000+01:00': -1 } }],
    ])('gives no count when %s', async (_case, prices) => {
      respondWith(prices);

      const { points, summary } = await getPrices({
        period: onlyDay('2026-01-01'),
        granularity: 'day',
      });

      expect(points).toHaveLength(1);
      expect(points[0]).not.toHaveProperty('hoursWithNegativeSpot');
      expect(points[0]).not.toHaveProperty('hoursWithZeroSpot');
      expect(summary).not.toHaveProperty('spot.hoursWithNegativeSpot');
      expect(summary).not.toHaveProperty('spot.hoursWithZeroSpot');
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

      expect(points).toEqual([
        {
          time: '2025-11-12T00:00:00+01:00',
          spot: 50,
          hoursWithNegativeSpot: 0,
          hoursWithZeroSpot: 0,
          partial: true,
        },
      ]);
    });
  });

  test('averages a year over its hours, not over its months', async () => {
    const pricesByMonth: Readonly<Record<string, Values>> = {
      '2025-01-01': everyHour('2025-01-01', '+01:00', 10, [0, 2]),
      '2025-02-01': everyHour('2025-02-01', '+01:00', 50, [0, 0]),
    };

    respondToEachRequest((firstDay) =>
      Response.json({ included: [indicatorWith('600', pricesByMonth[firstDay] ?? {})] }),
    );

    const { points, summary } = await getPrices({
      period: { start: '2025-01-01', end: '2025-02-28' },
      granularity: 'year',
    });

    expect(points.map(({ spot }) => spot)).toEqual([20]);
    expect(summary.spot?.average).toBe(20);
  });

  test.each(['month', 'year'] as const)(
    'averages the quarters of each hour before the hours, by %s',
    async (granularity) => {
      respondWith({
        spot: {
          '2026-01-01T00:00:00.000+01:00': 10,
          '2026-01-01T00:15:00.000+01:00': 10,
          '2026-01-01T00:30:00.000+01:00': 10,
          '2026-01-01T00:45:00.000+01:00': 50,
          '2026-01-01T01:00:00.000+01:00': 60,
        },
      });

      const { points, summary } = await getPrices({
        period: { start: '2026-01-01', end: '2026-01-31' },
        granularity,
      });

      expect(points.map(({ spot }) => spot)).toEqual([40]);
      expect(summary.spot?.average).toBe(40);
    },
  );

  test('gives a day of 23 hours as whole', async () => {
    respondWith({
      spot: inQuarters({
        ...everyHour('2026-03-29', '+01:00', 100, [0, 1]),
        ...everyHour('2026-03-29', '+02:00', 100, [3, 23]),
      }),
    });

    const { points } = await getPrices({ period: onlyDay('2026-03-29'), granularity: 'day' });

    expect(points).toEqual([
      {
        time: '2026-03-29T00:00:00+01:00',
        spot: 100,
        hoursWithNegativeSpot: 0,
        hoursWithZeroSpot: 0,
      },
    ]);
  });

  describe('by quarter of an hour', () => {
    test('gives the spot price of each quarter as it is published, without the PVPC', async () => {
      respondWith({
        pvpc: { '2025-11-12T09:00:00.000+01:00': 180.5 },
        spot: {
          '2025-11-12T09:00:00.000+01:00': 105.1,
          '2025-11-12T09:15:00.000+01:00': 104.24,
          '2025-11-12T09:30:00.000+01:00': 0,
          '2025-11-12T09:45:00.000+01:00': -4.5,
        },
      });

      const { points } = await getPrices({
        period: onlyDay('2025-11-12'),
        granularity: 'quarter_hour',
      });

      expect(points).toStrictEqual([
        { time: '2025-11-12T09:00:00+01:00', spot: 105.1 },
        { time: '2025-11-12T09:15:00+01:00', spot: 104.24 },
        { time: '2025-11-12T09:30:00+01:00', spot: 0 },
        { time: '2025-11-12T09:45:00+01:00', spot: -4.5 },
      ]);
    });

    test('sums up the spot price by its hours, and gives its cheapest and most expensive quarter', async () => {
      respondWith({
        pvpc: everyHour('2026-04-12', '+02:00', 150),
        spot: {
          ...inQuarters(everyHour('2026-04-12', '+02:00', 20)),
          ...inQuarters(everyHour('2026-04-12', '+02:00', -4, [13, 14])),
          ...inQuarters(everyHour('2026-04-12', '+02:00', 0, [15, 15])),
          '2026-04-12T20:00:00.000+02:00': 40,
          '2026-04-12T20:15:00.000+02:00': 60,
          '2026-04-12T20:30:00.000+02:00': 100,
          '2026-04-12T20:45:00.000+02:00': 120,
          '2026-04-12T21:00:00.000+02:00': -6,
        },
      });

      const { summary } = await getPrices({
        period: onlyDay('2026-04-12'),
        granularity: 'quarter_hour',
      });

      expect(summary).toStrictEqual({
        spot: {
          average: 19.4,
          min: { time: '2026-04-12T13:00:00+02:00', price: -4 },
          max: { time: '2026-04-12T20:00:00+02:00', price: 80 },
          minQuarter: { time: '2026-04-12T21:00:00+02:00', price: -6 },
          maxQuarter: { time: '2026-04-12T20:45:00+02:00', price: 120 },
          hoursWithNegativeSpot: 2,
          hoursWithZeroSpot: 1,
        },
      });
    });

    describe('the price now', () => {
      const pricesOfToday = {
        pvpc: everyHour('2026-12-24', '+01:00', 200),
        spot: {
          '2026-12-24T17:15:00.000+01:00': 170,
          '2026-12-24T17:30:00.000+01:00': 180.5,
          '2026-12-24T17:45:00.000+01:00': 190,
        },
      };

      const getPricesOfToday = async () => {
        respondWith(pricesOfToday);

        return getPrices({ period: onlyDay('2026-12-24'), granularity: 'quarter_hour' });
      };

      test.each(['17:30:00', '17:44:59'])(
        'is that of the quarter in progress, at %s',
        async (clock) => {
          setSystemTime(new Date(`2026-12-24T${clock}+01:00`));

          const { current } = await getPricesOfToday();

          expect(current).toStrictEqual({ time: '2026-12-24T17:30:00+01:00', spot: 180.5 });
        },
      );

      test('is absent when the quarter in progress has no price', async () => {
        setSystemTime(new Date('2026-12-24T17:05:00+01:00'));

        const { current } = await getPricesOfToday();

        expect(current).toBeUndefined();
      });

      test('is absent when the period leaves it out', async () => {
        respondWith({ spot: { '2026-12-23T17:30:00.000+01:00': 90 } });

        const { current } = await getPrices({
          period: onlyDay('2026-12-23'),
          granularity: 'quarter_hour',
        });

        expect(current).toBeUndefined();
      });
    });
  });

  describe('by quarter of an hour, when some have no price', () => {
    const whole = inQuarters(everyHour('2026-12-24', '+01:00', 100));

    const getQuarters = async (spot: Values, end = '2026-12-24') => {
      respondWith({ pvpc: everyHour('2026-12-24', '+01:00', 200), spot });

      return getPrices({ period: { start: '2026-12-24', end }, granularity: 'quarter_hour' });
    };

    test('lists each run of them as missing, and marks the average as partial', async () => {
      const {
        '2026-12-24T09:45:00.000+01:00': _first,
        '2026-12-24T10:00:00.000+01:00': _second,
        '2026-12-24T20:15:00.000+01:00': _apart,
        ...spot
      } = whole;

      const { points, summary, missing } = await getQuarters(spot);

      expect(points).toHaveLength(93);
      expect(summary.spot).toMatchObject({ average: 100, partial: true });
      expect(missing).toStrictEqual([
        {
          price: 'spot',
          firstQuarter: '2026-12-24T09:45:00+01:00',
          lastQuarter: '2026-12-24T10:00:00+01:00',
          reason: 'no_data',
        },
        {
          price: 'spot',
          firstQuarter: '2026-12-24T20:15:00+01:00',
          lastQuarter: '2026-12-24T20:15:00+01:00',
          reason: 'no_data',
        },
      ]);
    });

    test('lists those of tomorrow apart when they are not published yet', async () => {
      const { '2026-12-24T23:45:00.000+01:00': _last, ...spot } = whole;

      const { missing } = await getQuarters(spot, '2026-12-25');

      expect(missing).toStrictEqual([
        {
          price: 'spot',
          firstQuarter: '2026-12-24T23:45:00+01:00',
          lastQuarter: '2026-12-24T23:45:00+01:00',
          reason: 'no_data',
        },
        {
          price: 'spot',
          firstQuarter: '2026-12-25T00:00:00+01:00',
          lastQuarter: '2026-12-25T23:45:00+01:00',
          reason: 'not_published_yet',
        },
      ]);
    });

    test('compares only whole hours, and every quarter there is', async () => {
      const { '2026-12-24T09:45:00.000+01:00': _missing, ...rest } = whole;

      const { summary } = await getQuarters({
        ...rest,
        '2026-12-24T09:00:00.000+01:00': 10,
        '2026-12-24T09:30:00.000+01:00': 500,
      });

      expect(summary.spot).toMatchObject({
        min: { time: '2026-12-24T00:00:00+01:00', price: 100 },
        max: { time: '2026-12-24T00:00:00+01:00', price: 100 },
        minQuarter: { time: '2026-12-24T09:00:00+01:00', price: 10 },
        maxQuarter: { time: '2026-12-24T09:30:00+01:00', price: 500 },
      });
    });
  });

  describe('by quarter of an hour, on the days when the clock changes', () => {
    test.each([
      [
        92,
        '2026-03-29',
        {
          ...everyHour('2026-03-29', '+01:00', 50, [0, 1]),
          ...everyHour('2026-03-29', '+02:00', 50, [3, 23]),
        },
      ],
      [
        100,
        '2025-10-26',
        {
          ...everyHour('2025-10-26', '+02:00', 50, [0, 2]),
          ...everyHour('2025-10-26', '+01:00', 50, [2, 23]),
        },
      ],
    ])('gives the %i quarters of %s, with none missing', async (count, day, hours) => {
      const spot = inQuarters(hours);

      respondWith({ spot });

      const { points, missing } = await getPrices({
        period: onlyDay(day),
        granularity: 'quarter_hour',
      });

      expect(points).toHaveLength(count);
      expect(points.map(({ time }) => time)).toEqual(
        Object.keys(spot).map((time) => time.replace('.000', '')),
      );
      expect(missing).toBeEmpty();
    });

    test('tells the price now apart in the hour that happens twice', async () => {
      setSystemTime(new Date('2025-10-26T02:20:00+01:00'));

      respondWith({
        spot: {
          '2025-10-26T02:15:00.000+02:00': 40,
          '2025-10-26T02:15:00.000+01:00': 30,
        },
      });

      const { current } = await getPrices({
        period: onlyDay('2025-10-26'),
        granularity: 'quarter_hour',
      });

      expect(current).toEqual({ time: '2025-10-26T02:15:00+01:00', spot: 30 });
    });
  });

  test('asks for the quarters of two days, until tomorrow, with one request', async () => {
    const requestedUrls = respondToEachRequest(respondWithFirstHour);

    await getPrices({
      period: { start: '2026-12-24', end: '2026-12-25' },
      granularity: 'quarter_hour',
    });

    expect(requestedUrls).toEqual([urlOf('2026-12-24', '2026-12-25')]);
  });

  describe('by day, over a day of 25 hours', () => {
    const dayOf25Hours = {
      ...everyHour('2025-10-26', '+02:00', 100, [0, 2]),
      ...everyHour('2025-10-26', '+01:00', 100, [2, 23]),
      '2025-10-26T02:00:00.000+01:00': 350,
    };

    test('averages its 25 hours', async () => {
      respondWith({ spot: inQuarters(dayOf25Hours) });

      const { points } = await getPrices({ period: onlyDay('2025-10-26'), granularity: 'day' });

      expect(points).toEqual([
        {
          time: '2025-10-26T00:00:00+02:00',
          spot: 110,
          hoursWithNegativeSpot: 0,
          hoursWithZeroSpot: 0,
        },
      ]);
    });

    test('averages the period over its hours, not over its days', async () => {
      respondWith({
        spot: inQuarters({ ...everyHour('2025-10-25', '+02:00', 10), ...dayOf25Hours }),
      });

      const { points, summary } = await getPrices({
        period: { start: '2025-10-25', end: '2025-10-26' },
        granularity: 'day',
      });

      expect(points.map(({ spot }) => spot)).toEqual([10, 110]);
      expect(summary.spot?.average).toBe(61.02);
    });
  });
});
