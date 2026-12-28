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

import { createServer } from '../../server.ts';

const toValues = (values: Readonly<Record<string, number>>) =>
  Object.entries(values).map(([datetime, value]) => ({ value, datetime }));

const bodyWith = (indicators: Readonly<Record<string, Readonly<Record<string, number>>>>) => ({
  included: Object.entries(indicators).map(([id, values]) => ({
    id,
    attributes: { values: toValues(values) },
  })),
});

const respondWith = (bodies: Readonly<Record<string, unknown>>) =>
  spyOn(globalThis, 'fetch').mockImplementation(
    Object.assign(
      async (input: string | URL | Request) => {
        const url = new URL(input instanceof Request ? input.url : input);
        const body = bodies[url.pathname.replace('/es/datos/', '')];

        if (body === undefined) {
          throw new Error(`Unexpected request to ${url.href}.`);
        }

        return body instanceof Response ? body.clone() : Response.json(body);
      },
      { preconnect: () => {} },
    ),
  );

const dayInMilliseconds = 86_400_000;

const eachDayOf2026 = (start: string, end: string, value: number) => {
  const first = Date.parse(start);
  const length = (Date.parse(end) - first) / dayInMilliseconds + 1;

  return Object.fromEntries(
    Array.from({ length }, (_, index) => {
      const day = new Date(first + index * dayInMilliseconds).toISOString().slice(0, 10);
      const offset = day > '2026-03-29' && day <= '2026-10-25' ? '+02:00' : '+01:00';

      return [`${day}T00:00:00.000${offset}`, value];
    }),
  );
};

const noData = () =>
  Response.json(
    { errors: [{ status: '502', description: 'No hay datos para los filtros seleccionados.' }] },
    { status: 502 },
  );

const textOf = ({ content }: CallToolResult) =>
  content.map((block) => (block.type === 'text' ? block.text : '')).join('\n');

const demandOf2026 = {
  'demanda/potencia-maxima-instantanea': bodyWith({
    '1606': {
      '2026-01-07T20:47:00.000+01:00': 41588,
      '2026-07-06T20:58:00.000+02:00': 39429,
      '2026-12-15T20:55:00.000+01:00': 39525,
    },
  }),
  'demanda/demanda-maxima-horaria': bodyWith({
    '1608': {
      '2026-03-04T01:00:00.000+01:00': 59930.287,
      '2026-07-15T02:00:00.000+02:00': 53550.923,
      '2026-12-16T20:00:00.000+01:00': 39120.5,
    },
  }),
  'demanda/evolucion': bodyWith({
    '10297': {
      ...eachDayOf2026('2026-01-01', '2026-12-23', 700000),
      '2026-01-08T00:00:00.000+01:00': 872000.5,
      '2026-07-23T00:00:00.000+02:00': 879420.402,
    },
  }),
};

const answerFor2026 = {
  metric: 'demand',
  region: 'spain',
  period: { start: '2026-01-01', end: '2026-12-25' },
  basis: 'metered',
  power: { region: 'mainland', time: '2026-01-07T20:47:00+01:00', power: 41588, unit: 'MW' },
  hour: {
    region: 'mainland',
    time: '2026-03-04T01:00:00+01:00',
    energy: 59930.287,
    unit: 'MWh',
  },
  day: { region: 'spain', time: '2026-07-23T00:00:00+02:00', energy: 879420.402, unit: 'MWh' },
  partial: true,
  missing: [{ start: '2026-12-24', end: '2026-12-25' }],
};

const yearlyBodyWith = (
  id: string,
  { winter, summer }: Readonly<Record<'winter' | 'summer', Readonly<Record<string, number>>>>,
  records: Readonly<Record<'winter' | 'summer', Readonly<Record<string, number>>>>,
) => ({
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

const demandRecords = {
  'demanda/potencia-maxima-instantanea': yearlyBodyWith(
    '1606',
    {
      winter: { '2025-01-15T20:57:00.000+01:00': 40070, '2026-01-07T20:47:00.000+01:00': 41588 },
      summer: { '2025-07-02T14:30:00.000+02:00': 37946, '2026-07-06T20:58:00.000+02:00': 39429 },
    },
    {
      winter: { '2007-12-17T18:53:00.000+01:00': 45450 },
      summer: { '2010-07-19T13:26:00.000+02:00': 41318 },
    },
  ),
  'demanda/demanda-maxima-horaria': yearlyBodyWith(
    '1608',
    {
      winter: { '2026-03-04T01:00:00.000+01:00': 59930.287 },
      summer: { '2026-07-15T02:00:00.000+02:00': 53550.923 },
    },
    {
      winter: { '2026-03-04T01:00:00.000+01:00': 59930.287 },
      summer: { '2026-07-15T02:00:00.000+02:00': 53550.923 },
    },
  ),
  'demanda/demanda-maxima-diaria': yearlyBodyWith(
    '1607',
    {
      winter: { '2026-01-08T00:00:00.000+01:00': 822036 },
      summer: { '2025-07-02T00:00:00.000+02:00': 805030 },
    },
    {
      winter: { '2007-12-18T00:00:00.000+01:00': 905949 },
      summer: { '2006-07-20T00:00:00.000+02:00': 821819 },
    },
  ),
};

const noRecords = { winter: {}, summer: {} };

const demandOfFiveYears = {
  'demanda/potencia-maxima-instantanea': yearlyBodyWith(
    '1606',
    {
      winter: {
        '2022-01-19T20:10:00.000+01:00': 37926,
        '2023-01-24T20:43:00.000+01:00': 39101,
        '2024-01-09T20:56:00.000+01:00': 38272,
        '2025-01-15T20:57:00.000+01:00': 40070,
        '2026-01-07T20:47:00.000+01:00': 41588,
      },
      summer: {
        '2022-07-14T14:19:00.000+02:00': 38284,
        '2023-07-19T14:27:00.000+02:00': 37278,
        '2024-07-30T14:41:00.000+02:00': 36184,
        '2025-07-02T14:30:00.000+02:00': 37946,
        '2026-07-06T20:58:00.000+02:00': 39429,
      },
    },
    noRecords,
  ),
  'demanda/demanda-maxima-horaria': yearlyBodyWith(
    '1608',
    {
      winter: {
        '2022-01-20T20:00:00.000+01:00': 37784.63,
        '2023-01-24T20:00:00.000+01:00': 38758.431,
        '2024-12-12T01:00:00.000+01:00': 47929.262,
        '2025-01-17T01:00:00.000+01:00': 55440.175,
        '2026-03-04T01:00:00.000+01:00': 59930.287,
      },
      summer: {
        '2022-07-14T14:00:00.000+02:00': 38048.702,
        '2023-07-19T14:00:00.000+02:00': 37025.823,
        '2024-08-01T14:00:00.000+02:00': 36024.754,
        '2025-07-23T02:00:00.000+02:00': 49863.089,
        '2026-07-15T02:00:00.000+02:00': 53550.923,
      },
    },
    noRecords,
  ),
  'demanda/evolucion': bodyWith({
    '10297': {
      '2022-07-14T00:00:00.000+02:00': 792000.5,
      '2023-01-24T00:00:00.000+01:00': 801000.25,
      '2024-01-09T00:00:00.000+01:00': 780000.5,
      '2025-01-15T00:00:00.000+01:00': 830000.75,
      '2026-07-23T00:00:00.000+02:00': 879420.402,
    },
  }),
};

const renewableRecords = {
  'generacion/maxima-renovable': yearlyBodyWith(
    '1823',
    {
      winter: { '2026-01-09T00:00:00.000+01:00': 610758.95 },
      summer: { '2026-06-29T00:00:00.000+02:00': 546476.107 },
    },
    {
      winter: { '2026-01-09T00:00:00.000+01:00': 610758.95 },
      summer: { '2026-06-29T00:00:00.000+02:00': 546476.107 },
    },
  ),
};

const seasonsWith = (properties: Readonly<Record<string, unknown>>) => ({
  winter: {
    description: 'All-time record of the months from October to May. Only without a period.',
    properties,
  },
  summer: {
    description: 'All-time record of the months from June to September. Only without a period.',
    properties,
  },
});

describe('get_peaks', () => {
  const client = new Client({ name: 'test', version: '1.0.0' });

  const getPeaks = async (args: Readonly<Record<string, unknown>>) =>
    client.callTool({ name: 'get_peaks', arguments: args });

  const findTool = async () => {
    const { tools } = await client.listTools();

    return tools.find(({ name }) => name === 'get_peaks');
  };

  beforeEach(async () => {
    setSystemTime(new Date('2026-12-25T12:00:00+01:00'));

    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();

    await createServer().connect(serverTransport);
    await client.connect(clientTransport);
  });

  afterEach(async () => {
    await client.close();
    mock.restore();
    setSystemTime();
  });

  test('returns the highest power, hour and day of demand of 2026, each with its region and unit', async () => {
    respondWith(demandOf2026);

    const result = await getPeaks({
      metric: 'demand',
      period: { start: '2026-01-01', end: '2026-12-25' },
    });

    expect(result.structuredContent).toEqual(answerFor2026);
  });

  test('gives the same answer as text', async () => {
    respondWith(demandOf2026);

    const result = await getPeaks({
      metric: 'demand',
      period: { start: '2026-01-01', end: '2026-12-25' },
    });

    expect(JSON.parse(textOf(result))).toEqual(answerFor2026);
  });

  test('gives a finished period as final, with nothing missing', async () => {
    respondWith(demandOf2026);

    const result = await getPeaks({
      metric: 'demand',
      period: { start: '2026-06-01', end: '2026-09-30' },
    });

    expect(result.structuredContent).toEqual({
      metric: 'demand',
      region: 'spain',
      period: { start: '2026-06-01', end: '2026-09-30' },
      basis: 'metered',
      power: { region: 'mainland', time: '2026-07-06T20:58:00+02:00', power: 39429, unit: 'MW' },
      hour: {
        region: 'mainland',
        time: '2026-07-15T02:00:00+02:00',
        energy: 53550.923,
        unit: 'MWh',
      },
      day: { region: 'spain', time: '2026-07-23T00:00:00+02:00', energy: 879420.402, unit: 'MWh' },
      missing: [],
    });
  });

  test('returns today as the highest day when it already is, and marks the period as partial', async () => {
    respondWith({
      ...demandOf2026,
      'demanda/evolucion': bodyWith({
        '10297': {
          ...eachDayOf2026('2026-12-01', '2026-12-24', 700000),
          '2026-12-16T00:00:00.000+01:00': 790000.5,
          '2026-12-25T00:00:00.000+01:00': 999999,
        },
      }),
    });

    const result = await getPeaks({
      metric: 'demand',
      period: { start: '2026-12-01', end: '2026-12-25' },
    });

    expect(result.structuredContent).toMatchObject({
      day: { time: '2026-12-25T00:00:00+01:00', energy: 999999 },
      partial: true,
      missing: [],
    });
  });

  test('returns the highest hour and the highest day of an island system, which has no power', async () => {
    respondWith({
      'demanda/demanda-maxima-horaria': bodyWith({
        '1608': {
          '2026-08-05T20:00:00.000+02:00': 1489.5,
          '2026-09-24T20:00:00.000+02:00': 1510.331,
        },
      }),
      'demanda/evolucion': bodyWith({
        '10297': {
          ...eachDayOf2026('2026-08-01', '2026-09-30', 27000),
          '2026-08-05T00:00:00.000+02:00': 29828.141,
        },
      }),
    });

    const result = await getPeaks({
      metric: 'demand',
      region: 'canary_islands',
      period: { start: '2026-08-01', end: '2026-09-30' },
    });

    expect(result.structuredContent).toEqual({
      metric: 'demand',
      region: 'canary_islands',
      period: { start: '2026-08-01', end: '2026-09-30' },
      basis: 'metered',
      hour: {
        region: 'canary_islands',
        time: '2026-09-24T20:00:00+02:00',
        energy: 1510.331,
        unit: 'MWh',
      },
      day: {
        region: 'canary_islands',
        time: '2026-08-05T00:00:00+02:00',
        energy: 29828.141,
        unit: 'MWh',
      },
      missing: [],
    });
  });

  test('gives no hour of Melilla in a period that ends before 2016', async () => {
    respondWith({
      'demanda/evolucion': bodyWith({ '10297': { '2015-12-31T00:00:00.000+01:00': 625.5 } }),
    });

    const result = await getPeaks({
      metric: 'demand',
      region: 'melilla',
      period: { start: '2015-12-01', end: '2015-12-31' },
    });

    expect(JSON.parse(textOf(result))).toMatchObject({ day: { energy: 625.5 } });
    expect(JSON.parse(textOf(result))).not.toHaveProperty('hour');
  });

  test('gives the highest hour of Melilla since 2016 in a period that starts before', async () => {
    respondWith({
      'demanda/demanda-maxima-horaria': bodyWith({
        '1608': { '2016-01-20T20:00:00.000+01:00': 31.65 },
      }),
      'demanda/evolucion': bodyWith({ '10297': { '2015-12-31T00:00:00.000+01:00': 625.5 } }),
    });

    const result = await getPeaks({
      metric: 'demand',
      region: 'melilla',
      period: { start: '2015-12-01', end: '2016-01-31' },
    });

    expect(result.structuredContent).toEqual({
      metric: 'demand',
      region: 'melilla',
      period: { start: '2015-12-01', end: '2016-01-31' },
      basis: 'metered',
      hour: { region: 'melilla', time: '2016-01-20T20:00:00+01:00', energy: 31.65, unit: 'MWh' },
      day: { region: 'melilla', time: '2015-12-31T00:00:00+01:00', energy: 625.5, unit: 'MWh' },
      missing: [
        { start: '2015-12-01', end: '2015-12-30' },
        { start: '2016-01-01', end: '2016-01-31' },
      ],
    });
  });

  test('returns the day with the most renewable generation, without power, basis or non-renewables', async () => {
    respondWith({
      'generacion/evolucion-renovable-no-renovable': bodyWith({
        '10299': {
          ...eachDayOf2026('2026-06-01', '2026-09-30', 400000),
          '2026-06-29T00:00:00.000+02:00': 546476.107,
          '2026-07-01T00:00:00.000+02:00': 598113.684,
        },
        '10298': eachDayOf2026('2026-06-01', '2026-09-30', 900000),
      }),
    });

    const result = await getPeaks({
      metric: 'renewable_generation',
      period: { start: '2026-06-01', end: '2026-09-30' },
    });

    expect(result.structuredContent).toEqual({
      metric: 'renewable_generation',
      region: 'spain',
      period: { start: '2026-06-01', end: '2026-09-30' },
      day: { region: 'spain', time: '2026-07-01T00:00:00+02:00', energy: 598113.684, unit: 'MWh' },
      missing: [],
    });
  });

  test('returns the day with the most emission-free generation, without power, basis or the generation that emits CO2', async () => {
    respondWith({
      'generacion/evolucion-estructura-generacion-emisiones-asociadas': bodyWith({
        '1': {
          ...eachDayOf2026('2026-01-01', '2026-02-28', 500000),
          '2026-01-09T00:00:00.000+01:00': 782345.6785,
          '2026-02-03T00:00:00.000+01:00': 760000.5,
        },
        '2': eachDayOf2026('2026-01-01', '2026-02-28', 900000),
      }),
    });

    const result = await getPeaks({
      metric: 'emission_free_generation',
      period: { start: '2026-01-01', end: '2026-02-28' },
    });

    expect(result.structuredContent).toEqual({
      metric: 'emission_free_generation',
      region: 'spain',
      period: { start: '2026-01-01', end: '2026-02-28' },
      day: { region: 'spain', time: '2026-01-09T00:00:00+01:00', energy: 782345.679, unit: 'MWh' },
      missing: [],
    });
  });

  test('rounds the energy to three decimals only after finding the highest day', async () => {
    respondWith({
      'generacion/evolucion-renovable-no-renovable': bodyWith({
        '10299': {
          '2026-05-10T00:00:00.000+02:00': 598113.6841,
          '2026-05-20T00:00:00.000+02:00': 598113.6844,
        },
      }),
    });

    const result = await getPeaks({
      metric: 'renewable_generation',
      period: { start: '2026-05-01', end: '2026-05-31' },
    });

    expect(result.structuredContent).toMatchObject({
      day: { time: '2026-05-20T00:00:00+02:00', energy: 598113.684 },
    });
  });

  test('lists the days with only non-renewable generation as missing', async () => {
    respondWith({
      'generacion/evolucion-renovable-no-renovable': bodyWith({
        '10298': eachDayOf2026('2026-03-01', '2026-03-31', 550),
        '10299': {
          '2026-03-10T00:00:00.000+01:00': 0.002,
          '2026-03-28T00:00:00.000+01:00': 0.004,
        },
      }),
    });

    const result = await getPeaks({
      metric: 'renewable_generation',
      region: 'ceuta',
      period: { start: '2026-03-01', end: '2026-03-31' },
    });

    expect(result.structuredContent).toEqual({
      metric: 'renewable_generation',
      region: 'ceuta',
      period: { start: '2026-03-01', end: '2026-03-31' },
      day: { region: 'ceuta', time: '2026-03-28T00:00:00+01:00', energy: 0.004, unit: 'MWh' },
      missing: [
        { start: '2026-03-01', end: '2026-03-09' },
        { start: '2026-03-11', end: '2026-03-27' },
        { start: '2026-03-29', end: '2026-03-31' },
      ],
    });
  });

  test('marks a period as partial when a recent day has no renewable figure', async () => {
    respondWith({
      'generacion/evolucion-renovable-no-renovable': bodyWith({
        '10298': eachDayOf2026('2026-11-01', '2026-11-30', 300000),
        '10299': eachDayOf2026('2026-11-01', '2026-11-29', 400000),
      }),
    });

    const result = await getPeaks({
      metric: 'renewable_generation',
      period: { start: '2026-11-01', end: '2026-11-30' },
    });

    expect(result.structuredContent).toMatchObject({
      partial: true,
      missing: [{ start: '2026-11-30', end: '2026-11-30' }],
    });
  });

  test('gives the emission-free peak so far of a month, with the days that only have generation that emits CO2 as missing', async () => {
    respondWith({
      'generacion/evolucion-estructura-generacion-emisiones-asociadas': bodyWith({
        '1': {
          ...eachDayOf2026('2026-11-01', '2026-11-29', 400000),
          '2026-11-12T00:00:00.000+01:00': 640000.5,
        },
        '2': eachDayOf2026('2026-11-01', '2026-11-30', 300000),
      }),
    });

    const result = await getPeaks({
      metric: 'emission_free_generation',
      period: { start: '2026-11-01', end: '2026-11-30' },
    });

    expect(result.structuredContent).toEqual({
      metric: 'emission_free_generation',
      region: 'spain',
      period: { start: '2026-11-01', end: '2026-11-30' },
      day: { region: 'spain', time: '2026-11-12T00:00:00+01:00', energy: 640000.5, unit: 'MWh' },
      partial: true,
      missing: [{ start: '2026-11-30', end: '2026-11-30' }],
    });
  });

  test('gives the peak so far of a winter that crosses two years, with the days still to come', async () => {
    respondWith({
      'demanda/potencia-maxima-instantanea': bodyWith({
        '1606': { '2026-12-15T20:55:00.000+01:00': 39525 },
      }),
      'demanda/demanda-maxima-horaria': bodyWith({
        '1608': { '2026-12-16T20:00:00.000+01:00': 39120.5 },
      }),
      'demanda/evolucion': bodyWith({
        '10297': {
          ...eachDayOf2026('2026-12-01', '2026-12-23', 700000),
          '2026-12-16T00:00:00.000+01:00': 790000.5,
        },
      }),
    });

    const result = await getPeaks({
      metric: 'demand',
      period: { start: '2026-12-01', end: '2027-02-28' },
    });

    expect(result.structuredContent).toEqual({
      metric: 'demand',
      region: 'spain',
      period: { start: '2026-12-01', end: '2027-02-28' },
      basis: 'metered',
      power: { region: 'mainland', time: '2026-12-15T20:55:00+01:00', power: 39525, unit: 'MW' },
      hour: {
        region: 'mainland',
        time: '2026-12-16T20:00:00+01:00',
        energy: 39120.5,
        unit: 'MWh',
      },
      day: { region: 'spain', time: '2026-12-16T00:00:00+01:00', energy: 790000.5, unit: 'MWh' },
      partial: true,
      missing: [{ start: '2026-12-24', end: '2027-02-28' }],
    });
  });

  test('gives the first of the days that tie for the highest', async () => {
    respondWith({
      ...demandOf2026,
      'demanda/evolucion': bodyWith({
        '10297': {
          ...eachDayOf2026('2026-11-01', '2026-11-30', 700000),
          '2026-11-10T00:00:00.000+01:00': 750000,
          '2026-11-20T00:00:00.000+01:00': 750000,
        },
      }),
    });

    const result = await getPeaks({
      metric: 'demand',
      period: { start: '2026-11-01', end: '2026-11-30' },
    });

    expect(result.structuredContent).toMatchObject({
      day: { time: '2026-11-10T00:00:00+01:00', energy: 750000 },
    });
  });

  test('lists an old gap as missing without marking the period as partial', async () => {
    respondWith({
      ...demandOf2026,
      'demanda/evolucion': bodyWith({
        '10297': {
          ...eachDayOf2026('2026-03-01', '2026-03-09', 700000),
          ...eachDayOf2026('2026-03-11', '2026-03-31', 690000),
        },
      }),
    });

    const result = await getPeaks({
      metric: 'demand',
      period: { start: '2026-03-01', end: '2026-03-31' },
    });

    expect(result.structuredContent).toMatchObject({
      missing: [{ start: '2026-03-10', end: '2026-03-10' }],
    });
    expect(result.structuredContent).not.toHaveProperty('partial');
  });

  describe('with a granularity', () => {
    test('returns the peaks of demand of each year, winter or summer, and the highest of them', async () => {
      respondWith(demandOfFiveYears);

      const result = await getPeaks({
        metric: 'demand',
        period: { start: '2022-01-01', end: '2026-12-25' },
        granularity: 'year',
      });

      expect(result.structuredContent).toEqual({
        metric: 'demand',
        region: 'spain',
        period: { start: '2022-01-01', end: '2026-12-25' },
        granularity: 'year',
        basis: 'metered',
        power: { region: 'mainland', time: '2026-01-07T20:47:00+01:00', power: 41588, unit: 'MW' },
        hour: {
          region: 'mainland',
          time: '2026-03-04T01:00:00+01:00',
          energy: 59930.287,
          unit: 'MWh',
        },
        day: {
          region: 'spain',
          time: '2026-07-23T00:00:00+02:00',
          energy: 879420.402,
          unit: 'MWh',
        },
        points: [
          {
            time: '2022-01-01T00:00:00+01:00',
            power: { time: '2022-07-14T14:19:00+02:00', power: 38284 },
            hour: { time: '2022-07-14T14:00:00+02:00', energy: 38048.702 },
            day: { time: '2022-07-14T00:00:00+02:00', energy: 792000.5 },
          },
          {
            time: '2023-01-01T00:00:00+01:00',
            power: { time: '2023-01-24T20:43:00+01:00', power: 39101 },
            hour: { time: '2023-01-24T20:00:00+01:00', energy: 38758.431 },
            day: { time: '2023-01-24T00:00:00+01:00', energy: 801000.25 },
          },
          {
            time: '2024-01-01T00:00:00+01:00',
            power: { time: '2024-01-09T20:56:00+01:00', power: 38272 },
            hour: { time: '2024-12-12T01:00:00+01:00', energy: 47929.262 },
            day: { time: '2024-01-09T00:00:00+01:00', energy: 780000.5 },
          },
          {
            time: '2025-01-01T00:00:00+01:00',
            power: { time: '2025-01-15T20:57:00+01:00', power: 40070 },
            hour: { time: '2025-01-17T01:00:00+01:00', energy: 55440.175 },
            day: { time: '2025-01-15T00:00:00+01:00', energy: 830000.75 },
          },
          {
            time: '2026-01-01T00:00:00+01:00',
            power: { time: '2026-01-07T20:47:00+01:00', power: 41588 },
            hour: { time: '2026-03-04T01:00:00+01:00', energy: 59930.287 },
            day: { time: '2026-07-23T00:00:00+02:00', energy: 879420.402 },
            partial: true,
          },
        ],
        partial: true,
        missing: [
          { start: '2022-01-01', end: '2022-07-13' },
          { start: '2022-07-15', end: '2023-01-23' },
          { start: '2023-01-25', end: '2024-01-08' },
          { start: '2024-01-10', end: '2025-01-14' },
          { start: '2025-01-16', end: '2026-07-22' },
          { start: '2026-07-24', end: '2026-12-25' },
        ],
      });
    });

    test.each([
      ['renewable_generation', 'generacion/evolucion-renovable-no-renovable', '10299'],
      [
        'emission_free_generation',
        'generacion/evolucion-estructura-generacion-emisiones-asociadas',
        '1',
      ],
    ])('returns only the highest day of %s of each month', async (metric, widget, id) => {
      respondWith({
        [widget]: bodyWith({
          [id]: {
            ...eachDayOf2026('2026-05-01', '2026-06-30', 400000),
            '2026-05-10T00:00:00.000+02:00': 598113.6841,
            '2026-05-20T00:00:00.000+02:00': 598113.6844,
            '2026-06-29T00:00:00.000+02:00': 546476.107,
          },
        }),
      });

      const result = await getPeaks({
        metric,
        period: { start: '2026-05-01', end: '2026-06-30' },
        granularity: 'month',
      });

      expect(result.structuredContent).toEqual({
        metric,
        region: 'spain',
        period: { start: '2026-05-01', end: '2026-06-30' },
        granularity: 'month',
        day: {
          region: 'spain',
          time: '2026-05-20T00:00:00+02:00',
          energy: 598113.684,
          unit: 'MWh',
        },
        points: [
          {
            time: '2026-05-01T00:00:00+02:00',
            day: { time: '2026-05-20T00:00:00+02:00', energy: 598113.684 },
          },
          {
            time: '2026-06-01T00:00:00+02:00',
            day: { time: '2026-06-29T00:00:00+02:00', energy: 546476.107 },
          },
        ],
        missing: [],
      });
    });

    test('returns the peaks of each month so far, without the months still to come', async () => {
      respondWith({
        'demanda/potencia-maxima-instantanea': bodyWith({
          '1606': {
            '2026-11-30T20:49:00.000+01:00': 37707,
            '2026-12-15T20:55:00.000+01:00': 39525,
          },
        }),
        'demanda/demanda-maxima-horaria': bodyWith({
          '1608': {
            '2026-11-27T01:00:00.000+01:00': 51697.27,
            '2026-11-30T20:00:00.000+01:00': 38033.478,
            '2026-12-16T20:00:00.000+01:00': 39120.5,
          },
        }),
        'demanda/evolucion': bodyWith({
          '10297': {
            ...eachDayOf2026('2026-11-01', '2026-12-23', 700000),
            '2026-11-30T00:00:00.000+01:00': 760000.5,
            '2026-12-16T00:00:00.000+01:00': 790000.5,
          },
        }),
      });

      const result = await getPeaks({
        metric: 'demand',
        period: { start: '2026-11-01', end: '2027-02-28' },
        granularity: 'month',
      });

      expect(result.structuredContent).toMatchObject({
        granularity: 'month',
        power: { time: '2026-12-15T20:55:00+01:00', power: 39525 },
        hour: { time: '2026-11-27T01:00:00+01:00', energy: 51697.27 },
        day: { time: '2026-12-16T00:00:00+01:00', energy: 790000.5 },
        points: [
          {
            time: '2026-11-01T00:00:00+01:00',
            power: { time: '2026-11-30T20:49:00+01:00', power: 37707 },
            hour: { time: '2026-11-27T01:00:00+01:00', energy: 51697.27 },
            day: { time: '2026-11-30T00:00:00+01:00', energy: 760000.5 },
          },
          {
            time: '2026-12-01T00:00:00+01:00',
            power: { time: '2026-12-15T20:55:00+01:00', power: 39525 },
            hour: { time: '2026-12-16T20:00:00+01:00', energy: 39120.5 },
            day: { time: '2026-12-16T00:00:00+01:00', energy: 790000.5 },
            partial: true,
          },
        ],
        partial: true,
        missing: [{ start: '2026-12-24', end: '2027-02-28' }],
      });
    });
  });

  describe('without a period', () => {
    test('returns the all-time records of demand, of the mainland for Spain, with those of winter and summer', async () => {
      respondWith(demandRecords);

      const result = await getPeaks({ metric: 'demand' });

      expect(result.structuredContent).toEqual({
        metric: 'demand',
        region: 'spain',
        basis: 'metered',
        power: {
          region: 'mainland',
          time: '2007-12-17T18:53:00+01:00',
          power: 45450,
          unit: 'MW',
          winter: { time: '2007-12-17T18:53:00+01:00', power: 45450 },
          summer: { time: '2010-07-19T13:26:00+02:00', power: 41318 },
        },
        hour: {
          region: 'mainland',
          time: '2026-03-04T01:00:00+01:00',
          energy: 59930.287,
          unit: 'MWh',
          winter: { time: '2026-03-04T01:00:00+01:00', energy: 59930.287 },
          summer: { time: '2026-07-15T02:00:00+02:00', energy: 53550.923 },
        },
        day: {
          region: 'mainland',
          time: '2007-12-18T00:00:00+01:00',
          energy: 905949,
          unit: 'MWh',
          winter: { time: '2007-12-18T00:00:00+01:00', energy: 905949 },
          summer: { time: '2006-07-20T00:00:00+02:00', energy: 821819 },
        },
      });
    });

    test('returns the all-time record of renewable generation of Spain, with those of winter and summer', async () => {
      respondWith(renewableRecords);

      const result = await getPeaks({ metric: 'renewable_generation' });

      expect(result.structuredContent).toEqual({
        metric: 'renewable_generation',
        region: 'spain',
        day: {
          region: 'spain',
          time: '2026-01-09T00:00:00+01:00',
          energy: 610758.95,
          unit: 'MWh',
          winter: { time: '2026-01-09T00:00:00+01:00', energy: 610758.95 },
          summer: { time: '2026-06-29T00:00:00+02:00', energy: 546476.107 },
        },
      });
    });

    test('fails, instead of passing a recent peak off as the record, when REData does not give the record', async () => {
      respondWith({
        ...demandRecords,
        'demanda/demanda-maxima-diaria': noData(),
      });

      const result = await getPeaks({ metric: 'demand' });

      expect(result.isError).toBe(true);
      expect(textOf(result)).toBe(
        'The data source (REData) did not give the all-time records. The request is valid: try again in a few minutes, or ask for the peaks of a "period".',
      );
    });

    test('returns the all-time record of emission-free generation, of the mainland for Spain', async () => {
      respondWith({
        'generacion/maxima-sin-emisiones-historico': bodyWith({
          '1738': { '2026-01-09T00:00:00.000+01:00': 774695.139 },
        }),
      });

      const result = await getPeaks({ metric: 'emission_free_generation' });

      expect(result.structuredContent).toEqual({
        metric: 'emission_free_generation',
        region: 'spain',
        day: {
          region: 'mainland',
          time: '2026-01-09T00:00:00+01:00',
          energy: 774695.139,
          unit: 'MWh',
        },
      });
    });

    test('fails when REData does not give the record of emission-free generation', async () => {
      respondWith({ 'generacion/maxima-sin-emisiones-historico': noData() });

      const result = await getPeaks({ metric: 'emission_free_generation' });

      expect(result.isError).toBe(true);
      expect(textOf(result)).toBe(
        'The data source (REData) did not give the all-time records. The request is valid: try again in a few minutes, or ask for the peaks of a "period".',
      );
    });

    test.each([
      ['emission_free_generation', 'generacion/maxima-sin-emisiones-historico'],
      ['demand', 'demanda/potencia-maxima-instantanea'],
      ['demand', 'demanda/demanda-maxima-horaria'],
      ['demand', 'demanda/demanda-maxima-diaria'],
      ['renewable_generation', 'generacion/maxima-renovable'],
    ])('fails for %s when REData does not answer %s', async (metric, widget) => {
      respondWith({
        ...demandRecords,
        ...renewableRecords,
        [widget]: new Response('<html>Error</html>', { status: 503 }),
      });

      const result = await getPeaks({ metric });

      expect(result.isError).toBe(true);
      expect(textOf(result)).toBe(
        'The data source (REData) is not available right now, or is blocking the requests because it got too many. The request is valid: wait two minutes before trying again.',
      );
    });
  });

  test.each([
    'demanda/potencia-maxima-instantanea',
    'demanda/demanda-maxima-horaria',
    'demanda/evolucion',
  ])('fails for a period when REData does not answer %s', async (widget) => {
    respondWith({
      ...demandOf2026,
      [widget]: new Response('<html>Error</html>', { status: 503 }),
    });

    const result = await getPeaks({
      metric: 'demand',
      period: { start: '2026-01-01', end: '2026-12-25' },
    });

    expect(result.isError).toBe(true);
    expect(textOf(result)).toBe(
      'The data source (REData) is not available right now, or is blocking the requests because it got too many. The request is valid: wait two minutes before trying again.',
    );
  });

  describe('when there is nothing to answer with', () => {
    test('says, on the first day of a month, that there is no data yet and what to ask for', async () => {
      setSystemTime(new Date('2027-01-01T12:00:00+01:00'));
      respondWith({
        'demanda/potencia-maxima-instantanea': noData(),
        'demanda/demanda-maxima-horaria': noData(),
        'demanda/evolucion': noData(),
      });

      const result = await getPeaks({
        metric: 'demand',
        period: { start: '2027-01-01', end: '2027-01-01' },
      });

      expect(result.isError).toBe(true);
      expect(textOf(result)).toBe(
        'There is no demand data for "spain" from 2027-01-01 to 2027-01-01 yet. Use an earlier period, such as 2026-12-01 to 2026-12-31.',
      );
    });

    test.each([
      [
        'an old period',
        { start: '2026-03-01', end: '2026-03-31' },
        'from 2026-03-01 to 2026-03-31. Use other dates.',
      ],
      [
        'the current month',
        { start: '2026-12-01', end: '2026-12-25' },
        'from 2026-12-01 to 2026-12-25. Use other dates.',
      ],
    ])(
      'says that there is no renewable data in %s with only non-renewable generation',
      async (_case, period, advice) => {
        respondWith({
          'generacion/evolucion-renovable-no-renovable': bodyWith({
            '10298': eachDayOf2026(period.start, period.end, 620.5),
          }),
        });

        const result = await getPeaks({ metric: 'renewable_generation', region: 'ceuta', period });

        expect(result.isError).toBe(true);
        expect(textOf(result)).toBe(`There is no renewable generation data for "ceuta" ${advice}`);
      },
    );

    test.each([
      [
        'the 24 months from the current one',
        '2026-12-01',
        { period: { start: '2026-12-01', end: '2028-11-30' } },
        { start: '2026-11-01', end: '2026-11-30' },
      ],
      [
        'the 5 years from the current one, by year',
        '2027-01-01',
        { period: { start: '2027-01-01', end: '2031-12-31' }, granularity: 'year' },
        { start: '2026-01-01', end: '2026-12-31' },
      ],
    ])(
      'suggests a period that it accepts and has data, for %s',
      async (_case, today, query, suggestion) => {
        setSystemTime(new Date(`${today}T12:00:00+01:00`));
        respondWith({
          'demanda/potencia-maxima-instantanea': noData(),
          'demanda/demanda-maxima-horaria': noData(),
          'demanda/evolucion': bodyWith({
            '10297': eachDayOf2026(suggestion.start, suggestion.end, 700000),
          }),
        });

        const error = await getPeaks({ metric: 'demand', ...query });
        const answer = await getPeaks({ metric: 'demand', ...query, period: suggestion });

        expect(error.isError).toBe(true);
        expect(textOf(error)).toBe(
          `There is no demand data for "spain" from ${query.period.start} to ${query.period.end} yet. Use an earlier period, such as ${suggestion.start} to ${suggestion.end}.`,
        );
        expect(answer.structuredContent).toMatchObject({
          period: suggestion,
          day: { energy: 700000 },
        });
      },
    );

    test.each([
      [
        '24 months still to come',
        { period: { start: '2027-01-01', end: '2028-12-31' } },
        { start: '2026-11-01', end: '2026-11-30' },
        700000,
      ],
      [
        '24 months still to come, by month',
        { period: { start: '2027-01-01', end: '2028-12-31' }, granularity: 'month' },
        { start: '2026-11-01', end: '2026-11-30' },
        700000,
      ],
      [
        '5 years still to come, by year',
        { period: { start: '2027-01-01', end: '2031-12-31' }, granularity: 'year' },
        { start: '2026-01-01', end: '2026-12-31' },
        879420.402,
      ],
    ])(
      'suggests a period that it accepts and has data, for %s',
      async (_case, query, suggestion, energy) => {
        setSystemTime(new Date('2026-12-28T12:00:00+01:00'));
        respondWith(demandOf2026);

        const error = await getPeaks({ metric: 'demand', ...query });
        const answer = await getPeaks({ metric: 'demand', ...query, period: suggestion });

        expect(error.isError).toBe(true);
        expect(textOf(error)).toBe(
          `The period from ${query.period.start} to ${query.period.end} has not started yet: today is 2026-12-28. There are no forecasts of peaks. Use an earlier period, such as ${suggestion.start} to ${suggestion.end}.`,
        );
        expect(answer.structuredContent).toMatchObject({ period: suggestion, day: { energy } });
      },
    );

    test('suggests a whole year by year, on 1 January', async () => {
      setSystemTime(new Date('2027-01-01T12:00:00+01:00'));
      respondWith({ 'generacion/evolucion-renovable-no-renovable': noData() });

      const result = await getPeaks({
        metric: 'renewable_generation',
        period: { start: '2027-01-01', end: '2027-12-31' },
        granularity: 'year',
      });

      expect(result.isError).toBe(true);
      expect(textOf(result)).toBe(
        'There is no renewable generation data for "spain" from 2027-01-01 to 2027-12-31 yet. Use an earlier period, such as 2026-01-01 to 2026-12-31.',
      );
    });

    test.each([
      [
        'an old period',
        { start: '2026-03-01', end: '2026-03-31' },
        'from 2026-03-01 to 2026-03-31. Use other dates.',
      ],
      [
        'the current month',
        { start: '2026-12-01', end: '2026-12-25' },
        'from 2026-12-01 to 2026-12-25. Use other dates.',
      ],
    ])(
      'says that there is no emission-free data in %s with only generation that emits CO2',
      async (_case, period, advice) => {
        respondWith({
          'generacion/evolucion-estructura-generacion-emisiones-asociadas': bodyWith({
            '2': eachDayOf2026(period.start, period.end, 620.5),
          }),
        });

        const result = await getPeaks({
          metric: 'emission_free_generation',
          region: 'ceuta',
          period,
        });

        expect(result.isError).toBe(true);
        expect(textOf(result)).toBe(
          `There is no emission-free generation data for "ceuta" ${advice}`,
        );
      },
    );

    test('says so for an old period without inventing a reason', async () => {
      respondWith({
        'demanda/demanda-maxima-horaria': noData(),
        'demanda/evolucion': noData(),
      });

      const result = await getPeaks({
        metric: 'demand',
        region: 'melilla',
        period: { start: '2020-01-01', end: '2020-01-31' },
      });

      expect(result.isError).toBe(true);
      expect(textOf(result)).toBe(
        'There is no demand data for "melilla" from 2020-01-01 to 2020-01-31. Use other dates.',
      );
    });
  });

  describe('without calling REData', () => {
    test('rejects an autonomous community, and says which regions have data', async () => {
      const result = await getPeaks({ metric: 'demand', region: 'madrid' });

      expect(result.isError).toBe(true);
      expect(textOf(result)).toContain(
        'There is no daily data for autonomous communities such as "madrid", so there are no peaks. Use one of these regions: spain, mainland, canary_islands, balearic_islands, ceuta, melilla.',
      );
    });

    test('rejects a region that does not exist, and lists the valid ones', async () => {
      const result = await getPeaks({ metric: 'demand', region: 'portugal' });

      expect(result.isError).toBe(true);
      expect(textOf(result)).toContain(
        '"spain"|"mainland"|"canary_islands"|"balearic_islands"|"ceuta"|"melilla"',
      );
      expect(textOf(result)).not.toContain('autonomous communities');
    });

    test.each([
      [
        'that starts in the middle of a month',
        { start: '2026-01-15', end: '2026-02-28' },
        'The period cuts a month. It must cover whole months, except the current one, which can end today: use 2026-01-01 to 2026-02-28.',
      ],
      [
        'that ends in the middle of a finished month',
        { start: '2026-01-01', end: '2026-02-10' },
        'The period cuts a month. It must cover whole months, except the current one, which can end today: use 2026-01-01 to 2026-02-28.',
      ],
      [
        'that ends before today in the current month',
        { start: '2026-12-01', end: '2026-12-24' },
        'The period cuts a month. It must cover whole months, except the current one, which can end today: use 2026-12-01 to 2026-12-31.',
      ],
      [
        'that starts before 2011',
        { start: '2010-12-01', end: '2011-02-28' },
        'The peaks of a period start on 2011-01-01. Use that date or a later one as "start", or leave "period" out for the all-time record.',
      ],
      [
        'that starts before 2011 and cuts its last month',
        { start: '2010-12-01', end: '2011-02-10' },
        'The period cuts a month. It must cover whole months, except the current one, which can end today: use 2011-01-01 to 2011-02-28.',
      ],
      [
        'that only cuts a month before 2011',
        { start: '2010-11-15', end: '2011-02-28' },
        'The peaks of a period start on 2011-01-01. Use that date or a later one as "start", or leave "period" out for the all-time record.',
      ],
      [
        'that is all before 2011 and cuts a month',
        { start: '2010-03-01', end: '2010-06-10' },
        'The peaks of a period start on 2011-01-01. Use that date or a later one as "start", or leave "period" out for the all-time record.',
      ],
      [
        'that starts before 2011 and has more than 24 months since then',
        { start: '2010-12-01', end: '2013-01-31' },
        'The peaks of a period start on 2011-01-01. Use that date or a later one as "start", and 24 months at most in each call, or leave "period" out for the all-time record.',
      ],
      [
        'that cuts a month and touches 25',
        { start: '2024-01-15', end: '2026-01-14' },
        'The period cuts a month. It must cover whole months, except the current one, which can end today: split 2024-01-01 to 2026-01-31 into several calls of 24 months at most.',
      ],
      [
        'of 25 months',
        { start: '2024-01-01', end: '2026-01-31' },
        'The period has 25 months, and the limit is 24. Use a shorter period, granularity "year" for up to 5 whole years, or split it into several calls and take the highest peak.',
      ],
      [
        'still to come',
        { start: '2027-01-01', end: '2027-02-28' },
        'The period from 2027-01-01 to 2027-02-28 has not started yet: today is 2026-12-25. There are no forecasts of peaks. Use an earlier period, such as 2026-11-01 to 2026-11-30.',
      ],
    ])('rejects a period %s', async (_case, period, message) => {
      const fetch = respondWith({});

      const result = await getPeaks({ metric: 'demand', period });

      expect(result.isError).toBe(true);
      expect(textOf(result)).toBe(message);
      expect(fetch).not.toHaveBeenCalled();
    });

    test.each([
      [
        'month',
        'Granularity "month" needs a "period", of 24 whole months at most. Add it, or leave "granularity" out for the all-time record.',
      ],
      [
        'year',
        'Granularity "year" needs a "period", of 5 whole years at most. Add it, or leave "granularity" out for the all-time record.',
      ],
    ])('rejects granularity "%s" without a period', async (granularity, message) => {
      const fetch = respondWith({});

      const result = await getPeaks({ metric: 'demand', granularity });

      expect(result.isError).toBe(true);
      expect(textOf(result)).toBe(message);
      expect(fetch).not.toHaveBeenCalled();
    });

    test.each([
      [
        'that cuts a month, by month',
        'month',
        { start: '2026-01-15', end: '2026-02-28' },
        'The period cuts a month. With granularity "month" it must cover whole months: use 2026-01-01 to 2026-02-28.',
      ],
      [
        'that starts in the middle of a year, by year',
        'year',
        { start: '2024-07-01', end: '2026-12-25' },
        'The period cuts a year. With granularity "year" it must cover whole years: use 2024-01-01 to 2026-12-31.',
      ],
      [
        'that ends before today in the current year, by year',
        'year',
        { start: '2024-01-01', end: '2026-11-30' },
        'The period cuts a year. With granularity "year" it must cover whole years: use 2024-01-01 to 2026-12-31.',
      ],
      [
        'of 25 months, by month',
        'month',
        { start: '2024-01-01', end: '2026-01-31' },
        'The period has 25 months, and the limit with granularity "month" is 24. Use a shorter period, or split it into several calls.',
      ],
      [
        'of 6 years, by year',
        'year',
        { start: '2021-01-01', end: '2026-12-25' },
        'The period has 6 years, and the limit with granularity "year" is 5. Use a shorter period, or split it into several calls.',
      ],
      [
        'that starts before 2011, by month',
        'month',
        { start: '2010-12-01', end: '2011-02-28' },
        'The data on peaks with granularity "month" starts on 2011-01-01. Use that date or a later one as "start".',
      ],
      [
        'that starts before 2011, by year',
        'year',
        { start: '2010-01-01', end: '2012-12-31' },
        'The data on peaks with granularity "year" starts on 2011-01-01. Use that date or a later one as "start".',
      ],
      [
        'still to come, by year',
        'year',
        { start: '2027-01-01', end: '2027-12-31' },
        'The period from 2027-01-01 to 2027-12-31 has not started yet: today is 2026-12-25. There are no forecasts of peaks. Use an earlier period, such as 2026-01-01 to 2026-12-31.',
      ],
    ])('rejects a period %s', async (_case, granularity, period, message) => {
      const fetch = respondWith({});

      const result = await getPeaks({ metric: 'demand', period, granularity });

      expect(result.isError).toBe(true);
      expect(textOf(result)).toBe(message);
      expect(fetch).not.toHaveBeenCalled();
    });

    test('rejects the years of emission-free generation before 2014', async () => {
      const fetch = respondWith({});

      const result = await getPeaks({
        metric: 'emission_free_generation',
        period: { start: '2013-01-01', end: '2015-12-31' },
        granularity: 'year',
      });

      expect(result.isError).toBe(true);
      expect(textOf(result)).toBe(
        'The data on peaks with granularity "year" starts on 2014-01-01. Use that date or a later one as "start".',
      );
      expect(fetch).not.toHaveBeenCalled();
    });

    test('rejects a period of emission-free generation that starts before 2014', async () => {
      const fetch = respondWith({});

      const result = await getPeaks({
        metric: 'emission_free_generation',
        period: { start: '2013-12-01', end: '2014-02-28' },
      });

      expect(result.isError).toBe(true);
      expect(textOf(result)).toBe(
        'The peaks of a period start on 2014-01-01. Use that date or a later one as "start", or leave "period" out for the all-time record.',
      );
      expect(fetch).not.toHaveBeenCalled();
    });
  });

  test.each([
    ['renewable_generation', 'generacion/evolucion-renovable-no-renovable', '10299', '2011'],
    [
      'emission_free_generation',
      'generacion/evolucion-estructura-generacion-emisiones-asociadas',
      '1',
      '2014',
    ],
  ])('accepts a period of %s that starts on its first day', async (metric, widget, id, year) => {
    respondWith({
      [widget]: bodyWith({ [id]: { [`${year}-01-01T00:00:00.000+01:00`]: 498902.676 } }),
    });

    const result = await getPeaks({
      metric,
      period: { start: `${year}-01-01`, end: `${year}-01-31` },
    });

    expect(result.structuredContent).toMatchObject({
      day: { time: `${year}-01-01T00:00:00+01:00`, energy: 498902.676 },
    });
  });

  test('tells the LLM when to use it and how to fill it in', async () => {
    expect(await findTool()).toMatchObject({
      title: 'Peaks of demand, renewable generation and emission-free generation',
      description:
        'When electricity demand, renewable generation or emission-free generation was at its highest in Spain, or in one part of it, and how high it was: the all-time record, or the peak of a period such as a year or a winter. Use it for questions about records, peaks, or the day with the highest consumption or the most renewable or emission-free generation. Emission-free generation is the one that does not emit CO2: the renewable one and nuclear. Leave "period" out for the all-time record. For how the peak has changed over the years, use granularity "year", and for how high it was in each month, or which months had the highest, "month": one call has the peaks of all of them, up to 5 years or 24 months, instead of one call for each. For a winter, ask for 1 December to the end of February, across two years; for a summer, 1 June to 30 September. Demand has up to three peaks, which measure different things: "power" is the highest instant, in MW; "hour" and "day" are the hour and the day with the most electricity consumed, in MWh. Renewable and emission-free generation only have the day. Each peak has its own "region": the highest power only exists for the mainland, and for "spain" the highest power, the highest hour and the all-time records of demand and of emission-free generation are those of the mainland. The figures reach today or a couple of days ago, so the last days may have no data yet. For the highest and lowest hours of a given day, use get_demand; for the highest demand expected in the next hours, get_demand_forecast; for prices, get_prices; for the total and the emission-free generation by hour, get_generation. It does not cover minimums, other forecasts or records by technology.',
      inputSchema: {
        required: ['metric'],
        properties: {
          metric: {
            enum: ['demand', 'renewable_generation', 'emission_free_generation'],
            description:
              'What to look for the highest value of: "demand", the electricity consumed; "renewable_generation", the electricity generated from renewable sources; or "emission_free_generation", the electricity generated without emitting CO2, which is the renewable one and nuclear.',
          },
          region: {
            enum: ['spain', 'mainland', 'canary_islands', 'balearic_islands', 'ceuta', 'melilla'],
            default: 'spain',
            description:
              'Part of Spain. "spain", the default, is the whole country. "mainland", "canary_islands", "balearic_islands", "ceuta" and "melilla" are its electricity systems. There is no data for autonomous communities.',
          },
          period: {
            description:
              'Range of days to look for the peak in, in Madrid time. Leave it out for the all-time record. It must cover whole months, or whole years with granularity "year", and the current one can end today. It can start on 2011-01-01 at the earliest, or on 2014-01-01 for "emission_free_generation". Limits: 24 months, or 5 years with granularity "year".',
            required: ['start', 'end'],
            properties: {
              start: { description: 'First day, as YYYY-MM-DD.' },
              end: { description: 'Last day, included, as YYYY-MM-DD.' },
            },
          },
          granularity: {
            enum: ['month', 'year'],
            description:
              'Size of each point, to also get the peaks of each month ("month") or each year ("year") of the period. It needs a "period". Leave it out for only the peaks of the whole period.',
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

    const powerFields = {
      time: {
        description: 'Moment of the peak, to the minute, in ISO 8601 with the Madrid offset.',
      },
      power: {
        description: 'Power being consumed at that moment. It is a rate, not an amount of energy.',
      },
    };

    const hourFields = {
      time: { description: 'Start of the hour, in ISO 8601 with the Madrid offset.' },
      energy: { description: 'Electricity consumed in that hour.' },
    };

    const dayFields = {
      time: { description: 'Start of the day, in ISO 8601 with the Madrid offset.' },
      energy: {
        description:
          'Electricity consumed in that day, or generated in it from renewable sources or without emitting CO2, according to "metric".',
      },
    };

    expect(tool?.outputSchema).toMatchObject({
      required: ['metric', 'region'],
      properties: {
        metric: { description: 'What the peaks are the highest values of.' },
        region: { description: 'Part of Spain asked for. Each peak says which one it is about.' },
        period: {
          description:
            'Range of days asked for, in Madrid time. Absent when the peaks are all-time records.',
        },
        basis: {
          description:
            'What the figures of demand measure. "metered": electricity taken from the grid, once metered. Only compare figures with the same basis. Only for demand.',
        },
        power: {
          description:
            'Instant with the highest demand. Only for demand, in "spain" and "mainland".',
          properties: {
            region: {
              description:
                'Part of Spain with that power, here and in "points": always the mainland, the only one with this data.',
            },
            ...powerFields,
            unit: { description: 'Unit of "power", here and in "points".' },
            ...seasonsWith(powerFields),
          },
        },
        hour: {
          description:
            'Hour with the highest demand. Only for demand. In "canary_islands", "balearic_islands", "ceuta" and "melilla", a period only has it from 2016-01-01 on: if it starts before, this is the highest hour since that day, and if it ends before, this is absent.',
          properties: {
            region: {
              description:
                'Part of Spain that consumed it, here and in "points". For "spain", it is that of "mainland".',
            },
            ...hourFields,
            unit: { description: 'Unit of "energy", here and in "points".' },
            ...seasonsWith(hourFields),
          },
        },
        day: {
          description:
            'Day with the highest demand, renewable generation or emission-free generation. The first one if several tie.',
          properties: {
            region: {
              description:
                'Part of Spain that consumed or generated it, here and in "points". The all-time records of demand and of emission-free generation of "spain" are those of "mainland".',
            },
            ...dayFields,
            unit: { description: 'Unit of "energy", here and in "points".' },
            winter: {
              description:
                'All-time record of the months from October to May. Only without a period, and not for emission-free generation, which has none.',
              properties: dayFields,
            },
            summer: {
              description:
                'All-time record of the months from June to September. Only without a period, and not for emission-free generation, which has none.',
              properties: dayFields,
            },
          },
        },
        granularity: { description: 'Size of each point. Only when it was asked for.' },
        points: {
          description:
            'Peaks of each month or year, in order. The peaks of the whole period, outside "points", are the highest of these. Only with a granularity. A month or a year with no figures is left out.',
          items: {
            required: ['time'],
            properties: {
              time: {
                description:
                  'Start of the month or the year, in ISO 8601 with the Madrid offset. Each peak has its own "time".',
              },
              power: {
                description:
                  'Instant with the highest demand of the month or the year, with the region and the unit of the "power" of the whole period. Absent when it has no figure.',
                properties: powerFields,
              },
              hour: {
                description:
                  'Hour with the highest demand of the month or the year, with the region and the unit of the "hour" of the whole period. Absent when it has no figure, such as before 2016 outside the mainland.',
                properties: hourFields,
              },
              day: {
                description:
                  'Day with the highest demand, renewable generation or emission-free generation of the month or the year, with the region and the unit of the "day" of the whole period. Absent when it has no figure.',
                properties: dayFields,
              },
              partial: {
                description:
                  'Present when the month or the year has days still to come, not published yet or not over at the last update: its peaks can still change, like those of a partial period.',
              },
            },
          },
        },
        partial: {
          description:
            'Present when the period has days still to come, not published yet or not over at the last update: its peaks are the highest so far, and can still change. For renewable and emission-free generation, the figure of today already includes the hours still to come, so the peak can also go down.',
        },
        missing: {
          description:
            'Days of the period with no daily data, such as those still to come or not published yet. Empty when nothing is missing. Absent for the all-time records.',
        },
      },
    });
  });

  test('accepts 24 whole months', async () => {
    respondWith(demandOf2026);

    const result = await getPeaks({
      metric: 'demand',
      period: { start: '2024-12-01', end: '2026-11-30' },
    });

    expect(result.structuredContent).toMatchObject({
      day: { time: '2026-07-23T00:00:00+02:00', energy: 879420.402 },
    });
  });
});
