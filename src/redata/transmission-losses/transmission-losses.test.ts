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

import { getTransmissionLosses } from '../index.ts';
import type { GridRegion } from '../index.ts';

/**
 * Figures by the first day of their point.
 */
type Figures = Readonly<Record<string, number>>;

/**
 * What REData publishes of a region.
 */
type Published = Readonly<{
  /**
   * Losses, in MWh.
   */
  losses?: Figures;

  /**
   * Demand, in MWh.
   */
  demand?: Figures;
}>;

/**
 * What REData publishes, by region and `time_trunc`, such as `spain by month`.
 */
type PublishedByRegion = Partial<Record<`${GridRegion} by ${string}`, Published>>;

const madridOffset = new Intl.DateTimeFormat('en-US', {
  timeZone: 'Europe/Madrid',
  timeZoneName: 'longOffset',
});

const toDatetime = (day: string) =>
  `${day}T00:00:00.000${madridOffset.format(new Date(day)).slice(-6)}`;

const indicatorWith = (
  id: string,
  figures: Figures = {},
  { start, end }: Readonly<{ start: string; end: string }>,
) => {
  const values = Object.entries(figures)
    .filter(([day]) => day >= start && day <= end)
    .map(([day, value]) => ({ value, datetime: toDatetime(day) }));

  return values.length > 0 ? [{ id, attributes: { values } }] : [];
};

const dayInMilliseconds = 86_400_000;

const addDays = (day: string, days: number) =>
  new Date(Date.parse(day) + days * dayInMilliseconds).toISOString().slice(0, 10);

const everyDay = (start: string, end: string, value: number): Figures =>
  Object.fromEntries(
    Array.from(
      { length: (Date.parse(end) - Date.parse(start)) / dayInMilliseconds + 1 },
      (_, index) => [addDays(start, index), value],
    ),
  );

const everyMonth = (start: string, end: string, value: number): Figures =>
  Object.fromEntries(
    Object.entries(everyDay(start, end, value)).filter(([day]) => day.endsWith('-01')),
  );

const regionsByGeoIds: Readonly<Record<string, GridRegion>> = {
  '8741': 'mainland',
  '8742': 'canary_islands',
  '8743': 'balearic_islands',
};

/**
 * What REData is asked for.
 */
type Requested = Readonly<{
  /**
   * Region and `time_trunc`, such as `spain by month`.
   */
  data: `${GridRegion} by ${string}`;

  /**
   * First day, as YYYY-MM-DD.
   */
  start: string;

  /**
   * Last day, included, in the same format.
   */
  end: string;

  /**
   * The whole URL.
   */
  url: string;
}>;

const readRequest = (input: string | URL | Request): Requested => {
  const { href, searchParams } = new URL(input instanceof Request ? input.url : input);
  const region = regionsByGeoIds[searchParams.get('geo_ids') ?? ''] ?? 'spain';

  return {
    data: `${region} by ${searchParams.get('time_trunc')}`,
    start: (searchParams.get('start_date') ?? '').replace('T00:00', ''),
    end: (searchParams.get('end_date') ?? '').replace('T23:59', ''),
    url: decodeURIComponent(href),
  };
};

const twoYearsAfter = (day: string) => `${Number(day.slice(0, 4)) + 2}${day.slice(4)}`;

const isTooLong = ({ data, start, end }: Requested) =>
  data.endsWith('month') ? end >= twoYearsAfter(start) : end > addDays(start, 365);

const errorWith = (status: number, description: string) =>
  Response.json({ errors: [{ description }] }, { status });

const respondWith = (
  published: PublishedByRegion,
  beforeAnswer: (sent: number) => Promise<void> = async () => {},
) => {
  const requests: Requested[] = [];

  spyOn(globalThis, 'fetch').mockImplementation(
    Object.assign(
      async (input: string | URL | Request) => {
        const request = readRequest(input);

        requests.push(request);

        await beforeAnswer(requests.length);

        if (isTooLong(request)) {
          return errorWith(400, 'Petición fuera de rango.');
        }

        const { losses, demand } = published[request.data] ?? {};

        const included = [
          ...indicatorWith('1579', losses, request),
          ...indicatorWith('10297', demand, request),
        ];

        return included.length > 0
          ? Response.json({ included })
          : errorWith(502, 'No hay datos para los filtros seleccionados.');
      },
      { preconnect: () => {} },
    ),
  );

  return requests;
};

const joinRanges = (requests: readonly Requested[]) => {
  const joined: Record<string, Array<Readonly<{ start: string; end: string }>>> = {};

  for (const { data, start, end } of requests.toSorted((a, b) => a.start.localeCompare(b.start))) {
    const ranges = (joined[data] ??= []);
    const last = ranges.at(-1);

    if (last && addDays(last.end, 1) === start) {
      ranges.splice(-1, 1, { start: last.start, end });
    } else {
      ranges.push({ start, end });
    }
  }

  return joined;
};

describe('getTransmissionLosses', () => {
  beforeEach(() => {
    setSystemTime(new Date('2026-12-28T12:00:00+01:00'));
  });

  afterEach(() => {
    mock.restore();
    setSystemTime();
  });

  test('gives the losses of a region by month, and their percentage of the demand', async () => {
    respondWith({
      'mainland by month': {
        losses: { '2025-03-01': 400.5, '2025-04-01': 300 },
        demand: { '2025-03-01': 20_000, '2025-04-01': 16_000 },
      },
    });

    const { unit, total, points, missing } = await getTransmissionLosses({
      region: 'mainland',
      period: { start: '2025-03-01', end: '2025-04-30' },
      granularity: 'month',
    });

    expect(unit).toBe('MWh');
    expect(total).toEqual({ losses: 700.5, percentage: 1.95 });
    expect(points).toEqual([
      { time: '2025-03-01T00:00:00+01:00', losses: 400.5, percentage: 2 },
      { time: '2025-04-01T00:00:00+02:00', losses: 300, percentage: 1.88 },
    ]);
    expect(missing).toEqual([]);
  });

  test('has the months with no losses in missing, and leaves their demand out of the percentage', async () => {
    respondWith({
      'balearic_islands by month': {
        losses: { '2014-11-01': 6, '2014-12-01': 9 },
        demand: { '2014-10-01': 400, '2014-11-01': 300, '2014-12-01': 450, '2015-01-01': 500 },
      },
    });

    const { total, points, missing } = await getTransmissionLosses({
      region: 'balearic_islands',
      period: { start: '2014-01-01', end: '2015-12-31' },
      granularity: 'year',
    });

    expect(total).toEqual({ losses: 15, percentage: 2, partial: true });
    expect(points).toEqual([
      { time: '2014-01-01T00:00:00+01:00', losses: 15, percentage: 2, partial: true },
    ]);
    expect(missing).toEqual([
      { region: 'balearic_islands', start: '2014-01-01', end: '2014-10-31' },
      { region: 'balearic_islands', start: '2015-01-01', end: '2015-12-31' },
    ]);
  });

  test('leaves the demand of an island system with no losses out of the percentage of Spain', async () => {
    respondWith({
      'spain by month': { losses: { '2013-03-01': 420 }, demand: { '2013-03-01': 21_500 } },
      'canary_islands by month': { losses: { '2013-03-01': 20 }, demand: { '2013-03-01': 700 } },
      'balearic_islands by month': { demand: { '2013-03-01': 500 } },
    });

    const { total, points, missing } = await getTransmissionLosses({
      region: 'spain',
      period: { start: '2013-03-01', end: '2013-03-31' },
      granularity: 'month',
    });

    expect(total).toEqual({ losses: 420, percentage: 2, partial: true });
    expect(points).toEqual([
      { time: '2013-03-01T00:00:00+01:00', losses: 420, percentage: 2, partial: true },
    ]);
    expect(missing).toEqual([
      { region: 'balearic_islands', start: '2013-03-01', end: '2013-03-31' },
    ]);
  });

  test('compares only the islands when the losses of Spain do not have those of the mainland', async () => {
    respondWith({
      'spain by month': { losses: { '2025-03-01': 30.3 }, demand: { '2025-03-01': 21_500 } },
      'canary_islands by month': { losses: { '2025-03-01': 20.1 }, demand: { '2025-03-01': 700 } },
      'balearic_islands by month': {
        losses: { '2025-03-01': 10.2 },
        demand: { '2025-03-01': 500 },
      },
    });

    const { total, missing } = await getTransmissionLosses({
      region: 'spain',
      period: { start: '2025-03-01', end: '2025-03-31' },
      granularity: 'month',
    });

    expect(total).toEqual({ losses: 30.3, percentage: 2.53, partial: true });
    expect(missing).toEqual([{ region: 'mainland', start: '2025-03-01', end: '2025-03-31' }]);
  });

  test('compares only the days with losses in a month that has more days of demand', async () => {
    respondWith({
      'mainland by day': {
        losses: everyDay('2026-12-01', '2026-12-13', 100),
        demand: everyDay('2026-12-01', '2026-12-28', 5000),
      },
    });

    const { total, points, missing } = await getTransmissionLosses({
      region: 'mainland',
      period: { start: '2026-12-01', end: '2026-12-31' },
      granularity: 'month',
    });

    expect(total).toEqual({ losses: 1300, percentage: 2, partial: true });
    expect(points).toEqual([
      { time: '2026-12-01T00:00:00+01:00', losses: 1300, percentage: 2, partial: true },
    ]);
    expect(missing).toEqual([{ region: 'mainland', start: '2026-12-14', end: '2026-12-31' }]);
  });

  test('leaves the Canary Islands out of the percentage of Spain in the months they lack', async () => {
    respondWith({
      'spain by day': {
        losses: {
          ...everyDay('2026-10-01', '2026-10-31', 100),
          ...everyDay('2026-11-01', '2026-11-30', 90),
        },
        demand: everyDay('2026-10-01', '2026-11-30', 5000),
      },
      'canary_islands by day': {
        losses: everyDay('2026-10-01', '2026-10-31', 10),
        demand: everyDay('2026-10-01', '2026-11-30', 500),
      },
      'balearic_islands by day': {
        losses: everyDay('2026-10-01', '2026-11-30', 5),
        demand: everyDay('2026-10-01', '2026-11-30', 300),
      },
    });

    const { total, points, missing } = await getTransmissionLosses({
      region: 'spain',
      period: { start: '2026-10-01', end: '2026-11-30' },
      granularity: 'month',
    });

    expect(total).toEqual({ losses: 5800, percentage: 2, partial: true });
    expect(points).toEqual([
      { time: '2026-10-01T00:00:00+02:00', losses: 3100, percentage: 2 },
      { time: '2026-11-01T00:00:00+01:00', losses: 2700, percentage: 2, partial: true },
    ]);
    expect(missing).toEqual([{ region: 'canary_islands', start: '2026-11-01', end: '2026-11-30' }]);
  });

  test('gives the current year up to its last days with losses, with a system four months late', async () => {
    respondWith({
      'spain by month': {
        losses: everyMonth('2026-01-01', '2026-06-30', 3000),
        demand: everyMonth('2026-01-01', '2026-06-30', 150_000),
      },
      'canary_islands by month': {
        losses: everyMonth('2026-01-01', '2026-06-30', 300),
        demand: everyMonth('2026-01-01', '2026-06-30', 15_000),
      },
      'balearic_islands by month': {
        losses: everyMonth('2026-01-01', '2026-06-30', 200),
        demand: everyMonth('2026-01-01', '2026-06-30', 10_000),
      },
      'spain by day': {
        losses: {
          ...everyDay('2026-07-01', '2026-08-31', 100),
          ...everyDay('2026-09-01', '2026-12-13', 90),
        },
        demand: everyDay('2026-07-01', '2026-12-28', 5000),
      },
      'canary_islands by day': {
        losses: everyDay('2026-07-01', '2026-08-31', 10),
        demand: everyDay('2026-07-01', '2026-12-28', 500),
      },
      'balearic_islands by day': {
        losses: everyDay('2026-07-01', '2026-12-13', 5),
        demand: everyDay('2026-07-01', '2026-12-28', 300),
      },
    });

    const { total, points, missing } = await getTransmissionLosses({
      region: 'spain',
      period: { start: '2026-01-01', end: '2026-12-31' },
      granularity: 'year',
    });

    expect(total).toEqual({ losses: 33_560, percentage: 2, partial: true });
    expect(points).toEqual([
      { time: '2026-01-01T00:00:00+01:00', losses: 33_560, percentage: 2, partial: true },
    ]);
    expect(missing).toEqual([
      { region: 'mainland', start: '2026-12-14', end: '2026-12-31' },
      { region: 'canary_islands', start: '2026-09-01', end: '2026-12-31' },
      { region: 'balearic_islands', start: '2026-12-14', end: '2026-12-31' },
    ]);
  });

  test('passes on negative figures and zeros as they come', async () => {
    respondWith({
      'balearic_islands by day': {
        losses: { '2025-03-01': -5, '2025-03-02': 0 },
        demand: { '2025-03-01': 100, '2025-03-02': 100 },
      },
    });

    const { total, points, missing } = await getTransmissionLosses({
      region: 'balearic_islands',
      period: { start: '2025-03-01', end: '2025-03-02' },
      granularity: 'day',
    });

    expect(total).toEqual({ losses: -5, percentage: -2.5 });
    expect(points).toEqual([
      { time: '2025-03-01T00:00:00+01:00', losses: -5, percentage: -5 },
      { time: '2025-03-02T00:00:00+01:00', losses: 0, percentage: 0 },
    ]);
    expect(missing).toEqual([]);
  });

  test('has no percentage when there is no demand to compare with', async () => {
    respondWith({ 'mainland by month': { losses: { '2025-03-01': 400 } } });

    const { total, points } = await getTransmissionLosses({
      region: 'mainland',
      period: { start: '2025-03-01', end: '2025-03-31' },
      granularity: 'month',
    });

    expect(total).toEqual({ losses: 400 });
    expect(points).toEqual([{ time: '2025-03-01T00:00:00+01:00', losses: 400 }]);
  });

  test('marks a month in progress as partial when all its days so far are published', async () => {
    respondWith({
      'mainland by day': {
        losses: everyDay('2026-12-01', '2026-12-28', 100),
        demand: everyDay('2026-12-01', '2026-12-28', 5000),
      },
    });

    const { total, points, missing } = await getTransmissionLosses({
      region: 'mainland',
      period: { start: '2026-12-01', end: '2026-12-28' },
      granularity: 'month',
    });

    expect(total).toEqual({ losses: 2800, percentage: 2, partial: true });
    expect(points).toEqual([
      { time: '2026-12-01T00:00:00+01:00', losses: 2800, percentage: 2, partial: true },
    ]);
    expect(missing).toEqual([]);
  });

  test('has the first of the complete points with the highest losses in max', async () => {
    respondWith({
      'mainland by day': {
        losses: { '2026-12-10': 90, '2026-12-11': 120, '2026-12-12': 120, '2026-12-28': 500 },
        demand: everyDay('2026-12-10', '2026-12-28', 5000),
      },
    });

    const { max } = await getTransmissionLosses({
      region: 'mainland',
      period: { start: '2026-12-10', end: '2026-12-28' },
      granularity: 'day',
    });

    expect(max).toEqual({ time: '2026-12-11T00:00:00+01:00', losses: 120, percentage: 2.4 });
  });

  test('has no max when every point is partial', async () => {
    respondWith({
      'mainland by day': {
        losses: everyDay('2026-12-01', '2026-12-13', 100),
        demand: everyDay('2026-12-01', '2026-12-28', 5000),
      },
    });

    const answer = await getTransmissionLosses({
      region: 'mainland',
      period: { start: '2026-12-01', end: '2026-12-31' },
      granularity: 'month',
    });

    expect(answer).not.toHaveProperty('max');
  });

  test('says which is the last day with data when the period has none yet', async () => {
    respondWith({
      'canary_islands by day': {
        losses: everyDay('2026-07-01', '2026-10-31', 1),
        demand: everyDay('2026-07-01', '2026-12-28', 24),
      },
    });

    const answer = getTransmissionLosses({
      region: 'canary_islands',
      period: { start: '2026-11-01', end: '2026-11-30' },
      granularity: 'month',
    });

    await expect(answer).rejects.toThrow(
      'There is no data on transmission losses for "canary_islands" from 2026-11-01 to 2026-11-30 yet. Losses are published about two weeks late, and those of the Canary Islands about two months late, and the last day with data is 2026-10-31. Use an earlier period, such as 2026-10-01 to 2026-10-31.',
    );
  });

  test('says to use other dates when an old period has no losses', async () => {
    respondWith({ 'balearic_islands by day': { demand: { '2014-03-10': 14 } } });

    const answer = getTransmissionLosses({
      region: 'balearic_islands',
      period: { start: '2014-03-10', end: '2014-03-10' },
      granularity: 'day',
    });

    await expect(answer).rejects.toThrow(
      'There is no data on transmission losses for "balearic_islands" from 2014-03-10 to 2014-03-10. Use other dates.',
    );
  });

  describe('when it asks REData', () => {
    test('covers five years of Spain once, with the last months by day', async () => {
      const requests = respondWith({
        'spain by month': {
          losses: everyMonth('2022-01-01', '2026-06-30', 400),
          demand: everyMonth('2022-01-01', '2026-06-30', 20_000),
        },
      });

      const { points } = await getTransmissionLosses({
        region: 'spain',
        period: { start: '2022-01-01', end: '2026-12-31' },
        granularity: 'year',
      });

      const months = [{ start: '2022-01-01', end: '2026-06-30' }];
      const days = [{ start: '2026-07-01', end: '2026-12-28' }];

      expect(points).toHaveLength(5);
      expect(joinRanges(requests)).toEqual({
        'spain by month': months,
        'spain by day': days,
        'canary_islands by month': months,
        'canary_islands by day': days,
        'balearic_islands by month': months,
        'balearic_islands by day': days,
      });
    });

    test('covers 366 days of Spain once, all by day', async () => {
      const requests = respondWith({
        'spain by day': { losses: everyDay('2025-12-28', '2026-12-13', 90) },
      });

      await getTransmissionLosses({
        region: 'spain',
        period: { start: '2025-12-28', end: '2026-12-28' },
        granularity: 'day',
      });

      const days = [{ start: '2025-12-28', end: '2026-12-28' }];

      expect(joinRanges(requests)).toEqual({
        'spain by day': days,
        'canary_islands by day': days,
        'balearic_islands by day': days,
      });
    });

    test.each([
      ['mainland', 'geo_limit=peninsular&geo_ids=8741'],
      ['canary_islands', 'geo_limit=canarias&geo_ids=8742'],
      ['balearic_islands', 'geo_limit=baleares&geo_ids=8743'],
    ] as const)('asks only for %s when it is the region', async (region, scope) => {
      const requests = respondWith({
        [`${region} by month`]: { losses: { '2025-03-01': 4 }, demand: { '2025-03-01': 200 } },
      });

      const { points } = await getTransmissionLosses({
        region,
        period: { start: '2025-03-01', end: '2025-03-31' },
        granularity: 'month',
      });

      expect(points).toEqual([{ time: '2025-03-01T00:00:00+01:00', losses: 4, percentage: 2 }]);
      expect(requests.map(({ url }) => url)).toEqual([
        `https://apidatos.ree.es/es/datos/demanda/perdidas-transporte?start_date=2025-03-01T00:00&end_date=2025-03-31T23:59&time_trunc=month&geo_trunc=electric_system&${scope}`,
      ]);
    });

    test('sends everything before the first answer', async () => {
      const allSent = Promise.withResolvers<undefined>();
      const monthsAndDaysOfThreeRegions = 6;

      const requests = respondWith(
        { 'spain by month': { losses: { '2026-06-01': 400 } } },
        async () => {
          if (new Set(requests.map(({ data }) => data)).size === monthsAndDaysOfThreeRegions) {
            allSent.resolve(undefined);
          }

          await allSent.promise;
        },
      );

      const { points } = await getTransmissionLosses({
        region: 'spain',
        period: { start: '2026-06-01', end: '2026-07-31' },
        granularity: 'month',
      });

      expect(points).toHaveLength(1);
    });

    test('asks how far the losses are published only once it knows that there are none', async () => {
      const requests = respondWith({
        'mainland by day': { losses: everyDay('2026-12-01', '2026-12-13', 100) },
      });

      const answer = getTransmissionLosses({
        region: 'mainland',
        period: { start: '2026-12-20', end: '2026-12-28' },
        granularity: 'day',
      });

      await expect(answer).rejects.toThrow('the last day with data is 2026-12-13');
      expect(requests.map(({ data, start, end }) => ({ data, start, end }))).toEqual([
        { data: 'mainland by day', start: '2026-12-20', end: '2026-12-28' },
        { data: 'mainland by day', start: '2026-07-01', end: '2026-12-28' },
      ]);
    });

    test('does not ask for the figures of a period still to come', async () => {
      const requests = respondWith({
        'mainland by day': { losses: everyDay('2026-12-01', '2026-12-13', 100) },
      });

      const answer = getTransmissionLosses({
        region: 'mainland',
        period: { start: '2027-01-01', end: '2027-12-31' },
        granularity: 'year',
      });

      await expect(answer).rejects.toThrow('the last day with data is 2026-12-13');
      expect(joinRanges(requests)).toEqual({
        'mainland by day': [{ start: '2026-07-01', end: '2026-12-28' }],
      });
    });
  });
});
