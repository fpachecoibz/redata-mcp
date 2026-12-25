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

import { getDemand } from '../index.ts';

const bodyWith = (id: string, values: Readonly<Record<string, number>>) => ({
  included: [
    {
      id,
      attributes: {
        values: Object.entries(values).map(([datetime, value]) => ({ value, datetime })),
      },
    },
  ],
});

const respondWith = (body: unknown) => {
  const fetch = spyOn(globalThis, 'fetch').mockResolvedValueOnce(Response.json(body));

  return () => {
    const [input] = fetch.mock.lastCall ?? [];

    return input instanceof URL ? input : new URL('about:blank');
  };
};

const respondInOrderWith = (...bodies: readonly unknown[]) => {
  const fetch = spyOn(globalThis, 'fetch');

  for (const body of bodies) {
    fetch.mockResolvedValueOnce(Response.json(body));
  }

  return () =>
    fetch.mock.calls.map(([input]) => {
      const { searchParams } = input instanceof URL ? input : new URL('about:blank');

      return `${searchParams.get('start_date')} to ${searchParams.get('end_date')} by ${searchParams.get('time_trunc')}`;
    });
};

const january = { start: '2024-01-01', end: '2024-01-31' };

describe('getDemand', () => {
  beforeEach(() => {
    setSystemTime(new Date('2026-12-23T12:00:00+01:00'));
  });

  afterEach(() => {
    mock.restore();
    setSystemTime();
  });

  test('asks for Spain without geographic parameters', async () => {
    const requestedUrl = respondWith(
      bodyWith('10297', { '2024-01-01T00:00:00.000+01:00': 22431084.482 }),
    );

    await getDemand({ region: 'spain', period: january, granularity: 'month' });

    const { origin, pathname, searchParams } = requestedUrl();

    expect(origin + pathname).toBe('https://apidatos.ree.es/es/datos/demanda/evolucion');
    expect(Object.fromEntries(searchParams)).toEqual({
      start_date: '2024-01-01T00:00',
      end_date: '2024-01-31T23:59',
      time_trunc: 'month',
    });
  });

  test.each([
    ['mainland', 'peninsular', '8741'],
    ['canary_islands', 'canarias', '8742'],
    ['balearic_islands', 'baleares', '8743'],
    ['ceuta', 'ceuta', '8744'],
    ['melilla', 'melilla', '8745'],
  ] as const)('asks for %s as an electricity system', async (region, geoLimit, geoIds) => {
    const requestedUrl = respondWith(
      bodyWith('10297', { '2024-01-01T00:00:00.000+01:00': 16823.5 }),
    );

    const { points } = await getDemand({ region, period: january, granularity: 'month' });

    expect(Object.fromEntries(requestedUrl().searchParams)).toMatchObject({
      geo_trunc: 'electric_system',
      geo_limit: geoLimit,
      geo_ids: geoIds,
    });
    expect(points).toEqual([{ time: '2024-01-01T00:00:00+01:00', demand: 16823.5 }]);
  });

  test.each([
    ['andalusia', '4'],
    ['aragon', '5'],
    ['asturias', '11'],
    ['basque_country', '10'],
    ['cantabria', '6'],
    ['castile_and_leon', '8'],
    ['castilla_la_mancha', '7'],
    ['catalonia', '9'],
    ['extremadura', '16'],
    ['galicia', '17'],
    ['la_rioja', '20'],
    ['madrid', '13'],
    ['murcia', '21'],
    ['navarre', '14'],
    ['valencian_community', '15'],
  ] as const)('asks for %s as an autonomous community', async (region, geoIds) => {
    const requestedUrl = respondWith(
      bodyWith('10339', { '2024-01-01T00:00:00.000+01:00': 2604337.214 }),
    );

    const { points } = await getDemand({ region, period: january, granularity: 'month' });

    expect(Object.fromEntries(requestedUrl().searchParams)).toMatchObject({
      geo_trunc: 'electric_system',
      geo_limit: 'ccaa',
      geo_ids: geoIds,
    });
    expect(points).toEqual([{ time: '2024-01-01T00:00:00+01:00', demand: 2604337.214 }]);
  });

  test('asks for whole days by day', async () => {
    const requestedUrl = respondWith(
      bodyWith('10297', {
        '2024-03-01T00:00:00.000+01:00': 24713.714,
        '2024-03-02T00:00:00.000+01:00': 23403.345,
      }),
    );

    const { points } = await getDemand({
      region: 'canary_islands',
      period: { start: '2024-03-01', end: '2024-03-02' },
      granularity: 'day',
    });

    expect(Object.fromEntries(requestedUrl().searchParams)).toMatchObject({
      start_date: '2024-03-01T00:00',
      end_date: '2024-03-02T23:59',
      time_trunc: 'day',
    });
    expect(points).toEqual([
      { time: '2024-03-01T00:00:00+01:00', demand: 24713.714 },
      { time: '2024-03-02T00:00:00+01:00', demand: 23403.345 },
    ]);
  });

  test('asks for whole years by year', async () => {
    const requestedUrl = respondWith(
      bodyWith('10297', { '2024-01-01T00:00:00.000+01:00': 248811482.115 }),
    );

    const { points } = await getDemand({
      region: 'spain',
      period: { start: '2024-01-01', end: '2024-12-31' },
      granularity: 'year',
    });

    expect(Object.fromEntries(requestedUrl().searchParams)).toMatchObject({
      start_date: '2024-01-01T00:00',
      end_date: '2024-12-31T23:59',
      time_trunc: 'year',
    });
    expect(points).toEqual([{ time: '2024-01-01T00:00:00+01:00', demand: 248811482.115 }]);
  });

  test('leaves out the days that REData adds after the end', async () => {
    respondWith(
      bodyWith('10297', {
        '2023-12-31T00:00:00.000+01:00': 566000.1,
        '2024-01-01T00:00:00.000+01:00': 554000.2,
      }),
    );
    respondWith(
      bodyWith('10297', {
        '2024-01-01T00:00:00.000+01:00': 554000.2,
        '2024-01-02T00:00:00.000+01:00': 688000.3,
        '2024-01-03T00:00:00.000+01:00': 702000.4,
      }),
    );

    const { points, total } = await getDemand({
      region: 'spain',
      period: { start: '2023-12-31', end: '2024-01-01' },
      granularity: 'day',
    });

    expect(points).toEqual([
      { time: '2023-12-31T00:00:00+01:00', demand: 566000.1 },
      { time: '2024-01-01T00:00:00+01:00', demand: 554000.2 },
    ]);
    expect(total).toBe(1120000.3);
  });

  test('leaves out the days before the start', async () => {
    respondWith(
      bodyWith('10297', {
        '2023-12-31T00:00:00.000+01:00': 566000.1,
        '2024-01-01T00:00:00.000+01:00': 554000.2,
      }),
    );

    const { points, total, missing } = await getDemand({
      region: 'spain',
      period: { start: '2024-01-01', end: '2024-01-01' },
      granularity: 'day',
    });

    expect(points).toEqual([{ time: '2024-01-01T00:00:00+01:00', demand: 554000.2 }]);
    expect(total).toBe(554000.2);
    expect(missing).toEqual([]);
  });

  test('asks for each of five years on its own, and joins them in order', async () => {
    const requestedRanges = respondInOrderWith(
      bodyWith('10297', { '2020-01-01T00:00:00.000+01:00': 249991.5 }),
      bodyWith('10297', { '2021-01-01T00:00:00.000+01:00': 256462.25 }),
      bodyWith('10297', { '2022-01-01T00:00:00.000+01:00': 250421.5 }),
      bodyWith('10297', { '2023-01-01T00:00:00.000+01:00': 244686.25 }),
      bodyWith('10297', { '2024-01-01T00:00:00.000+01:00': 248811.5 }),
    );

    const { points, total, missing } = await getDemand({
      region: 'spain',
      period: { start: '2020-01-01', end: '2024-12-31' },
      granularity: 'year',
    });

    expect(requestedRanges()).toEqual([
      '2020-01-01T00:00 to 2020-12-31T23:59 by year',
      '2021-01-01T00:00 to 2021-12-31T23:59 by year',
      '2022-01-01T00:00 to 2022-12-31T23:59 by year',
      '2023-01-01T00:00 to 2023-12-31T23:59 by year',
      '2024-01-01T00:00 to 2024-12-31T23:59 by year',
    ]);
    expect(points).toEqual([
      { time: '2020-01-01T00:00:00+01:00', demand: 249991.5 },
      { time: '2021-01-01T00:00:00+01:00', demand: 256462.25 },
      { time: '2022-01-01T00:00:00+01:00', demand: 250421.5 },
      { time: '2023-01-01T00:00:00+01:00', demand: 244686.25 },
      { time: '2024-01-01T00:00:00+01:00', demand: 248811.5 },
    ]);
    expect(total).toBe(1250373);
    expect(missing).toEqual([]);
  });

  test('asks for the five years at once, without waiting for any answer', async () => {
    const { promise: held, resolve: release } = Promise.withResolvers<void>();
    const body = bodyWith('10297', { '2020-01-01T00:00:00.000+01:00': 249991.5 });

    const fetch = spyOn(globalThis, 'fetch').mockImplementation(
      Object.assign(
        async () => {
          await held;

          return Response.json(body);
        },
        { preconnect: () => {} },
      ),
    );

    const answer = getDemand({
      region: 'spain',
      period: { start: '2020-01-01', end: '2024-12-31' },
      granularity: 'year',
    });
    const requestsBeforeAnyAnswer = fetch.mock.calls.length;

    release();
    await answer;

    expect(requestsBeforeAnyAnswer).toBe(5);
  });

  test('splits 24 months of a community at the start of each year', async () => {
    const requestedRanges = respondInOrderWith(
      bodyWith('10339', { '2022-07-01T00:00:00.000+02:00': 7 }),
      bodyWith('10339', { '2023-01-01T00:00:00.000+01:00': 1 }),
      bodyWith('10339', { '2024-06-01T00:00:00.000+02:00': 6 }),
    );

    const { points } = await getDemand({
      region: 'madrid',
      period: { start: '2022-07-01', end: '2024-06-30' },
      granularity: 'month',
    });

    expect(requestedRanges()).toEqual([
      '2022-07-01T00:00 to 2022-12-31T23:59 by month',
      '2023-01-01T00:00 to 2023-12-31T23:59 by month',
      '2024-01-01T00:00 to 2024-06-30T23:59 by month',
    ]);
    expect(points.map(({ demand }) => demand)).toEqual([7, 1, 6]);
  });

  test('makes a single request for a whole calendar year', async () => {
    const requestedRanges = respondInOrderWith(
      bodyWith('10297', { '2024-01-01T00:00:00.000+01:00': 22431084.482 }),
    );

    await getDemand({
      region: 'spain',
      period: { start: '2024-01-01', end: '2024-12-31' },
      granularity: 'month',
    });

    expect(requestedRanges()).toEqual(['2024-01-01T00:00 to 2024-12-31T23:59 by month']);
  });

  test('asks for the months of last year when a community has it by year', async () => {
    respondWith(bodyWith('10339', { '2024-01-01T00:00:00.000+01:00': 27000000.5 }));
    respondWith(bodyWith('10339', { '2025-01-01T00:00:00.000+01:00': 27000000.5 }));
    respondWith(bodyWith('10339', {}));

    const requestedUrl = respondWith(
      bodyWith('10339', { '2025-01-01T00:00:00.000+01:00': 2600000.5 }),
    );

    await getDemand({
      region: 'madrid',
      period: { start: '2024-01-01', end: '2026-12-31' },
      granularity: 'year',
    });

    expect(Object.fromEntries(requestedUrl().searchParams)).toEqual({
      start_date: '2025-01-01T00:00',
      end_date: '2025-12-31T23:59',
      time_trunc: 'month',
      geo_trunc: 'electric_system',
      geo_limit: 'ccaa',
      geo_ids: '13',
    });
  });

  test('gives the time with the Madrid offset, in winter and in summer', async () => {
    respondWith(
      bodyWith('10297', {
        '2024-03-31T00:00:00.000+01:00': 540000,
        '2024-04-01T00:00:00.000+02:00': 550000,
      }),
    );

    const { points } = await getDemand({
      region: 'spain',
      period: { start: '2024-03-31', end: '2024-04-01' },
      granularity: 'day',
    });

    expect(points.map(({ time }) => time)).toEqual([
      '2024-03-31T00:00:00+01:00',
      '2024-04-01T00:00:00+02:00',
    ]);
  });
});
