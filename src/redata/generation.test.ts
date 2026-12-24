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

import { getGeneration } from './index.ts';

// REData body with several indicators, each one from its values by `datetime`.
const bodyWith = (indicators: Readonly<Record<string, Readonly<Record<string, number>>>>) => ({
  included: Object.entries(indicators).map(([id, values]) => ({
    id,
    attributes: {
      values: Object.entries(values).map(([datetime, value]) => ({ value, datetime })),
    },
  })),
});

// Answers the next request, and returns a function that reads the URL of the last one.
const respondWith = (body: unknown) => {
  const fetch = spyOn(globalThis, 'fetch').mockResolvedValueOnce(Response.json(body));

  return () => {
    const [input] = fetch.mock.lastCall ?? [];

    return input instanceof URL ? input : new URL('about:blank');
  };
};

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

  test('names the 17 technologies of Spain, and adds up the renewable ones', async () => {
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

    const { technologies, renewable } = await getGeneration({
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
  });

  test('names the 16 technologies of an autonomous community, and adds up the renewable ones', async () => {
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
        '10345': { [januaryStart]: 11 },
        '1699': { [januaryStart]: 12 },
        '1700': { [januaryStart]: 13 },
        '1703': { [januaryStart]: 14 },
        '10335': { [januaryStart]: 15 },
        '10336': { [januaryStart]: 16 },
        '10338': { [januaryStart]: 136 },
      }),
    );

    const { technologies, renewable } = await getGeneration({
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
      internal_combustion: 11,
      gas_turbine: 12,
      steam_turbine: 13,
      combined_cycle: 14,
      cogeneration: 15,
      non_renewable_waste: 16,
    });
    expect(renewable).toBe(36);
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

  test('asks for the months of last year when a community has it by year', async () => {
    respondWith(bodyWith({ '10338': { '2025-01-01T00:00:00.000+01:00': 1300000.5 } }));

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
