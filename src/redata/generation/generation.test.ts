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

import { getGeneration } from '../index.ts';

const bodyWith = (indicators: Readonly<Record<string, Readonly<Record<string, number>>>>) => ({
  included: Object.entries(indicators).map(([id, values]) => ({
    id,
    attributes: {
      values: Object.entries(values).map(([datetime, value]) => ({ value, datetime })),
    },
  })),
});

const respondWith = (body: unknown) => {
  const fetch = spyOn(globalThis, 'fetch').mockResolvedValueOnce(Response.json(body));

  return () => {
    const [input] = fetch.mock.lastCall ?? [];

    return input instanceof URL ? input : new URL('about:blank');
  };
};

const yearWith = (year: number, wind: number, total: number) => {
  const start = `${year}-01-01T00:00:00.000+01:00`;

  return bodyWith({ '10291': { [start]: wind }, '10296': { [start]: total } });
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

const rangeOf = ({ searchParams }: URL) => {
  const start = searchParams.get('start_date')?.slice(0, 10);
  const end = searchParams.get('end_date')?.slice(0, 10);

  return `by ${searchParams.get('time_trunc')} from ${start} to ${end}`;
};

const respondByRange = (bodies: Readonly<Record<string, unknown>>) => {
  const urls: URL[] = [];

  spyOn(globalThis, 'fetch').mockImplementation(
    Object.assign(
      async (input: string | URL | Request) => {
        const url = new URL(input instanceof Request ? input.url : input);
        const body = bodies[rangeOf(url)];

        urls.push(url);

        if (body === undefined) {
          throw new Error(`Unexpected request to ${url.href}.`);
        }

        return Response.json(body);
      },
      { preconnect: () => {} },
    ),
  );

  return urls;
};

const hourOf = (day: string, hour: number, offset: string) =>
  `${day}T${String(hour).padStart(2, '0')}:00:00.000${offset}`;

const hoursOf = (day: string, first: number, last: number, offset: string, value: number) =>
  Object.fromEntries(
    Array.from({ length: last - first + 1 }, (_, index) => [
      hourOf(day, first + index, offset),
      value,
    ]),
  );

const january = { start: '2024-01-01', end: '2024-01-31' };
const januaryStart = '2024-01-01T00:00:00.000+01:00';

describe('getGeneration', () => {
  beforeEach(() => {
    setSystemTime(new Date('2026-12-23T12:00:00+01:00'));
  });

  afterEach(() => {
    mock.restore();
    setSystemTime();
  });

  describe('by hour', () => {
    test('adds up the two parts of the first hour, one of them with an offset that Madrid does not have', async () => {
      respondWith(
        bodyWith({
          '1': {
            '2026-12-16T00:00:00.000+02:00': 2000.5,
            '2026-12-16T00:00:00.000+01:00': 20000.25,
            '2026-12-16T01:00:00.000+01:00': 21000.5,
          },
          '2': {
            '2026-12-16T00:00:00.000+02:00': 1016.644,
            '2026-12-16T00:00:00.000+01:00': 15460.506,
            '2026-12-16T01:00:00.000+01:00': 15000.25,
          },
        }),
      );

      const { points } = await getGeneration({
        region: 'spain',
        period: { start: '2026-12-16', end: '2026-12-16' },
        granularity: 'hour',
      });

      expect(points).toEqual([
        {
          time: '2026-12-16T00:00:00+01:00',
          total: 38477.9,
          emissionFree: 22000.75,
          emissionFreePercentage: 57.2,
        },
        {
          time: '2026-12-16T01:00:00+01:00',
          total: 36000.75,
          emissionFree: 21000.5,
          emissionFreePercentage: 58.3,
        },
      ]);
    });

    test('adds up the two parts of an hour in the middle of the period, and leaves the others alone', async () => {
      respondWith(
        bodyWith({
          '1': {
            '2026-12-09T06:00:00.000+01:00': 18000.5,
            '2026-12-09T07:00:00.000+02:00': 300.25,
            '2026-12-09T07:00:00.000+01:00': 18500.5,
            '2026-12-09T08:00:00.000+01:00': 19000.25,
          },
          '2': {
            '2026-12-09T06:00:00.000+01:00': 9000.25,
            '2026-12-09T07:00:00.000+01:00': 9500.5,
            '2026-12-09T08:00:00.000+01:00': 9900.5,
          },
        }),
      );

      const { points } = await getGeneration({
        region: 'spain',
        period: { start: '2026-12-09', end: '2026-12-09' },
        granularity: 'hour',
      });

      expect(
        points.map(({ time, total, emissionFree }) => ({ time, total, emissionFree })),
      ).toEqual([
        { time: '2026-12-09T06:00:00+01:00', total: 27000.75, emissionFree: 18000.5 },
        { time: '2026-12-09T07:00:00+01:00', total: 28301.25, emissionFree: 18800.75 },
        { time: '2026-12-09T08:00:00+01:00', total: 28900.75, emissionFree: 19000.25 },
      ]);
    });

    test('adds up the two parts of an hour of summer that come out of order, and gives the hours in order', async () => {
      respondWith(
        bodyWith({
          '1': {
            '2026-07-15T10:00:00.000+02:00': 20000.5,
            '2026-07-15T12:00:00.000+02:00': 22000.5,
            '2026-07-15T11:00:00.000+02:00': 21000.25,
            '2026-07-15T11:00:00.000+01:00': 500.5,
          },
          '2': {
            '2026-07-15T10:00:00.000+02:00': 7000.25,
            '2026-07-15T11:00:00.000+02:00': 7100.25,
            '2026-07-15T12:00:00.000+02:00': 7200.25,
          },
        }),
      );

      const { points } = await getGeneration({
        region: 'spain',
        period: { start: '2026-07-15', end: '2026-07-15' },
        granularity: 'hour',
      });

      expect(
        points.map(({ time, total, emissionFree }) => ({ time, total, emissionFree })),
      ).toEqual([
        { time: '2026-07-15T10:00:00+02:00', total: 27000.75, emissionFree: 20000.5 },
        { time: '2026-07-15T11:00:00+02:00', total: 28601, emissionFree: 21500.75 },
        { time: '2026-07-15T12:00:00+02:00', total: 29200.75, emissionFree: 22000.5 },
      ]);
    });

    test('gives 25 hours when the clock goes back, with 02:00 twice', async () => {
      const day = '2026-10-25';

      respondWith(
        bodyWith({
          '1': {
            ...hoursOf(day, 0, 2, '+02:00', 21000),
            ...hoursOf(day, 2, 23, '+01:00', 20000),
          },
          '2': { ...hoursOf(day, 0, 2, '+02:00', 7000), ...hoursOf(day, 2, 23, '+01:00', 5000) },
        }),
      );

      const { points, total, emissionFree, missing, missingHours } = await getGeneration({
        region: 'spain',
        period: { start: day, end: day },
        granularity: 'hour',
      });

      expect(points).toHaveLength(25);
      expect(points.slice(1, 5).map((point) => [point.time, point.total])).toEqual([
        ['2026-10-25T01:00:00+02:00', 28000],
        ['2026-10-25T02:00:00+02:00', 28000],
        ['2026-10-25T02:00:00+01:00', 25000],
        ['2026-10-25T03:00:00+01:00', 25000],
      ]);
      expect({ total, emissionFree }).toEqual({ total: 634000, emissionFree: 503000 });
      expect({ missing, missingHours }).toEqual({ missing: [], missingHours: [] });
    });

    test('gives 23 hours, and none missing, when the clock goes forward', async () => {
      const day = '2026-03-29';

      respondWith(
        bodyWith({
          '1': {
            ...hoursOf(day, 0, 1, '+01:00', 21000),
            ...hoursOf(day, 3, 23, '+02:00', 20000),
          },
          '2': { ...hoursOf(day, 0, 1, '+01:00', 7000), ...hoursOf(day, 3, 23, '+02:00', 5000) },
        }),
      );

      const { points, total, missing, missingHours } = await getGeneration({
        region: 'spain',
        period: { start: day, end: day },
        granularity: 'hour',
      });

      expect(points).toHaveLength(23);
      expect(total).toBe(581000);
      expect({ missing, missingHours }).toEqual({ missing: [], missingHours: [] });
    });

    test('adds up the split hour of each part of a period that crosses a month, and counts each hour once', async () => {
      const bodies = {
        'by hour from 2026-11-30 to 2026-11-30': bodyWith({
          '1': {
            '2026-11-30T00:00:00.000+02:00': 1000,
            ...hoursOf('2026-11-30', 0, 23, '+01:00', 20000),
          },
          '2': hoursOf('2026-11-30', 0, 23, '+01:00', 5000),
        }),
        'by hour from 2026-12-01 to 2026-12-01': bodyWith({
          '1': {
            '2026-12-01T00:00:00.000+02:00': 2000,
            ...hoursOf('2026-12-01', 0, 23, '+01:00', 21000),
          },
          '2': hoursOf('2026-12-01', 0, 23, '+01:00', 6000),
        }),
      };
      const urls = respondByRange(bodies);

      const { points, total, emissionFree, missingHours } = await getGeneration({
        region: 'spain',
        period: { start: '2026-11-30', end: '2026-12-01' },
        granularity: 'hour',
      });

      expect(urls.map(rangeOf).toSorted()).toEqual(Object.keys(bodies));
      expect(points).toHaveLength(48);
      expect(points[0]).toMatchObject({ time: '2026-11-30T00:00:00+01:00', total: 26000 });
      expect(points[24]).toMatchObject({ time: '2026-12-01T00:00:00+01:00', total: 29000 });
      expect({ total, emissionFree }).toEqual({ total: 1251000, emissionFree: 987000 });
      expect(missingHours).toEqual([]);
    });

    test('rounds the total of the hours once, and not after rounding each hour', async () => {
      respondWith(
        bodyWith({
          '1': {
            '2026-12-09T00:00:00.000+01:00': 20000.0004,
            '2026-12-09T01:00:00.000+01:00': 20000.0004,
          },
          '2': {
            '2026-12-09T00:00:00.000+01:00': 5000,
            '2026-12-09T01:00:00.000+01:00': 5000,
          },
        }),
      );

      const { points, total, emissionFree } = await getGeneration({
        region: 'spain',
        period: { start: '2026-12-09', end: '2026-12-09' },
        granularity: 'hour',
      });

      expect(points.map((point) => point.total)).toEqual([25000, 25000]);
      expect({ total, emissionFree }).toEqual({ total: 50000.001, emissionFree: 40000.001 });
    });

    test.each([
      ['spain', {}],
      ['mainland', { geo_trunc: 'electric_system', geo_limit: 'peninsular', geo_ids: '8741' }],
    ] as const)('asks for the generation with and without emissions of %s', async (region, geo) => {
      const requestedUrl = respondWith(
        bodyWith({
          '1': { '2026-12-15T00:00:00.000+01:00': 20000.5 },
          '2': { '2026-12-15T00:00:00.000+01:00': 5000.25 },
        }),
      );

      await getGeneration({
        region,
        period: { start: '2026-12-15', end: '2026-12-16' },
        granularity: 'hour',
      });

      const { origin, pathname, searchParams } = requestedUrl();

      expect(origin + pathname).toBe(
        'https://apidatos.ree.es/es/datos/generacion/evolucion-estructura-generacion-emisiones-asociadas',
      );
      expect(Object.fromEntries(searchParams)).toEqual({
        start_date: '2026-12-15T00:00',
        end_date: '2026-12-16T23:59',
        time_trunc: 'hour',
        ...geo,
      });
    });
  });

  test('asks for Spain without geographic parameters', async () => {
    const requestedUrl = respondWith(bodyWith({ '10296': { [januaryStart]: 23000000.5 } }));

    await getGeneration({ region: 'spain', period: january, granularity: 'month' });

    const { origin, pathname, searchParams } = requestedUrl();

    expect(origin + pathname).toBe(
      'https://apidatos.ree.es/es/datos/generacion/estructura-generacion',
    );
    expect(Object.fromEntries(searchParams)).toEqual({
      start_date: '2024-01-01T00:00',
      end_date: '2024-01-31T23:59',
      time_trunc: 'month',
    });
  });

  test.each([
    ['canary_islands', '10296', 'canarias', '8742'],
    ['madrid', '10338', 'ccaa', '13'],
  ] as const)(
    'asks for %s with its geographic parameters',
    async (region, totalId, geoLimit, geoIds) => {
      const requestedUrl = respondWith(bodyWith({ [totalId]: { [januaryStart]: 700000.5 } }));

      const { total } = await getGeneration({ region, period: january, granularity: 'month' });

      expect(Object.fromEntries(requestedUrl().searchParams)).toMatchObject({
        geo_trunc: 'electric_system',
        geo_limit: geoLimit,
        geo_ids: geoIds,
      });
      expect(total).toBe(700000.5);
    },
  );

  test('names the 17 technologies of Spain, and adds up the renewable ones and those without emissions', async () => {
    respondWith(
      bodyWith({
        '10288': { [januaryStart]: 1 },
        '10291': { [januaryStart]: 2 },
        '1458': { [januaryStart]: 3 },
        '1459': { [januaryStart]: 4 },
        '1455': { [januaryStart]: 5 },
        '10513': { [januaryStart]: 6 },
        '10292': { [januaryStart]: 7 },
        '10295': { [januaryStart]: 8 },
        '1446': { [januaryStart]: 9 },
        '10289': { [januaryStart]: 10 },
        '10290': { [januaryStart]: 11 },
        '10344': { [januaryStart]: 12 },
        '1450': { [januaryStart]: 13 },
        '1451': { [januaryStart]: 14 },
        '1454': { [januaryStart]: 15 },
        '10293': { [januaryStart]: 16 },
        '10294': { [januaryStart]: 17 },
        '10296': { [januaryStart]: 153 },
      }),
    );

    const { technologies, renewable, emissionFree, emissionFreePercentage, points } =
      await getGeneration({
        region: 'spain',
        period: january,
        granularity: 'month',
      });

    expect(technologies).toEqual({
      hydro: 1,
      wind: 2,
      solar_photovoltaic: 3,
      solar_thermal: 4,
      hydro_wind: 5,
      biofuels: 6,
      other_renewables: 7,
      renewable_waste: 8,
      nuclear: 9,
      coal: 10,
      fuel_and_gas: 11,
      internal_combustion: 12,
      gas_turbine: 13,
      steam_turbine: 14,
      combined_cycle: 15,
      cogeneration: 16,
      non_renewable_waste: 17,
    });
    expect(renewable).toBe(36);
    expect({ emissionFree, emissionFreePercentage }).toEqual({
      emissionFree: 45,
      emissionFreePercentage: 29.4,
    });
    expect(points).toMatchObject([{ emissionFree: 45, emissionFreePercentage: 29.4 }]);
  });

  test('names the 17 technologies of an autonomous community, and adds up the renewable ones and those without emissions', async () => {
    respondWith(
      bodyWith({
        '10330': { [januaryStart]: 1 },
        '10333': { [januaryStart]: 2 },
        '1707': { [januaryStart]: 3 },
        '1708': { [januaryStart]: 4 },
        '1704': { [januaryStart]: 5 },
        '10514': { [januaryStart]: 6 },
        '10334': { [januaryStart]: 7 },
        '10337': { [januaryStart]: 8 },
        '1695': { [januaryStart]: 9 },
        '10331': { [januaryStart]: 10 },
        '10332': { [januaryStart]: 11 },
        '10345': { [januaryStart]: 12 },
        '1699': { [januaryStart]: 13 },
        '1700': { [januaryStart]: 14 },
        '1703': { [januaryStart]: 15 },
        '10335': { [januaryStart]: 16 },
        '10336': { [januaryStart]: 17 },
        '10338': { [januaryStart]: 153 },
      }),
    );

    const { technologies, renewable, emissionFree, emissionFreePercentage, points } =
      await getGeneration({
        region: 'andalusia',
        period: january,
        granularity: 'month',
      });

    expect(technologies).toEqual({
      hydro: 1,
      wind: 2,
      solar_photovoltaic: 3,
      solar_thermal: 4,
      hydro_wind: 5,
      biofuels: 6,
      other_renewables: 7,
      renewable_waste: 8,
      nuclear: 9,
      coal: 10,
      fuel_and_gas: 11,
      internal_combustion: 12,
      gas_turbine: 13,
      steam_turbine: 14,
      combined_cycle: 15,
      cogeneration: 16,
      non_renewable_waste: 17,
    });
    expect(renewable).toBe(36);
    expect({ emissionFree, emissionFreePercentage }).toEqual({
      emissionFree: 45,
      emissionFreePercentage: 29.4,
    });
    expect(points).toMatchObject([{ emissionFree: 45, emissionFreePercentage: 29.4 }]);
  });

  test('does not count the non-renewable waste of a community that REData labels as renewable', async () => {
    respondWith({
      included: [
        {
          id: '10337',
          attributes: {
            type: 'Renovable',
            values: [{ value: 5000.5, datetime: januaryStart }],
          },
        },
        {
          id: '10336',
          attributes: {
            type: 'Renovable',
            values: [{ value: 7000.25, datetime: januaryStart }],
          },
        },
        {
          id: '10338',
          attributes: {
            type: 'total',
            values: [{ value: 12000.75, datetime: januaryStart }],
          },
        },
      ],
    });

    const { renewable, renewablePercentage } = await getGeneration({
      region: 'madrid',
      period: january,
      granularity: 'month',
    });

    expect(renewable).toBe(5000.5);
    expect(renewablePercentage).toBe(41.7);
  });

  test('leaves out the days that REData adds after the end in only some technologies', async () => {
    respondWith(
      bodyWith({
        '1458': {
          '2026-10-14T00:00:00.000+02:00': 110000.5,
          '2026-10-15T00:00:00.000+02:00': 120000.25,
          '2026-10-16T00:00:00.000+02:00': 130000.5,
          '2026-10-17T00:00:00.000+02:00': 140000.5,
        },
        '10296': {
          '2026-10-14T00:00:00.000+02:00': 700000.5,
          '2026-10-15T00:00:00.000+02:00': 710000.25,
        },
      }),
    );

    const { points, total, technologies, missing } = await getGeneration({
      region: 'spain',
      period: { start: '2026-10-14', end: '2026-10-15' },
      granularity: 'day',
    });

    expect(points.map(({ time }) => time)).toEqual([
      '2026-10-14T00:00:00+02:00',
      '2026-10-15T00:00:00+02:00',
    ]);
    expect(total).toBe(1410000.75);
    expect(technologies).toEqual({ solar_photovoltaic: 230000.75 });
    expect(missing).toEqual([]);
  });

  test('asks for each of five years on its own, and joins them in order', async () => {
    const requestedRanges = respondInOrderWith(
      yearWith(2018, 49570.5, 260974.5),
      yearWith(2019, 54238.25, 260828.25),
      yearWith(2020, 54899.5, 251398.5),
      yearWith(2021, 60526.25, 259905.25),
      yearWith(2022, 61176.5, 276315.5),
    );

    const { points, total, technologies, missing } = await getGeneration({
      region: 'spain',
      period: { start: '2018-01-01', end: '2022-12-31' },
      granularity: 'year',
    });

    expect(requestedRanges()).toEqual([
      '2018-01-01T00:00 to 2018-12-31T23:59 by year',
      '2019-01-01T00:00 to 2019-12-31T23:59 by year',
      '2020-01-01T00:00 to 2020-12-31T23:59 by year',
      '2021-01-01T00:00 to 2021-12-31T23:59 by year',
      '2022-01-01T00:00 to 2022-12-31T23:59 by year',
    ]);
    expect(points.map((point) => [point.time, point.total])).toEqual([
      ['2018-01-01T00:00:00+01:00', 260974.5],
      ['2019-01-01T00:00:00+01:00', 260828.25],
      ['2020-01-01T00:00:00+01:00', 251398.5],
      ['2021-01-01T00:00:00+01:00', 259905.25],
      ['2022-01-01T00:00:00+01:00', 276315.5],
    ]);
    expect(total).toBe(1309422);
    expect(technologies).toEqual({ wind: 280411 });
    expect(missing).toEqual([]);
  });

  test('asks for the five years at once, without waiting for any answer', async () => {
    const { promise: held, resolve: release } = Promise.withResolvers<void>();
    const body = yearWith(2018, 49570.5, 260974.5);

    const fetch = spyOn(globalThis, 'fetch').mockImplementation(
      Object.assign(
        async () => {
          await held;

          return Response.json(body);
        },
        { preconnect: () => {} },
      ),
    );

    const answer = getGeneration({
      region: 'spain',
      period: { start: '2018-01-01', end: '2022-12-31' },
      granularity: 'year',
    });
    const requestsBeforeAnyAnswer = fetch.mock.calls.length;

    release();
    await answer;

    expect(requestsBeforeAnyAnswer).toBe(5);
  });

  test('asks which of the last days are whole without waiting for the generation by month', async () => {
    const { promise: held, resolve: release } = Promise.withResolvers<void>();
    const requestedRanges: string[] = [];

    spyOn(globalThis, 'fetch').mockImplementation(
      Object.assign(
        async (input: string | URL | Request) => {
          requestedRanges.push(rangeOf(new URL(input instanceof Request ? input.url : input)));
          await held;

          return Response.json(
            bodyWith({ '10296': { '2026-12-01T00:00:00.000+01:00': 19303785.27 } }),
          );
        },
        { preconnect: () => {} },
      ),
    );

    const answer = getGeneration({
      region: 'spain',
      period: { start: '2026-12-01', end: '2026-12-23' },
      granularity: 'month',
    });
    const rangesBeforeAnyAnswer = [...requestedRanges];

    release();
    await answer;

    expect(rangesBeforeAnyAnswer.toSorted()).toEqual([
      'by day from 2026-12-13 to 2026-12-23',
      'by month from 2026-12-01 to 2026-12-23',
    ]);
    expect(requestedRanges).toEqual(rangesBeforeAnyAnswer);
  });

  test('splits 24 months of a community at the start of each year', async () => {
    const requestedRanges = respondInOrderWith(
      bodyWith({ '10338': { '2022-07-01T00:00:00.000+02:00': 7 } }),
      bodyWith({ '10338': { '2023-01-01T00:00:00.000+01:00': 1 } }),
      bodyWith({ '10338': { '2024-06-01T00:00:00.000+02:00': 6 } }),
    );

    const { points } = await getGeneration({
      region: 'madrid',
      period: { start: '2022-07-01', end: '2024-06-30' },
      granularity: 'month',
    });

    expect(requestedRanges()).toEqual([
      '2022-07-01T00:00 to 2022-12-31T23:59 by month',
      '2023-01-01T00:00 to 2023-12-31T23:59 by month',
      '2024-01-01T00:00 to 2024-06-30T23:59 by month',
    ]);
    expect(points.map(({ total }) => total)).toEqual([7, 1, 6]);
  });

  test('splits a period by day that crosses 1 January, and counts each day once', async () => {
    const daysWithSomeNotAskedFor = bodyWith({
      '10296': {
        '2023-12-31T00:00:00.000+01:00': 566000.5,
        '2024-01-01T00:00:00.000+01:00': 554000.25,
      },
    });
    const requestedRanges = respondInOrderWith(daysWithSomeNotAskedFor, daysWithSomeNotAskedFor);

    const { points, total } = await getGeneration({
      region: 'spain',
      period: { start: '2023-12-31', end: '2024-01-01' },
      granularity: 'day',
    });

    expect(requestedRanges()).toEqual([
      '2023-12-31T00:00 to 2023-12-31T23:59 by day',
      '2024-01-01T00:00 to 2024-01-01T23:59 by day',
    ]);
    expect(points.map((point) => point.total)).toEqual([566000.5, 554000.25]);
    expect(total).toBe(1120000.75);
  });

  test('adds up each technology of the quarters of a year of Spain, also when one quarter lacks it', async () => {
    const start = '2024-01-01T00:00:00.000+01:00';
    const bodies = {
      'by year from 2024-01-01 to 2024-03-31': bodyWith({
        '10291': { [start]: 20000.25 },
        '10289': { [start]: 1000.5 },
        '10296': { [start]: 60000.75 },
      }),
      'by year from 2024-04-01 to 2024-06-30': bodyWith({
        '10291': { [start]: 12000.5 },
        '10296': { [start]: 58000.5 },
      }),
      'by year from 2024-07-01 to 2024-09-30': bodyWith({
        '10291': { [start]: 11000.25 },
        '10289': { [start]: 500.25 },
        '10296': { [start]: 65000.25 },
      }),
      'by year from 2024-10-01 to 2024-12-31': bodyWith({
        '10291': { [start]: 18000.5 },
        '10296': { [start]: 61000.5 },
      }),
    };
    const urls = respondByRange(bodies);

    const { points, missing } = await getGeneration({
      region: 'spain',
      period: { start: '2024-01-01', end: '2024-12-31' },
      granularity: 'year',
    });

    expect(urls.map(rangeOf).toSorted()).toEqual(Object.keys(bodies));
    expect(points).toEqual([
      {
        time: '2024-01-01T00:00:00+01:00',
        total: 244002,
        renewable: 61001.5,
        renewablePercentage: 25,
        emissionFree: 61001.5,
        emissionFreePercentage: 25,
        technologies: { wind: 61001.5, coal: 1500.75 },
      },
    ]);
    expect(missing).toEqual([]);
  });

  test('rounds the total of two years once, and not the figure of each year before', async () => {
    const quarterOf2023 = yearWith(2023, 200000.0309, 200000.0309);
    const quarterOf2024 = yearWith(2024, 200000.0309, 200000.0309);

    respondByRange({
      'by year from 2023-01-01 to 2023-03-31': quarterOf2023,
      'by year from 2023-04-01 to 2023-06-30': quarterOf2023,
      'by year from 2023-07-01 to 2023-09-30': quarterOf2023,
      'by year from 2023-10-01 to 2023-12-31': quarterOf2023,
      'by year from 2024-01-01 to 2024-03-31': quarterOf2024,
      'by year from 2024-04-01 to 2024-06-30': quarterOf2024,
      'by year from 2024-07-01 to 2024-09-30': quarterOf2024,
      'by year from 2024-10-01 to 2024-12-31': quarterOf2024,
    });

    const { total, technologies, points } = await getGeneration({
      region: 'spain',
      period: { start: '2023-01-01', end: '2024-12-31' },
      granularity: 'year',
    });

    expect(total).toBe(1600000.247);
    expect(technologies).toEqual({ wind: 1600000.247 });
    expect(points.map((point) => point.total)).toEqual([800000.124, 800000.124]);
  });

  test('asks for the months of last year when a community has it by year', async () => {
    respondWith(bodyWith({ '10338': { '2024-01-01T00:00:00.000+01:00': 1500000.5 } }));
    respondWith(bodyWith({ '10338': { '2025-01-01T00:00:00.000+01:00': 1300000.5 } }));
    respondWith(bodyWith({ '10338': {} }));

    const requestedUrl = respondWith(
      bodyWith({ '10338': { '2025-01-01T00:00:00.000+01:00': 110000.5 } }),
    );

    await getGeneration({
      region: 'madrid',
      period: { start: '2024-01-01', end: '2026-12-31' },
      granularity: 'year',
    });

    const { pathname, searchParams } = requestedUrl();

    expect(pathname).toBe('/es/datos/generacion/estructura-generacion');
    expect(Object.fromEntries(searchParams)).toEqual({
      start_date: '2025-01-01T00:00',
      end_date: '2025-12-31T23:59',
      time_trunc: 'month',
      geo_trunc: 'electric_system',
      geo_limit: 'ccaa',
      geo_ids: '13',
    });
  });
});
