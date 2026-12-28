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

import { Client, InMemoryTransport } from '@modelcontextprotocol/client';
import type { CallToolResult } from '@modelcontextprotocol/client';

import { emissionsSchema } from '../../redata/index.ts';
import { createServer } from '../../server.ts';

const bodyWith = (
  indicators: Readonly<Record<string, Readonly<Record<string, number>>>>,
  lastUpdate?: string,
) => ({
  included: Object.entries(indicators).map(([id, values]) => ({
    id,
    attributes: {
      'last-update': lastUpdate,
      values: Object.entries(values).map(([datetime, value]) => ({ value, datetime })),
    },
  })),
});

const names: Readonly<Record<string, string>> = {
  '/es/datos/generacion/no-renovables-detalle-emisiones-CO2': 'emissions',
  '/es/datos/generacion/estructura-generacion': 'generation',
};

const respondWith = (bodies: Readonly<Record<string, unknown>>) =>
  spyOn(globalThis, 'fetch').mockImplementation(
    Object.assign(
      async (input: string | URL | Request) => {
        const url = new URL(input instanceof Request ? input.url : input);
        const widget = `${names[url.pathname]} by ${url.searchParams.get('time_trunc')}`;
        const start = url.searchParams.get('start_date')?.slice(0, 10);
        const body = bodies[`${widget} from ${start}`] ?? bodies[widget];

        if (body === undefined) {
          throw new Error(`Unexpected request to ${url.href}.`);
        }

        return body instanceof Response ? body.clone() : Response.json(body);
      },
      { preconnect: () => {} },
    ),
  );

const dayInMilliseconds = 86_400_000;

const eachDay = (start: string, end: string, value: number) => {
  const first = Date.parse(start);
  const length = (Date.parse(end) - first) / dayInMilliseconds + 1;

  return Object.fromEntries(
    Array.from({ length }, (_, index) => {
      const day = new Date(first + index * dayInMilliseconds).toISOString().slice(0, 10);
      const offset = day <= '2026-10-25' ? '+02:00' : '+01:00';

      return [`${day}T00:00:00.000${offset}`, value];
    }),
  );
};

const emissionsUntil = (lastDay: string, lastDayOfEngines: string) =>
  bodyWith({
    '10357': eachDay('2026-10-25', lastDayOfEngines, 3600.5),
    '1587': eachDay('2026-10-25', lastDay, 7000.5),
    'tCO2 eq.': {
      ...eachDay('2026-10-25', lastDay, 7000.5),
      ...eachDay('2026-10-25', lastDayOfEngines, 10601),
    },
  });

const generationUntil = (lastDay: string) =>
  bodyWith({
    '10344': eachDay('2026-10-25', lastDay, 5400.5),
    '1454': eachDay('2026-10-25', lastDay, 12000.5),
    '10296': eachDay('2026-10-25', lastDay, 25000.5),
  });

const noData = () =>
  Response.json(
    { errors: [{ status: '502', description: 'No hay datos para los filtros seleccionados.' }] },
    { status: 502 },
  );

const textOf = ({ content }: CallToolResult) =>
  content.map((block) => (block.type === 'text' ? block.text : '')).join('\n');

const year2025 = '2025-01-01T00:00:00.000+01:00';

const spainIn2025 = {
  'emissions by year': noData(),
  'generation by year': noData(),
  'emissions by year from 2025-01-01': bodyWith({
    '10315': { [year2025]: 1361145.0429999982 },
    '10316': { [year2025]: 0.001 },
    '10357': { [year2025]: 1731191.9869999997 },
    '1583': { [year2025]: 736957.537 },
    '1584': { [year2025]: 1744181.146 },
    '1587': { [year2025]: 17919820.638 },
    '10317': { [year2025]: 5676062.6860000035 },
    '10318': { [year2025]: 255116.38299999997 },
    'tCO2 eq.': { [year2025]: 29424475.421000004 },
    MWh: { [year2025]: 0.10770502812428909 },
  }),
  'generation by year from 2025-01-01': bodyWith({
    '1446': { [year2025]: 51846903.119 },
    '10289': { [year2025]: 1413502.2539999 },
    '1454': { [year2025]: 45734121.735 },
    '10296': { [year2025]: 273195002.437999 },
  }),
};

const answerForSpainIn2025 = {
  region: 'spain',
  period: { start: '2025-01-01', end: '2025-12-31' },
  granularity: 'year',
  unit: 'tCO2 eq.',
  intensityUnit: 'tCO2 eq./MWh',
  total: 29424475.421,
  intensity: 0.1077,
  technologies: {
    coal: { emissions: 1361145.043, percentage: 4.6 },
    fuel_and_gas: { emissions: 0.001, percentage: 0 },
    internal_combustion: { emissions: 1731191.987, percentage: 5.9 },
    gas_turbine: { emissions: 736957.537, percentage: 2.5 },
    steam_turbine: { emissions: 1744181.146, percentage: 5.9 },
    combined_cycle: { emissions: 17919820.638, percentage: 60.9 },
    cogeneration: { emissions: 5676062.686, percentage: 19.3 },
    non_renewable_waste: { emissions: 255116.383, percentage: 0.9 },
  },
  points: [
    {
      time: '2025-01-01T00:00:00+01:00',
      total: 29424475.421,
      intensity: 0.1077,
      technologies: {
        coal: 1361145.043,
        fuel_and_gas: 0.001,
        internal_combustion: 1731191.987,
        gas_turbine: 736957.537,
        steam_turbine: 1744181.146,
        combined_cycle: 17919820.638,
        cogeneration: 5676062.686,
        non_renewable_waste: 255116.383,
      },
    },
  ],
  missing: [],
};

describe('get_emissions', () => {
  const client = new Client({ name: 'test', version: '1.0.0' });

  const getEmissions = async (args: Readonly<Record<string, unknown>>) =>
    client.callTool({ name: 'get_emissions', arguments: args });

  const findTool = async () => {
    const { tools } = await client.listTools();

    return tools.find(({ name }) => name === 'get_emissions');
  };

  beforeEach(async () => {
    setSystemTime(new Date('2026-12-24T12:00:00+01:00'));

    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();

    await createServer().connect(serverTransport);
    await client.connect(clientTransport);
  });

  afterEach(async () => {
    await client.close();
    mock.restore();
    setSystemTime();
  });

  test('returns the emissions of Spain in a year, with each technology and the intensity', async () => {
    respondWith(spainIn2025);

    const result = await getEmissions({
      period: { start: '2025-01-01', end: '2025-12-31' },
      granularity: 'year',
    });

    expect(result.structuredContent).toEqual(answerForSpainIn2025);
  });

  test('gives the same answer as text', async () => {
    respondWith(spainIn2025);

    const result = await getEmissions({
      period: { start: '2025-01-01', end: '2025-12-31' },
      granularity: 'year',
    });

    expect(JSON.parse(textOf(result))).toEqual(answerForSpainIn2025);
  });

  test('divides all the emissions by all the generation, instead of averaging the points', async () => {
    respondWith({
      'emissions by month': bodyWith({
        '1587': { '2024-01-01T00:00:00.000+01:00': 100, '2024-02-01T00:00:00.000+01:00': 100 },
        'tCO2 eq.': {
          '2024-01-01T00:00:00.000+01:00': 100,
          '2024-02-01T00:00:00.000+01:00': 100,
        },
      }),
      'generation by month': bodyWith({
        '10296': { '2024-01-01T00:00:00.000+01:00': 1000, '2024-02-01T00:00:00.000+01:00': 250 },
      }),
    });

    const result = await getEmissions({
      period: { start: '2024-01-01', end: '2024-02-29' },
      granularity: 'month',
    });

    expect(result.structuredContent).toMatchObject({
      total: 200,
      intensity: 0.16,
      points: [
        { total: 100, intensity: 0.1 },
        { total: 100, intensity: 0.4 },
      ],
    });
  });

  test('calculates the intensity from the emissions and the generation, not from the emission factor of REData', async () => {
    const january = '2026-01-01T00:00:00.000+01:00';

    respondWith({
      'emissions by month': bodyWith({
        'tCO2 eq.': { [january]: 155802 },
        MWh: { [january]: 0.8247 },
      }),
      'generation by month': bodyWith({ '10296': { [january]: 362525 } }),
    });

    const result = await getEmissions({
      region: 'balearic_islands',
      period: { start: '2026-01-01', end: '2026-01-31' },
      granularity: 'month',
    });

    expect(result.structuredContent).toMatchObject({
      intensity: 0.4298,
      points: [{ intensity: 0.4298 }],
    });
  });

  test('leaves out the intensity of a point with no generation, and that point from the intensity of the period', async () => {
    respondWith({
      'emissions by day': bodyWith({
        'tCO2 eq.': {
          '2024-03-01T00:00:00.000+01:00': 100.5,
          '2024-03-02T00:00:00.000+01:00': 200,
          '2024-03-03T00:00:00.000+01:00': 0,
        },
      }),
      'generation by day': bodyWith({
        '10296': { '2024-03-02T00:00:00.000+01:00': 500, '2024-03-03T00:00:00.000+01:00': 0 },
      }),
    });

    const result = await getEmissions({
      region: 'melilla',
      period: { start: '2024-03-01', end: '2024-03-03' },
      granularity: 'day',
    });

    expect(result.structuredContent).toMatchObject({ total: 300.5, intensity: 0.4 });
    expect(result.structuredContent).toHaveProperty('points', [
      { time: '2024-03-01T00:00:00+01:00', total: 100.5, technologies: {} },
      { time: '2024-03-02T00:00:00+01:00', total: 200, intensity: 0.4, technologies: {} },
      { time: '2024-03-03T00:00:00+01:00', total: 0, technologies: {} },
    ]);
  });

  test('leaves out the intensity of a period with no generation, and gives percentages of 0 with no emissions', async () => {
    const day = '2024-03-01T00:00:00.000+01:00';

    respondWith({
      'emissions by day': bodyWith({ '10357': { [day]: 0 }, 'tCO2 eq.': { [day]: 0 } }),
      'generation by day': bodyWith({ '10296': { [day]: 0 } }),
    });

    const result = await getEmissions({
      region: 'ceuta',
      period: { start: '2024-03-01', end: '2024-03-01' },
      granularity: 'day',
    });

    expect(result.structuredContent).toMatchObject({
      total: 0,
      technologies: { internal_combustion: { emissions: 0, percentage: 0 } },
    });
    expect(result.structuredContent).not.toHaveProperty('intensity');
  });

  describe('by day', () => {
    const day = '2024-03-01T00:00:00.000+01:00';
    const time = '2024-03-01T00:00:00+01:00';

    beforeEach(() => {
      respondWith({
        'emissions by day': bodyWith({ '1587': { [day]: 90 }, 'tCO2 eq.': { [day]: 90 } }),
        'generation by day': bodyWith({ '1454': { [day]: 240 }, '10296': { [day]: 900 } }),
      });
    });

    test('gives the technologies of each point when there are 31', async () => {
      const result = await getEmissions({
        period: { start: '2024-03-01', end: '2024-03-31' },
        granularity: 'day',
      });

      expect(result.structuredContent).toHaveProperty('points', [
        { time, total: 90, intensity: 0.1, technologies: { combined_cycle: 90 } },
      ]);
    });

    test('gives only the technologies of the whole period when there are 32', async () => {
      const result = await getEmissions({
        period: { start: '2024-03-01', end: '2024-04-01' },
        granularity: 'day',
      });

      expect(result.structuredContent).toMatchObject({
        technologies: { combined_cycle: { emissions: 90, percentage: 100 } },
      });
      expect(result.structuredContent).toHaveProperty('points', [
        { time, total: 90, intensity: 0.1 },
      ]);
    });
  });

  test('lists as missing a technology that generated and has no emissions, and marks its days as partial', async () => {
    respondWith({
      'emissions by day': bodyWith({
        '10357': { '2026-11-26T00:00:00.000+01:00': 4000 },
        '1587': {
          '2026-11-26T00:00:00.000+01:00': 6000,
          '2026-11-27T00:00:00.000+01:00': 6000,
          '2026-11-28T00:00:00.000+01:00': 5000,
        },
        'tCO2 eq.': {
          '2026-11-26T00:00:00.000+01:00': 10000,
          '2026-11-27T00:00:00.000+01:00': 6000,
          '2026-11-28T00:00:00.000+01:00': 5000,
        },
      }),
      'generation by day': bodyWith({
        '10344': {
          '2026-11-26T00:00:00.000+01:00': 6000,
          '2026-11-27T00:00:00.000+01:00': 7000,
          '2026-11-28T00:00:00.000+01:00': 6500,
        },
        '10296': {
          '2026-11-26T00:00:00.000+01:00': 20000,
          '2026-11-27T00:00:00.000+01:00': 20000,
          '2026-11-28T00:00:00.000+01:00': 20000,
        },
      }),
    });

    const result = await getEmissions({
      region: 'canary_islands',
      period: { start: '2026-11-26', end: '2026-11-28' },
      granularity: 'day',
    });

    expect(result.structuredContent).toMatchObject({ total: 21000, intensity: 0.35 });
    expect(result.structuredContent).toHaveProperty('points', [
      {
        time: '2026-11-26T00:00:00+01:00',
        total: 10000,
        intensity: 0.5,
        technologies: { internal_combustion: 4000, combined_cycle: 6000 },
      },
      {
        time: '2026-11-27T00:00:00+01:00',
        total: 6000,
        intensity: 0.3,
        technologies: { combined_cycle: 6000 },
        partial: true,
      },
      {
        time: '2026-11-28T00:00:00+01:00',
        total: 5000,
        intensity: 0.25,
        technologies: { combined_cycle: 5000 },
        partial: true,
      },
    ]);
    expect(result.structuredContent).toHaveProperty('missing', [
      { technology: 'internal_combustion', start: '2026-11-27', end: '2026-11-28' },
    ]);
  });

  test('does not list as missing a technology that generated nothing or consumed electricity', async () => {
    const day = '2024-03-01T00:00:00.000+01:00';

    respondWith({
      'emissions by day': bodyWith({ '1587': { [day]: 90 }, 'tCO2 eq.': { [day]: 90 } }),
      'generation by day': bodyWith({
        '10290': { [day]: -41.79 },
        '1450': { [day]: 0 },
        '1454': { [day]: 240 },
        '10296': { [day]: 900 },
      }),
    });

    const result = await getEmissions({
      period: { start: '2024-03-01', end: '2024-03-01' },
      granularity: 'day',
    });

    expect(result.structuredContent).toHaveProperty('missing', []);
    expect(result.structuredContent).not.toHaveProperty('points[0].partial');
  });

  test('leaves out a day with generation and no emissions, and lists it as missing for all the technologies', async () => {
    respondWith({
      'emissions by day': bodyWith({
        '1584': { '2026-12-01T00:00:00.000+01:00': 30, '2026-12-03T00:00:00.000+01:00': 50 },
        'tCO2 eq.': { '2026-12-01T00:00:00.000+01:00': 30, '2026-12-03T00:00:00.000+01:00': 50 },
      }),
      'generation by day': bodyWith({
        '10344': {
          '2026-12-01T00:00:00.000+01:00': 10,
          '2026-12-02T00:00:00.000+01:00': 10,
          '2026-12-03T00:00:00.000+01:00': 10,
        },
        '1450': { '2026-12-01T00:00:00.000+01:00': 5 },
        '10296': {
          '2026-12-01T00:00:00.000+01:00': 100,
          '2026-12-02T00:00:00.000+01:00': 1000,
          '2026-12-03T00:00:00.000+01:00': 100,
        },
      }),
    });

    const result = await getEmissions({
      region: 'balearic_islands',
      period: { start: '2026-12-01', end: '2026-12-03' },
      granularity: 'day',
    });

    expect(result.structuredContent).toMatchObject({
      total: 80,
      intensity: 0.4,
      points: [
        { time: '2026-12-01T00:00:00+01:00', partial: true },
        { time: '2026-12-03T00:00:00+01:00', partial: true },
      ],
    });
    expect(result.structuredContent).toHaveProperty('missing', [
      { technology: 'internal_combustion', start: '2026-12-01', end: '2026-12-01' },
      { technology: 'gas_turbine', start: '2026-12-01', end: '2026-12-01' },
      { technology: 'all', start: '2026-12-02', end: '2026-12-02' },
      { technology: 'internal_combustion', start: '2026-12-03', end: '2026-12-03' },
    ]);
  });

  test('joins the days not published yet with those still to come', async () => {
    respondWith({
      'emissions by day': bodyWith({ 'tCO2 eq.': { '2026-12-23T00:00:00.000+01:00': 90 } }),
      'generation by day': bodyWith({ '10296': { '2026-12-23T00:00:00.000+01:00': 900 } }),
    });

    const result = await getEmissions({
      period: { start: '2026-12-23', end: '2026-12-31' },
      granularity: 'day',
    });

    expect(result.structuredContent).toHaveProperty('missing', [
      { technology: 'all', start: '2026-12-24', end: '2026-12-31' },
    ]);
    expect(result.structuredContent).not.toHaveProperty('points[0].partial');
  });

  describe('by month or year, when the last days are not published yet', () => {
    const november = '2026-11-01T00:00:00.000+01:00';
    const december = '2026-12-01T00:00:00.000+01:00';

    const canaryIslandsByMonth = {
      'emissions by month': bodyWith({
        '10357': { [november]: 94335.272 },
        '1583': { [november]: 39434.161, [december]: 19968.909 },
        '1584': { [november]: 86713.387, [december]: 82933 },
        '1587': { [november]: 217845.578, [december]: 144634.845 },
        'tCO2 eq.': { [november]: 438328.39800000004, [december]: 247536.75400000002 },
      }),
      'generation by month': bodyWith({
        '10344': { [november]: 161440.806, [december]: 115642.75 },
        '1450': { [november]: 35209.074, [december]: 17829.384 },
        '1451': { [november]: 96348.21, [december]: 92147.776 },
        '1454': { [november]: 363075.964, [december]: 241058.076 },
        '10296': { [november]: 762393.764, [december]: 573076.455 },
      }),
    };

    test('marks as partial the months with days that a technology lacks, and says which days', async () => {
      respondWith({
        ...canaryIslandsByMonth,
        'emissions by day': emissionsUntil('2026-12-23', '2026-11-26'),
        'generation by day': generationUntil('2026-12-24'),
      });

      const result = await getEmissions({
        region: 'canary_islands',
        period: { start: '2026-11-01', end: '2026-12-24' },
        granularity: 'month',
      });

      expect(result.structuredContent).toEqual({
        region: 'canary_islands',
        period: { start: '2026-11-01', end: '2026-12-24' },
        granularity: 'month',
        unit: 'tCO2 eq.',
        intensityUnit: 'tCO2 eq./MWh',
        total: 685865.152,
        intensity: 0.5136,
        technologies: {
          internal_combustion: { emissions: 94335.272, percentage: 13.8 },
          gas_turbine: { emissions: 59403.07, percentage: 8.7 },
          steam_turbine: { emissions: 169646.387, percentage: 24.7 },
          combined_cycle: { emissions: 362480.423, percentage: 52.9 },
        },
        points: [
          {
            time: '2026-11-01T00:00:00+01:00',
            total: 438328.398,
            intensity: 0.5749,
            technologies: {
              internal_combustion: 94335.272,
              gas_turbine: 39434.161,
              steam_turbine: 86713.387,
              combined_cycle: 217845.578,
            },
            partial: true,
          },
          {
            time: '2026-12-01T00:00:00+01:00',
            total: 247536.754,
            intensity: 0.4319,
            technologies: {
              gas_turbine: 19968.909,
              steam_turbine: 82933,
              combined_cycle: 144634.845,
            },
            partial: true,
          },
        ],
        missing: [
          { technology: 'internal_combustion', start: '2026-11-27', end: '2026-12-23' },
          { technology: 'all', start: '2026-12-24', end: '2026-12-24' },
        ],
      });
    });

    test('marks the current year as partial, and not the one before', async () => {
      const values = { '2025-01-01T00:00:00.000+01:00': 700, '2026-01-01T00:00:00.000+01:00': 600 };

      respondWith({
        'emissions by year': bodyWith({ '10357': values, 'tCO2 eq.': values }),
        'generation by year': bodyWith({ '10344': values, '10296': values }),
        'emissions by day': emissionsUntil('2026-11-26', '2026-11-26'),
        'generation by day': generationUntil('2026-12-24'),
      });

      const result = await getEmissions({
        region: 'ceuta',
        period: { start: '2025-01-01', end: '2026-12-31' },
        granularity: 'year',
      });

      expect(result.structuredContent).toMatchObject({
        points: [
          { time: '2025-01-01T00:00:00+01:00' },
          { time: '2026-01-01T00:00:00+01:00', partial: true },
        ],
        missing: [{ technology: 'all', start: '2026-11-27', end: '2026-12-31' }],
      });
      expect(result.structuredContent).not.toHaveProperty('points[0].partial');
    });

    test('marks December as partial on 5 January, when it has ended but is not published whole', async () => {
      setSystemTime(new Date('2027-01-05T12:00:00+01:00'));
      respondWith({
        ...canaryIslandsByMonth,
        'emissions by day': emissionsUntil('2027-01-04', '2026-12-08'),
        'generation by day': generationUntil('2027-01-05'),
      });

      const result = await getEmissions({
        region: 'canary_islands',
        period: { start: '2026-11-01', end: '2026-12-31' },
        granularity: 'month',
      });

      expect(result.structuredContent).toMatchObject({
        points: [
          { time: '2026-11-01T00:00:00+01:00' },
          { time: '2026-12-01T00:00:00+01:00', partial: true },
        ],
        missing: [{ technology: 'internal_combustion', start: '2026-12-09', end: '2026-12-31' }],
      });
      expect(result.structuredContent).not.toHaveProperty('points[0].partial');
    });

    test('does not mark a recent month once all its days are published', async () => {
      const october = '2026-10-01T00:00:00.000+02:00';

      respondWith({
        'emissions by month': bodyWith({
          '10357': { [october]: 90000 },
          'tCO2 eq.': { [october]: 90000 },
        }),
        'generation by month': bodyWith({
          '10344': { [october]: 160000 },
          '10296': { [october]: 760000 },
        }),
        'emissions by day': emissionsUntil('2026-12-23', '2026-11-26'),
        'generation by day': generationUntil('2026-12-24'),
      });

      const result = await getEmissions({
        region: 'canary_islands',
        period: { start: '2026-10-01', end: '2026-10-31' },
        granularity: 'month',
      });

      expect(result.structuredContent).toMatchObject({ total: 90000, missing: [] });
      expect(result.structuredContent).not.toHaveProperty('points[0].partial');
    });

    test('gives the figure of a technology in the month, and lists its days with no daily figure as missing', async () => {
      respondWith({
        'emissions by month': bodyWith({
          '10315': { [december]: 20000 },
          '1587': { [december]: 80000 },
          'tCO2 eq.': { [december]: 100000 },
        }),
        'generation by month': bodyWith({
          '10289': { [december]: 21000 },
          '1454': { [december]: 210000 },
          '10296': { [december]: 1000000 },
        }),
        'emissions by day': bodyWith({
          '1587': eachDay('2026-10-25', '2026-12-24', 4000),
          'tCO2 eq.': eachDay('2026-10-25', '2026-12-24', 5000),
        }),
        'generation by day': bodyWith({
          '10289': eachDay('2026-10-25', '2026-12-24', 1050),
          '1454': eachDay('2026-10-25', '2026-12-24', 10500),
          '10296': eachDay('2026-10-25', '2026-12-24', 50000),
        }),
      });

      const result = await getEmissions({
        period: { start: '2026-12-01', end: '2026-12-24' },
        granularity: 'month',
      });

      expect(result.structuredContent).toMatchObject({
        total: 100000,
        intensity: 0.1,
        technologies: {
          coal: { emissions: 20000, percentage: 20 },
          combined_cycle: { emissions: 80000, percentage: 80 },
        },
        points: [{ technologies: { coal: 20000, combined_cycle: 80000 }, partial: true }],
      });
      expect(result.structuredContent).toHaveProperty('missing', [
        { technology: 'coal', start: '2026-12-01', end: '2026-12-24' },
      ]);
    });

    test('joins what the points lack before the last 60 days with what the days lack', async () => {
      const october = '2026-10-01T00:00:00.000+02:00';
      const lastDays = eachDay('2026-10-25', '2026-12-23', 7000.5);

      respondWith({
        'emissions by month': bodyWith({
          '1587': { [october]: 200000 },
          'tCO2 eq.': { [october]: 200000 },
        }),
        'generation by month': bodyWith({
          '10344': { [october]: 160000 },
          '1454': { [october]: 360000 },
          '10296': { [october]: 760000 },
        }),
        'emissions by day': bodyWith({ '1587': lastDays, 'tCO2 eq.': lastDays }),
        'generation by day': generationUntil('2026-12-24'),
      });

      const result = await getEmissions({
        region: 'canary_islands',
        period: { start: '2026-10-01', end: '2026-10-31' },
        granularity: 'month',
      });

      expect(result.structuredContent).toMatchObject({
        points: [{ partial: true }],
        missing: [{ technology: 'internal_combustion', start: '2026-10-01', end: '2026-10-31' }],
      });
    });
  });

  test.each([
    ['day', '2026-12-23', '2026-12-24'],
    ['month', '2026-11-01', '2026-12-01'],
    ['year', '2025-01-01', '2026-01-01'],
  ])(
    'marks the current %s as partial although nothing is missing, and not the finished one',
    async (granularity, finished, current) => {
      const values = {
        [`${finished}T00:00:00.000+01:00`]: 700.5,
        [`${current}T00:00:00.000+01:00`]: 300.5,
      };

      respondWith({
        [`emissions by ${granularity}`]: bodyWith({ '10357': values, 'tCO2 eq.': values }),
        [`generation by ${granularity}`]: bodyWith({ '10344': values, '10296': values }),
        'emissions by day': emissionsUntil('2026-12-24', '2026-12-24'),
        'generation by day': generationUntil('2026-12-24'),
      });

      const result = await getEmissions({
        region: 'canary_islands',
        period: { start: finished, end: '2026-12-24' },
        granularity,
      });

      expect(result.structuredContent).toMatchObject({
        points: [
          { time: `${finished}T00:00:00+01:00` },
          { time: `${current}T00:00:00+01:00`, partial: true },
        ],
        missing: [],
      });
      expect(result.structuredContent).not.toHaveProperty('points[0].partial');
    },
  );

  test('marks a day that was not over at the last update as partial, although nothing is missing', async () => {
    const days = {
      '2026-12-22T00:00:00.000+01:00': 8370.981,
      '2026-12-23T00:00:00.000+01:00': 8413.697,
    };

    respondWith({
      'emissions by day': bodyWith({ 'tCO2 eq.': days }, '2026-12-11T16:41:08.000+01:00'),
      'generation by day': bodyWith({ '10296': days }, '2026-12-23T11:38:05.000+01:00'),
    });

    const result = await getEmissions({
      region: 'canary_islands',
      period: { start: '2026-12-22', end: '2026-12-23' },
      granularity: 'day',
    });

    expect(result.structuredContent).toMatchObject({
      points: [{ total: 8370.981 }, { total: 8413.697, partial: true }],
      missing: [],
    });
    expect(result.structuredContent).not.toHaveProperty('points[0].partial');
  });

  test.each([
    ['was last updated on its last day', '2026-11-30T18:29:30.000+01:00', true],
    ['was updated after its last day', '2026-12-01T11:38:05.000+01:00', false],
  ])(
    'tells whether the month just finished is partial when it %s',
    async (_case, lastUpdate, isPartial) => {
      setSystemTime(new Date('2026-12-02T12:00:00+01:00'));

      const november = { '2026-11-01T00:00:00.000+01:00': 438328.398 };
      const lastDays = eachDay('2026-10-03', '2026-11-30', 7000.5);

      respondWith({
        'emissions by month': bodyWith({ 'tCO2 eq.': november }),
        'generation by month': bodyWith({ '10296': november }),
        'emissions by day': bodyWith({ 'tCO2 eq.': lastDays }),
        'generation by day': bodyWith({ '10296': lastDays }, lastUpdate),
      });

      const result = await getEmissions({
        region: 'canary_islands',
        period: { start: '2026-11-01', end: '2026-11-30' },
        granularity: 'month',
      });

      const { points, missing } = emissionsSchema.parse(result.structuredContent);

      expect(points.map(({ partial }) => partial ?? false)).toEqual([isPartial]);
      expect(missing).toEqual([]);
    },
  );

  test('tells the LLM when to use it and how to fill it in', async () => {
    expect(await findTool()).toMatchObject({
      description:
        'How much CO2 is emitted by generating electricity in Spain, or in one part of it, over a period: the total, how much comes from each technology, and the intensity, which is the emissions per MWh generated. It also gives the evolution by day, month or year. Use it for questions about the CO2, the emissions or the carbon footprint of electricity, how clean it is, or which technology emits the most, including the current month or year so far. To tell whether electricity is cleaner than before, compare "intensity": the total also depends on how much was generated. To compare regions, or two years 5 or more apart, call it once for each. The emissions of some technologies are published about four weeks late: "missing" lists the days with no figure in the daily data. The total and the intensity can already include the emissions of those days or not, and so can the figures of a technology by month or year. For how much was generated, the generation mix, the share of renewables or the generation that does not emit CO2, use get_generation; for the day with the most of the latter, get_peaks. It does not cover autonomous communities, hourly emissions, records or the emissions of imported electricity.',
      inputSchema: {
        required: ['period', 'granularity'],
        properties: {
          region: {
            default: 'spain',
            enum: ['spain', 'mainland', 'canary_islands', 'balearic_islands', 'ceuta', 'melilla'],
            description:
              'Part of Spain. "spain", the default, is the whole country. "mainland", "canary_islands", "balearic_islands", "ceuta" and "melilla" are its electricity systems. There is no data for autonomous communities.',
          },
          period: {
            description:
              'Range of days, in Madrid time. With granularity "month" or "year" it must cover whole months or years, and the current one can end today. Limits: 366 days, 24 months or 5 years. Data starts in 2011 by day. By month and year it starts in 2007, except in "mainland", in 1990, and in "canary_islands" and "balearic_islands", in 2006.',
            required: ['start', 'end'],
          },
          granularity: {
            enum: ['day', 'month', 'year'],
            description: 'Size of each point: "day", "month" or "year".',
          },
        },
      },
    });
  });

  test('is read-only and depends on an outside service', async () => {
    const tool = await findTool();

    expect(tool?.annotations).toEqual({ readOnlyHint: true, openWorldHint: true });
  });

  test('describes every field of the answer', async () => {
    const tool = await findTool();

    expect(tool?.outputSchema).toMatchObject({
      properties: {
        region: { description: 'Part of Spain.' },
        period: { description: 'Range of days, in Madrid time.' },
        granularity: { description: 'Size of each point.' },
        unit: {
          description:
            'Unit of "total" and of the emissions of each technology: tonnes of CO2 equivalent.',
        },
        intensityUnit: {
          description: 'Unit of "intensity": tonnes of CO2 equivalent per MWh generated.',
        },
        total: {
          description:
            'CO2 emitted in all the points together. It can already include the emissions of the days in "missing" or not, so it can be higher than the sum of "technologies".',
        },
        intensity: {
          description:
            'CO2 emitted per MWh generated in all the points together, counting the generation of every technology, also those that do not emit. Like "total", it can already include the emissions of the days in "missing" or not. Absent when there is no generation.',
        },
        technologies: {
          description:
            'CO2 emitted by each technology in all the points together. A technology that is not listed emitted nothing, or is in "missing".',
          additionalProperties: {
            properties: {
              emissions: { description: 'CO2 that the technology emitted.' },
              percentage: {
                description: 'Share of "total" that comes from the technology, from 0 to 100.',
              },
            },
          },
        },
        points: {
          description: 'Emissions over time, in order. A point with no emissions data is left out.',
          items: {
            properties: {
              time: { description: 'Start of the point, in ISO 8601 with the Madrid offset.' },
              total: { description: 'CO2 emitted in the point.' },
              intensity: {
                description:
                  'CO2 emitted per MWh generated in the point. Absent when there is no generation.',
              },
              technologies: {
                description:
                  'CO2 emitted by each technology in the point. Present when the period has 31 points or fewer.',
              },
              partial: {
                description:
                  'Present when the point does not have all its data, such as the current month: it has days still to come, not published yet or not over at the last update, or days that "missing" lists. Its total and its intensity may not include everything emitted in it.',
              },
            },
          },
        },
        missing: {
          description:
            'Days with no emissions figure, in order of start: those still to come or not published yet, or those of a technology that generated electricity and has no emissions. The last 60 days are looked up in the daily data, also by month or year, so the figures of a month or a year can already include them. Empty when nothing is missing.',
          items: {
            properties: {
              technology: {
                description: 'Technology whose emissions are missing, or "all" of them.',
              },
              start: { description: 'First day, as YYYY-MM-DD.' },
              end: { description: 'Last day, included, as YYYY-MM-DD.' },
            },
          },
        },
      },
    });
  });

  describe('without calling REData', () => {
    test('rejects an autonomous community, and says which regions have data', async () => {
      const result = await getEmissions({
        region: 'madrid',
        period: { start: '2025-01-01', end: '2025-12-31' },
        granularity: 'year',
      });

      expect(result.isError).toBe(true);
      expect(textOf(result)).toContain(
        'There is no CO2 emissions data for autonomous communities such as "madrid". Use one of these regions: spain, mainland, canary_islands, balearic_islands, ceuta, melilla.',
      );
    });

    test('rejects a region that does not exist, and lists the valid ones', async () => {
      const result = await getEmissions({
        region: 'portugal',
        period: { start: '2025-01-01', end: '2025-12-31' },
        granularity: 'year',
      });

      expect(result.isError).toBe(true);
      expect(textOf(result)).toContain(
        '"spain"|"mainland"|"canary_islands"|"balearic_islands"|"ceuta"|"melilla"',
      );
      expect(textOf(result)).not.toContain('autonomous communities');
    });

    test.each([
      [
        'after 2011, with the whole months or the exact days',
        { start: '2024-01-15', end: '2024-03-31' },
        'use 2024-01-01 to 2024-03-31, or granularity "day" for the exact days.',
      ],
      [
        'before 2011, with only the whole months',
        { start: '2008-01-15', end: '2008-03-31' },
        'use 2008-01-01 to 2008-03-31.',
      ],
    ])('rejects a period that cuts a month %s', async (_case, period, advice) => {
      const result = await getEmissions({ period, granularity: 'month' });

      expect(result.isError).toBe(true);
      expect(textOf(result)).toBe(
        `The period cuts a month. With granularity "month" it must cover whole months: ${advice}`,
      );
    });

    test.each([
      ['spain', 'day', { start: '2010-12-31', end: '2011-01-31' }, '2011-01-01'],
      ['spain', 'year', { start: '2006-01-01', end: '2007-12-31' }, '2007-01-01'],
      ['mainland', 'month', { start: '1989-12-01', end: '1990-03-31' }, '1990-01-01'],
      ['canary_islands', 'month', { start: '2005-12-01', end: '2006-03-31' }, '2006-01-01'],
      ['ceuta', 'year', { start: '2006-01-01', end: '2007-12-31' }, '2007-01-01'],
    ])('rejects %s by %s before its first data', async (region, granularity, period, firstDay) => {
      const result = await getEmissions({ region, period, granularity });

      expect(result.isError).toBe(true);
      expect(textOf(result)).toBe(
        `CO2 emissions data for "${region}" with granularity "${granularity}" starts on ${firstDay}. Use that date or a later one as "start".`,
      );
    });

    test('rejects a period over the limit', async () => {
      const result = await getEmissions({
        period: { start: '2020-01-01', end: '2025-12-31' },
        granularity: 'year',
      });

      expect(result.isError).toBe(true);
      expect(textOf(result)).toBe(
        'The period has 6 years, and the limit with granularity "year" is 5. Use a shorter period, or split it into several calls.',
      );
    });
  });

  describe('when REData has no data', () => {
    const publishedUntil26November = {
      'emissions by day': emissionsUntil('2026-11-26', '2026-11-26'),
      'generation by day': generationUntil('2026-12-24'),
    };

    test.each([
      [
        'day',
        { start: '2026-12-01', end: '2026-12-24' },
        { start: '2026-11-26', end: '2026-11-26' },
      ],
      [
        'month',
        { start: '2026-12-01', end: '2026-12-24' },
        { start: '2026-11-01', end: '2026-11-30' },
      ],
      [
        'year',
        { start: '2027-01-01', end: '2027-12-31' },
        { start: '2026-01-01', end: '2026-12-31' },
      ],
    ])(
      'says which is the last day with data for recent dates by %s, and suggests a period that has it',
      async (granularity, period, suggestion) => {
        const november = '2026-11-01T00:00:00.000+01:00';
        const year2026 = '2026-01-01T00:00:00.000+01:00';

        respondWith({
          'emissions by month': bodyWith({ 'tCO2 eq.': { [november]: 180000 } }),
          'generation by month': bodyWith({ '10296': { [november]: 400000 } }),
          'emissions by year': bodyWith({ 'tCO2 eq.': { [year2026]: 1900000 } }),
          'generation by year': bodyWith({ '10296': { [year2026]: 4000000 } }),
          ...publishedUntil26November,
        });

        const error = await getEmissions({ region: 'ceuta', period, granularity });
        const answer = await getEmissions({ region: 'ceuta', period: suggestion, granularity });

        expect(error.isError).toBe(true);
        expect(textOf(error)).toBe(
          `There is no CO2 emissions data for "ceuta" from ${period.start} to ${period.end} yet. Some technologies are published about four weeks late, and the last day with data is 2026-11-26. Use an earlier period, such as ${suggestion.start} to ${suggestion.end}.`,
        );
        expect(answer.structuredContent).toMatchObject({
          period: suggestion,
          points: [{ time: `${suggestion.start}T00:00:00+01:00` }],
        });
      },
    );

    test('does so for a period that is all in the future, even by day', async () => {
      respondWith(publishedUntil26November);

      const result = await getEmissions({
        region: 'melilla',
        period: { start: '2027-01-01', end: '2027-12-31' },
        granularity: 'day',
      });

      expect(result.isError).toBe(true);
      expect(textOf(result)).toBe(
        'There is no CO2 emissions data for "melilla" from 2027-01-01 to 2027-12-31 yet. Some technologies are published about four weeks late, and the last day with data is 2026-11-26. Use an earlier period, such as 2026-11-26 to 2026-11-26.',
      );
    });

    test('says since when there is none when nothing recent is published, and suggests a period before', async () => {
      const dayBefore = eachDay('2026-10-24', '2026-10-24', 500);

      respondWith({
        'emissions by day': bodyWith({ 'tCO2 eq.': dayBefore }),
        'generation by day': bodyWith({ '10296': dayBefore }),
        'emissions by day from 2026-10-25': noData(),
        'generation by day from 2026-10-25': noData(),
        'emissions by day from 2026-12-01': noData(),
        'generation by day from 2026-12-01': noData(),
      });

      const error = await getEmissions({
        region: 'ceuta',
        period: { start: '2026-12-01', end: '2026-12-24' },
        granularity: 'day',
      });
      const answer = await getEmissions({
        region: 'ceuta',
        period: { start: '2026-10-24', end: '2026-10-24' },
        granularity: 'day',
      });

      expect(answer.structuredContent).toMatchObject({ total: 500 });
      expect(error.isError).toBe(true);
      expect(textOf(error)).toBe(
        'There is no CO2 emissions data for "ceuta" from 2026-12-01 to 2026-12-24 yet. Some technologies are published about four weeks late, and there is none since 2026-10-25. Use an earlier period, such as 2026-10-24 to 2026-10-24.',
      );
    });

    test('does not blame the delay for a period in the past', async () => {
      respondWith({ 'emissions by year': noData(), 'generation by year': noData() });

      const result = await getEmissions({
        region: 'ceuta',
        period: { start: '2007-01-01', end: '2007-12-31' },
        granularity: 'year',
      });

      expect(result.isError).toBe(true);
      expect(textOf(result)).toBe(
        'There is no CO2 emissions data for "ceuta" from 2007-01-01 to 2007-12-31. Use other dates.',
      );
    });
  });

  test.each(['emissions by month', 'generation by month', 'emissions by day', 'generation by day'])(
    'fails when REData does not give the %s',
    async (widget) => {
      const december = { '2026-12-01T00:00:00.000+01:00': 300 };

      respondWith({
        'emissions by month': bodyWith({ 'tCO2 eq.': december }),
        'generation by month': bodyWith({ '10296': december }),
        'emissions by day': emissionsUntil('2026-12-23', '2026-11-26'),
        'generation by day': generationUntil('2026-12-24'),
        [widget]: new Response('<html>Error</html>', { status: 503 }),
      });

      const result = await getEmissions({
        region: 'canary_islands',
        period: { start: '2026-12-01', end: '2026-12-24' },
        granularity: 'month',
      });

      expect(result.isError).toBe(true);
      expect(textOf(result)).toBe(
        'The data source (REData) is not available right now, or is blocking the requests because it got too many. The request is valid: wait two minutes before trying again.',
      );
    },
  );

  test('looks for gaps in the points themselves, without asking for the last days, when the period is old', async () => {
    respondWith({
      'emissions by month': bodyWith({
        '10357': { '2024-03-01T00:00:00.000+01:00': 40 },
        'tCO2 eq.': {
          '2024-01-01T00:00:00.000+01:00': 60,
          '2024-03-01T00:00:00.000+01:00': 100,
        },
      }),
      'generation by month': bodyWith({
        '10344': {
          '2024-01-01T00:00:00.000+01:00': 90,
          '2024-02-01T00:00:00.000+01:00': 90,
          '2024-03-01T00:00:00.000+01:00': 90,
        },
        '10296': {
          '2024-01-01T00:00:00.000+01:00': 1000,
          '2024-02-01T00:00:00.000+01:00': 1000,
          '2024-03-01T00:00:00.000+01:00': 1000,
        },
      }),
    });

    const result = await getEmissions({
      region: 'mainland',
      period: { start: '2024-01-01', end: '2024-03-31' },
      granularity: 'month',
    });

    expect(result.structuredContent).toHaveProperty('missing', [
      { technology: 'internal_combustion', start: '2024-01-01', end: '2024-01-31' },
      { technology: 'all', start: '2024-02-01', end: '2024-02-29' },
    ]);
  });
});
