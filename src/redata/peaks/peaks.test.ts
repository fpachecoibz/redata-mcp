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

import { getPeaks } from '../index.ts';

const toValues = (values: Readonly<Record<string, number>>) =>
  Object.entries(values).map(([datetime, value]) => ({ value, datetime }));

const bodyWith = (id: string, values: Readonly<Record<string, number>>) => ({
  included: [{ id, attributes: { values: toValues(values) } }],
});

/**
 * Peaks of the winter and of the summer.
 */
type Seasons = Readonly<{
  /**
   * Peaks from October to May.
   */
  winter: Readonly<Record<string, number>>;

  /**
   * Peaks from June to September.
   */
  summer: Readonly<Record<string, number>>;
}>;

const yearlyBodyWith = (id: string, { winter, summer }: Seasons, records: Seasons) => ({
  included: [
    {
      id,
      attributes: {
        values: toValues(winter),
        maxValueWinter: toValues(records.winter),
        maxValueSummer: toValues(records.summer),
      },
    },
    { id, attributes: { values: toValues(summer) } },
  ],
});

const respondWith = (bodies: Readonly<Record<string, unknown>>) => {
  const fetch = spyOn(globalThis, 'fetch').mockImplementation(
    Object.assign(
      async (input: string | URL | Request) => {
        const url = new URL(input instanceof Request ? input.url : input);
        const body = bodies[url.pathname.replace('/es/datos/', '')];

        if (body === undefined) {
          throw new Error(`Unexpected request to ${url.href}.`);
        }

        return Response.json(body);
      },
      { preconnect: () => {} },
    ),
  );

  return () =>
    fetch.mock.calls
      .map(([input]) => (input instanceof URL ? input : new URL('about:blank')))
      .map(({ origin, pathname, searchParams }) => {
        const parameters = [...searchParams].map(([name, value]) => `${name}=${value}`).join('&');

        return `${origin}${pathname}?${parameters}`;
      })
      .toSorted();
};

const noPeaks = { winter: {}, summer: {} };

const recordsOfCanaryIslands = {
  'demanda/demanda-maxima-horaria': yearlyBodyWith('1608', noPeaks, {
    winter: { '2007-11-08T19:00:00.000+01:00': 1496 },
    summer: { '2026-09-24T20:00:00.000+02:00': 1510.331 },
  }),
  'demanda/demanda-maxima-diaria': yearlyBodyWith(
    '1607',
    {
      winter: { '2018-10-10T00:00:00.000+02:00': 26703.72 },
      summer: {
        '2016-08-10T00:00:00.000+02:00': 27696.668,
        '2026-08-05T00:00:00.000+02:00': 29828.141,
      },
    },
    {
      winter: { '2023-10-10T00:00:00.000+02:00': 28845.739 },
      summer: { '2006-06-06T00:00:00.000+02:00': 33490 },
    },
  ),
  'demanda/evolucion': bodyWith('10297', { '2026-12-23T00:00:00.000+01:00': 25000.5 }),
};

describe('getPeaks', () => {
  beforeEach(() => {
    setSystemTime(new Date('2026-12-25T12:00:00+01:00'));
  });

  afterEach(() => {
    mock.restore();
    setSystemTime();
  });

  describe('of a period', () => {
    test('asks for the power of Spain by month without geographic parameters, and for its days quarter by quarter', async () => {
      const requestedUrls = respondWith({
        'demanda/potencia-maxima-instantanea': bodyWith('1606', {
          '2025-01-15T20:57:00.000+01:00': 40070,
        }),
        'demanda/evolucion': bodyWith('10297', { '2025-01-15T00:00:00.000+01:00': 800000.5 }),
      });

      await getPeaks({
        metric: 'demand',
        region: 'spain',
        period: { start: '2024-07-01', end: '2026-06-30' },
      });

      expect(requestedUrls()).toEqual([
        'https://apidatos.ree.es/es/datos/demanda/evolucion?start_date=2024-07-01T00:00&end_date=2024-09-30T23:59&time_trunc=day',
        'https://apidatos.ree.es/es/datos/demanda/evolucion?start_date=2024-10-01T00:00&end_date=2024-12-31T23:59&time_trunc=day',
        'https://apidatos.ree.es/es/datos/demanda/evolucion?start_date=2025-01-01T00:00&end_date=2025-03-31T23:59&time_trunc=day',
        'https://apidatos.ree.es/es/datos/demanda/evolucion?start_date=2025-04-01T00:00&end_date=2025-06-30T23:59&time_trunc=day',
        'https://apidatos.ree.es/es/datos/demanda/evolucion?start_date=2025-07-01T00:00&end_date=2025-09-30T23:59&time_trunc=day',
        'https://apidatos.ree.es/es/datos/demanda/evolucion?start_date=2025-10-01T00:00&end_date=2025-12-31T23:59&time_trunc=day',
        'https://apidatos.ree.es/es/datos/demanda/evolucion?start_date=2026-01-01T00:00&end_date=2026-03-31T23:59&time_trunc=day',
        'https://apidatos.ree.es/es/datos/demanda/evolucion?start_date=2026-04-01T00:00&end_date=2026-06-30T23:59&time_trunc=day',
        'https://apidatos.ree.es/es/datos/demanda/potencia-maxima-instantanea?start_date=2024-07-01T00:00&end_date=2026-06-30T23:59&time_trunc=month',
      ]);
    });

    test('asks for 366 days at most in each request of 24 months that go on after today', async () => {
      const requestedUrls = respondWith({
        'demanda/demanda-maxima-horaria': bodyWith('1608', {
          '2026-08-05T20:00:00.000+02:00': 1397.459,
        }),
        'demanda/evolucion': bodyWith('10297', { '2026-08-05T00:00:00.000+02:00': 29828.141 }),
      });

      const { day } = await getPeaks({
        metric: 'demand',
        region: 'canary_islands',
        period: { start: '2026-01-01', end: '2027-12-31' },
      });

      const canaryIslands = 'geo_trunc=electric_system&geo_limit=canarias&geo_ids=8742';

      expect(requestedUrls()).toEqual([
        `https://apidatos.ree.es/es/datos/demanda/demanda-maxima-horaria?start_date=2026-01-01T00:00&end_date=2027-12-31T23:59&time_trunc=month&${canaryIslands}`,
        `https://apidatos.ree.es/es/datos/demanda/evolucion?start_date=2026-01-01T00:00&end_date=2026-12-31T23:59&time_trunc=day&${canaryIslands}`,
      ]);
      expect(day).toMatchObject({ time: '2026-08-05T00:00:00+02:00', energy: 29828.141 });
    });

    test('sends all the requests at once, without waiting for any answer', async () => {
      const { promise: held, resolve: release } = Promise.withResolvers<void>();

      const fetch = spyOn(globalThis, 'fetch').mockImplementation(
        Object.assign(
          async () => {
            await held;

            return Response.json(bodyWith('10297', { '2025-01-15T00:00:00.000+01:00': 800000.5 }));
          },
          { preconnect: () => {} },
        ),
      );

      const answer = getPeaks({
        metric: 'demand',
        region: 'spain',
        period: { start: '2024-07-01', end: '2026-06-30' },
      });
      const requestsBeforeAnyAnswer = fetch.mock.calls.length;

      release();
      await answer;

      expect(fetch).toHaveBeenCalledTimes(requestsBeforeAnyAnswer);
    });

    test('asks for the power of the mainland, and never for its hours, which are false', async () => {
      const requestedUrls = respondWith({
        'demanda/potencia-maxima-instantanea': bodyWith('1606', {
          '2026-03-04T20:30:00.000+01:00': 36500,
        }),
        'demanda/evolucion': bodyWith('10297', { '2026-03-04T00:00:00.000+01:00': 700000.5 }),
      });

      const { power, hour, day } = await getPeaks({
        metric: 'demand',
        region: 'mainland',
        period: { start: '2026-03-01', end: '2026-03-31' },
      });

      expect(requestedUrls()).toEqual([
        'https://apidatos.ree.es/es/datos/demanda/evolucion?start_date=2026-03-01T00:00&end_date=2026-03-31T23:59&time_trunc=day&geo_trunc=electric_system&geo_limit=peninsular&geo_ids=8741',
        'https://apidatos.ree.es/es/datos/demanda/potencia-maxima-instantanea?start_date=2026-03-01T00:00&end_date=2026-03-31T23:59&time_trunc=month',
      ]);
      expect(power).toEqual({
        region: 'mainland',
        time: '2026-03-04T20:30:00+01:00',
        power: 36500,
        unit: 'MW',
      });
      expect(hour).toBeUndefined();
      expect(day).toEqual({
        region: 'mainland',
        time: '2026-03-04T00:00:00+01:00',
        energy: 700000.5,
        unit: 'MWh',
      });
    });

    test('asks for the hours of an island system by month, and takes the highest of two in one month', async () => {
      const requestedUrls = respondWith({
        'demanda/demanda-maxima-horaria': bodyWith('1608', {
          '2025-12-31T19:00:00.000+01:00': 1397.459,
          '2025-12-04T20:00:00.000+01:00': 1380.25,
        }),
        'demanda/evolucion': bodyWith('10297', { '2025-12-31T00:00:00.000+01:00': 26000.5 }),
      });

      const { hour } = await getPeaks({
        metric: 'demand',
        region: 'canary_islands',
        period: { start: '2025-12-01', end: '2025-12-31' },
      });

      expect(requestedUrls()).toEqual([
        'https://apidatos.ree.es/es/datos/demanda/demanda-maxima-horaria?start_date=2025-12-01T00:00&end_date=2025-12-31T23:59&time_trunc=month&geo_trunc=electric_system&geo_limit=canarias&geo_ids=8742',
        'https://apidatos.ree.es/es/datos/demanda/evolucion?start_date=2025-12-01T00:00&end_date=2025-12-31T23:59&time_trunc=day&geo_trunc=electric_system&geo_limit=canarias&geo_ids=8742',
      ]);
      expect(hour).toEqual({
        region: 'canary_islands',
        time: '2025-12-31T19:00:00+01:00',
        energy: 1397.459,
        unit: 'MWh',
      });
    });

    test('looks for the renewable peak in the days, because the monthly peaks skip months such as July 2026', async () => {
      const requestedUrls = respondWith({
        'generacion/evolucion-renovable-no-renovable': bodyWith('10299', {
          '2026-06-29T00:00:00.000+02:00': 546476.107,
          '2026-07-01T00:00:00.000+02:00': 598113.684,
        }),
      });

      const { day } = await getPeaks({
        metric: 'renewable_generation',
        region: 'spain',
        period: { start: '2026-06-01', end: '2026-07-31' },
      });

      expect(requestedUrls()).toEqual([
        'https://apidatos.ree.es/es/datos/generacion/evolucion-renovable-no-renovable?start_date=2026-06-01T00:00&end_date=2026-06-30T23:59&time_trunc=day',
        'https://apidatos.ree.es/es/datos/generacion/evolucion-renovable-no-renovable?start_date=2026-07-01T00:00&end_date=2026-07-31T23:59&time_trunc=day',
      ]);
      expect(day).toMatchObject({ time: '2026-07-01T00:00:00+02:00', energy: 598113.684 });
    });

    test('gives a power already reached today, which cannot go down', async () => {
      respondWith({
        'demanda/potencia-maxima-instantanea': bodyWith('1606', {
          '2026-12-25T11:30:00.000+01:00': 42000,
        }),
        'demanda/evolucion': bodyWith('10297', { '2026-12-23T00:00:00.000+01:00': 700000.5 }),
      });

      const { power, partial } = await getPeaks({
        metric: 'demand',
        region: 'spain',
        period: { start: '2026-12-01', end: '2026-12-25' },
      });

      expect(power).toMatchObject({ time: '2026-12-25T11:30:00+01:00', power: 42000 });
      expect(partial).toBe(true);
    });
  });

  describe('without a period', () => {
    test('asks for the records of Spain since last year, also on 1 January, all of the mainland', async () => {
      setSystemTime(new Date('2027-01-01T12:00:00+01:00'));

      const requestedUrls = respondWith({
        'demanda/potencia-maxima-instantanea': yearlyBodyWith('1606', noPeaks, {
          winter: { '2007-12-17T18:53:00.000+01:00': 45450 },
          summer: { '2010-07-19T13:26:00.000+02:00': 41318 },
        }),
        'demanda/demanda-maxima-diaria': yearlyBodyWith('1607', noPeaks, {
          winter: { '2007-12-18T00:00:00.000+01:00': 905949 },
          summer: { '2006-07-20T00:00:00.000+02:00': 821819 },
        }),
        'demanda/evolucion': bodyWith('10297', { '2026-12-30T00:00:00.000+01:00': 700000.5 }),
      });

      const { power, day } = await getPeaks({ metric: 'demand', region: 'spain' });

      expect(requestedUrls()).toEqual([
        'https://apidatos.ree.es/es/datos/demanda/demanda-maxima-diaria?start_date=2026-01-01T00:00&end_date=2027-01-01T23:59&time_trunc=year',
        'https://apidatos.ree.es/es/datos/demanda/evolucion?start_date=2026-01-01T00:00&end_date=2026-03-31T23:59&time_trunc=day&geo_trunc=electric_system&geo_limit=peninsular&geo_ids=8741',
        'https://apidatos.ree.es/es/datos/demanda/evolucion?start_date=2026-04-01T00:00&end_date=2026-06-30T23:59&time_trunc=day&geo_trunc=electric_system&geo_limit=peninsular&geo_ids=8741',
        'https://apidatos.ree.es/es/datos/demanda/evolucion?start_date=2026-07-01T00:00&end_date=2026-09-30T23:59&time_trunc=day&geo_trunc=electric_system&geo_limit=peninsular&geo_ids=8741',
        'https://apidatos.ree.es/es/datos/demanda/evolucion?start_date=2026-10-01T00:00&end_date=2026-12-31T23:59&time_trunc=day&geo_trunc=electric_system&geo_limit=peninsular&geo_ids=8741',
        'https://apidatos.ree.es/es/datos/demanda/evolucion?start_date=2027-01-01T00:00&end_date=2027-01-01T23:59&time_trunc=day&geo_trunc=electric_system&geo_limit=peninsular&geo_ids=8741',
        'https://apidatos.ree.es/es/datos/demanda/potencia-maxima-instantanea?start_date=2026-01-01T00:00&end_date=2027-01-01T23:59&time_trunc=year',
      ]);
      expect(power).toMatchObject({ time: '2007-12-17T18:53:00+01:00', power: 45450 });
      expect(day).toMatchObject({ time: '2007-12-18T00:00:00+01:00', energy: 905949 });
    });

    test('asks for the peaks of the Canary Islands since 2016, five years at a time', async () => {
      const requestedUrls = respondWith(recordsOfCanaryIslands);

      await getPeaks({ metric: 'demand', region: 'canary_islands' });

      const canaryIslands = 'geo_trunc=electric_system&geo_limit=canarias&geo_ids=8742';

      expect(requestedUrls()).toEqual([
        `https://apidatos.ree.es/es/datos/demanda/demanda-maxima-diaria?start_date=2016-01-01T00:00&end_date=2020-12-31T23:59&time_trunc=year&${canaryIslands}`,
        `https://apidatos.ree.es/es/datos/demanda/demanda-maxima-diaria?start_date=2021-01-01T00:00&end_date=2024-12-31T23:59&time_trunc=year&${canaryIslands}`,
        `https://apidatos.ree.es/es/datos/demanda/demanda-maxima-diaria?start_date=2025-01-01T00:00&end_date=2026-12-25T23:59&time_trunc=year&${canaryIslands}`,
        `https://apidatos.ree.es/es/datos/demanda/demanda-maxima-horaria?start_date=2025-01-01T00:00&end_date=2026-12-25T23:59&time_trunc=year&${canaryIslands}`,
        `https://apidatos.ree.es/es/datos/demanda/evolucion?start_date=2025-01-01T00:00&end_date=2025-12-31T23:59&time_trunc=day&${canaryIslands}`,
        `https://apidatos.ree.es/es/datos/demanda/evolucion?start_date=2026-01-01T00:00&end_date=2026-12-25T23:59&time_trunc=day&${canaryIslands}`,
      ]);
    });

    const quarters = [
      'start_date=2025-01-01T00:00&end_date=2025-03-31T23:59',
      'start_date=2025-04-01T00:00&end_date=2025-06-30T23:59',
      'start_date=2025-07-01T00:00&end_date=2025-09-30T23:59',
      'start_date=2025-10-01T00:00&end_date=2025-12-31T23:59',
      'start_date=2026-01-01T00:00&end_date=2026-03-31T23:59',
      'start_date=2026-04-01T00:00&end_date=2026-06-30T23:59',
      'start_date=2026-07-01T00:00&end_date=2026-09-30T23:59',
      'start_date=2026-10-01T00:00&end_date=2026-12-25T23:59',
    ];

    const years = [
      'start_date=2025-01-01T00:00&end_date=2025-12-31T23:59',
      'start_date=2026-01-01T00:00&end_date=2026-12-25T23:59',
    ];

    test.each([
      ['spain', '1823', '', quarters],
      [
        'mainland',
        '1609',
        '&geo_trunc=electric_system&geo_limit=peninsular&geo_ids=8741',
        quarters,
      ],
      [
        'balearic_islands',
        '1609',
        '&geo_trunc=electric_system&geo_limit=baleares&geo_ids=8743',
        years,
      ],
    ] as const)('asks for the renewable record of %s', async (region, id, scope, ranges) => {
      const requestedUrls = respondWith({
        'generacion/maxima-renovable': yearlyBodyWith(id, noPeaks, {
          winter: { '2024-05-29T00:00:00.000+02:00': 2986.768 },
          summer: { '2024-07-06T00:00:00.000+02:00': 3194.522 },
        }),
        'generacion/evolucion-renovable-no-renovable': bodyWith('10299', {
          '2026-12-23T00:00:00.000+01:00': 1500.5,
        }),
      });

      const answer = await getPeaks({ metric: 'renewable_generation', region });

      expect(requestedUrls()).toEqual([
        ...ranges.map(
          (range) =>
            `https://apidatos.ree.es/es/datos/generacion/evolucion-renovable-no-renovable?${range}&time_trunc=day${scope}`,
        ),
        `https://apidatos.ree.es/es/datos/generacion/maxima-renovable?start_date=2025-01-01T00:00&end_date=2026-12-25T23:59&time_trunc=year${scope}`,
      ]);
      expect(answer).toEqual({
        metric: 'renewable_generation',
        region,
        day: { region, time: '2024-07-06T00:00:00+02:00', energy: 3194.522, unit: 'MWh' },
      });
    });

    test('finds a renewable record in a month that the published peaks skip', async () => {
      respondWith({
        'generacion/maxima-renovable': yearlyBodyWith('1823', noPeaks, {
          winter: { '2026-01-09T00:00:00.000+01:00': 610758.95 },
          summer: { '2026-06-29T00:00:00.000+02:00': 546476.107 },
        }),
        'generacion/evolucion-renovable-no-renovable': bodyWith('10299', {
          '2026-01-09T00:00:00.000+01:00': 610764.6445,
          '2026-04-12T00:00:00.000+02:00': 615000.5,
        }),
      });

      const { day } = await getPeaks({ metric: 'renewable_generation', region: 'spain' });

      expect(day).toMatchObject({ time: '2026-04-12T00:00:00+02:00', energy: 615000.5 });
    });

    test('gives the record of the Canary Islands without the false one of 2006', async () => {
      respondWith(recordsOfCanaryIslands);

      const { hour, day } = await getPeaks({ metric: 'demand', region: 'canary_islands' });

      expect(hour).toEqual({
        region: 'canary_islands',
        time: '2026-09-24T20:00:00+02:00',
        energy: 1510.331,
        unit: 'MWh',
        winter: { time: '2007-11-08T19:00:00+01:00', energy: 1496 },
        summer: { time: '2026-09-24T20:00:00+02:00', energy: 1510.331 },
      });
      expect(day).toEqual({
        region: 'canary_islands',
        time: '2026-08-05T00:00:00+02:00',
        energy: 29828.141,
        unit: 'MWh',
        winter: { time: '2023-10-10T00:00:00+02:00', energy: 28845.739 },
        summer: { time: '2026-08-05T00:00:00+02:00', energy: 29828.141 },
      });
    });

    test.each([
      ['2017-08-25', '2017-08-25T00:00:00.000+02:00', '2017-08-25T00:00:00+02:00'],
      ['2023-08-24', '2023-08-24T00:00:00.000+02:00', '2023-08-24T00:00:00+02:00'],
    ])(
      'finds a summer record of the Canary Islands on %s, among the peaks of the earlier years',
      async (_day, datetime, time) => {
        respondWith({
          ...recordsOfCanaryIslands,
          'demanda/demanda-maxima-diaria': yearlyBodyWith(
            '1607',
            {
              winter: {},
              summer: { [datetime]: 30250.5, '2026-08-05T00:00:00.000+02:00': 29828.141 },
            },
            {
              winter: { '2023-10-10T00:00:00.000+02:00': 28845.739 },
              summer: { '2006-06-06T00:00:00.000+02:00': 33490 },
            },
          ),
        });

        const { day } = await getPeaks({ metric: 'demand', region: 'canary_islands' });

        expect(day).toMatchObject({ time, energy: 30250.5, summer: { time, energy: 30250.5 } });
      },
    );

    test('fails for the Canary Islands when the false record is the only one of the summer', async () => {
      respondWith({
        ...recordsOfCanaryIslands,
        'demanda/demanda-maxima-diaria': yearlyBodyWith('1607', noPeaks, {
          winter: { '2023-10-10T00:00:00.000+02:00': 28845.739 },
          summer: { '2006-06-06T00:00:00.000+02:00': 33490 },
        }),
      });

      await expect(getPeaks({ metric: 'demand', region: 'canary_islands' })).rejects.toThrow(
        'The data source (REData) did not give the all-time records. The request is valid: try again in a few minutes, or ask for the peaks of a "period".',
      );
    });

    test('takes the daily figure of a day over the published record, which misses its revisions', async () => {
      respondWith({
        'demanda/demanda-maxima-horaria': yearlyBodyWith('1608', noPeaks, {
          winter: { '2018-02-06T21:00:00.000+01:00': 40.584 },
          summer: { '2026-08-13T14:00:00.000+02:00': 48.402 },
        }),
        'demanda/demanda-maxima-diaria': yearlyBodyWith('1607', noPeaks, {
          winter: { '2026-10-02T00:00:00.000+02:00': 746.237 },
          summer: { '2026-08-13T00:00:00.000+02:00': 956.426 },
        }),
        'demanda/evolucion': bodyWith('10297', {
          '2026-08-12T00:00:00.000+02:00': 940.5,
          '2026-08-13T00:00:00.000+02:00': 930.25,
          '2026-10-02T00:00:00.000+02:00': 750.75,
        }),
      });

      const { day } = await getPeaks({ metric: 'demand', region: 'melilla' });

      expect(day).toEqual({
        region: 'melilla',
        time: '2026-08-12T00:00:00+02:00',
        energy: 940.5,
        unit: 'MWh',
        winter: { time: '2026-10-02T00:00:00+02:00', energy: 750.75 },
        summer: { time: '2026-08-12T00:00:00+02:00', energy: 940.5 },
      });
    });

    test('gives a record of today as published, although today is not over', async () => {
      respondWith({
        'demanda/potencia-maxima-instantanea': yearlyBodyWith('1606', noPeaks, {
          winter: { '2026-12-25T11:30:00.000+01:00': 45500 },
          summer: { '2010-07-19T13:26:00.000+02:00': 41318 },
        }),
        'demanda/demanda-maxima-diaria': yearlyBodyWith('1607', noPeaks, {
          winter: { '2007-12-18T00:00:00.000+01:00': 905949 },
          summer: { '2006-07-20T00:00:00.000+02:00': 821819 },
        }),
        'demanda/evolucion': bodyWith('10297', { '2026-12-23T00:00:00.000+01:00': 700000 }),
      });

      const { power } = await getPeaks({ metric: 'demand', region: 'mainland' });

      expect(power).toMatchObject({ time: '2026-12-25T11:30:00+01:00', power: 45500 });
    });
  });
});
