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

import { storageSchema } from '../../redata/index.ts';
import { createServer } from '../../server.ts';

/**
 * Figures of a point, by the code of their indicator.
 */
type Figures = Readonly<Record<string, number>>;

const groups = {
  Total: ['10296', '10338'],
  Almacenamiento: [
    '1445',
    '1472',
    '2180',
    '2181',
    '10483',
    '1694',
    '1721',
    '2182',
    '2183',
    '10484',
  ],
  'Demanda en b.c.': ['1473', '1474', '10297', '1722', '10339'],
};

const madridTime = new Intl.DateTimeFormat('en', {
  timeZone: 'Europe/Madrid',
  timeZoneName: 'longOffset',
});

const startOf = (day: string) => {
  const offset = madridTime.format(new Date(day)).split('GMT')[1];

  return `${day}T00:00:00.000${offset}`;
};

const bodyWith = (figuresByDay: Readonly<Record<string, Figures>>, lastUpdate?: string) => {
  const valuesOf = (code: string) =>
    Object.entries(figuresByDay).flatMap(([day, figures]) => {
      const value = figures[code];

      return value === undefined ? [] : [{ value, datetime: startOf(day) }];
    });

  return {
    included: Object.entries(groups).map(([group, codes]) => ({
      id: group,
      attributes: {
        content: codes
          .map((id) => ({ id, attributes: { 'last-update': lastUpdate, values: valuesOf(id) } }))
          .filter(({ attributes }) => attributes.values.length > 0),
      },
    })),
  };
};

const respondWith = (bodies: Readonly<Record<string, unknown>>) =>
  spyOn(globalThis, 'fetch').mockImplementation(
    Object.assign(
      async (input: string | URL | Request) => {
        const url = new URL(input instanceof Request ? input.url : input);
        const { time_trunc: granularity, start_date: start } = Object.fromEntries(url.searchParams);
        const body =
          bodies[`${granularity} from ${start?.slice(0, 10)}`] ?? bodies[`${granularity}`];

        if (body === undefined) {
          throw new Error(`Unexpected request to ${url.href}.`);
        }

        return body instanceof Response ? body : Response.json(body);
      },
      { preconnect: () => {} },
    ),
  );

const noData = () =>
  Response.json(
    { errors: [{ status: '502', description: 'No hay datos para los filtros seleccionados.' }] },
    { status: 502 },
  );

const dayWithoutBatteries: Figures = {
  '10296': 700000,
  '1445': 10000,
  '1472': -20000,
  '10483': -10000,
};

const dayWithBatteries: Figures = {
  ...dayWithoutBatteries,
  '2180': 28.5,
  '2181': -900,
  '10483': -10871.5,
};

const dayInMilliseconds = 86_400_000;

const eachDay = (start: string, end: string, figures: Figures) => {
  const first = Date.parse(start);
  const length = (Date.parse(end) - first) / dayInMilliseconds + 1;

  return Object.fromEntries(
    Array.from({ length }, (_, index) => [
      new Date(first + index * dayInMilliseconds).toISOString().slice(0, 10),
      figures,
    ]),
  );
};

const lastDays = bodyWith({
  '2026-10-26': dayWithBatteries,
  '2026-12-10': dayWithBatteries,
  '2026-12-23': dayWithoutBatteries,
});

const galicianMonths = bodyWith({
  '2025-01-01': { '10338': 2655053.236, '1694': 20338.728, '1721': -84521.452 },
  '2026-08-01': { '10338': 1046402.271, '1694': 38130.359, '1721': -75222.47 },
});

const catalanMonths = bodyWith({
  '2025-01-01': {
    '10338': 3525783.872,
    '10484': -16067.334,
    '1722': 518192.274,
    '10339': 4027908.812,
  },
  '2026-06-01': {
    '10338': 3393427.367,
    '10484': -21282.524,
    '1722': 537184.518,
    '10339': 3909329.361,
  },
  '2026-07-01': { '10338': 3700506.061, '10484': -10205.336, '10339': 3690300.725 },
  '2026-08-01': { '10338': 3550815.796, '10484': -10339.283, '10339': 3540476.513 },
});

const notPublished = (technology: string, start: string, end: string) => ({
  technology,
  flow: 'both',
  start,
  end,
  reason: 'not_published_yet',
});

const withoutFigures = (technology: string, start: string, end: string, flow = 'both') => ({
  technology,
  flow,
  start,
  end,
  reason: 'no_data',
});

const partialPointsOf = ({ structuredContent }: CallToolResult) =>
  storageSchema
    .parse(structuredContent)
    .points.filter(({ partial }) => partial)
    .map(({ time }) => time.slice(0, 10));

const textOf = ({ content }: CallToolResult) =>
  content.map((block) => (block.type === 'text' ? block.text : '')).join('\n');

describe('get_storage', () => {
  const client = new Client({ name: 'test', version: '1.0.0' });

  const getStorage = async (args: Readonly<Record<string, unknown>>) =>
    client.callTool({ name: 'get_storage', arguments: args });

  const findTool = async () => {
    const { tools } = await client.listTools();

    return tools.find(({ name }) => name === 'get_storage');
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

  test('returns what storage delivered and consumed in Spain in a year, by technology, and the balance', async () => {
    respondWith({
      'year from 2025-01-01': bodyWith({
        '2025-01-01': {
          '10296': 273195002.438,
          '1445': 5925223.248,
          '1472': -9154251.72,
          '2180': 7503.963,
          '2181': -8256.005,
          '10483': -3229780.514,
          '1474': -12794557.424,
          '10297': 257170665.082,
        },
      }),
      'year from 2025-04-01': noData(),
      'year from 2025-07-01': noData(),
      'year from 2025-10-01': noData(),
    });

    const result = await getStorage({
      period: { start: '2025-01-01', end: '2025-12-31' },
      granularity: 'year',
    });

    const total = { delivered: 5932727.211, consumed: 9162507.725, netConsumed: 3229780.514 };

    const technologies = {
      pumped_hydro: { delivered: 5925223.248, consumed: 9154251.72, netConsumed: 3229028.472 },
      batteries: { delivered: 7503.963, consumed: 8256.005, netConsumed: 752.042 },
    };

    expect(result.structuredContent).toEqual({
      region: 'spain',
      period: { start: '2025-01-01', end: '2025-12-31' },
      granularity: 'year',
      unit: 'MWh',
      total,
      technologies,
      balance: { generation: 273195002.438, netImports: -12794557.424, demand: 257170665.082 },
      points: [{ time: '2025-01-01T00:00:00+01:00', ...total, technologies }],
      missing: [],
    });
  });

  test('gives a negative net consumption when more was delivered than consumed', async () => {
    respondWith({
      'month from 2026-04-01': bodyWith({
        '2026-04-01': { '10296': 20479194.185, '2180': 4267.204, '2181': -3025.504 },
      }),
    });

    const result = await getStorage({
      period: { start: '2026-04-01', end: '2026-04-30' },
      granularity: 'month',
    });

    const technologies = {
      batteries: { delivered: 4267.204, consumed: 3025.504, netConsumed: -1241.7 },
    };

    expect(result.structuredContent).toMatchObject({
      technologies,
      points: [{ time: '2026-04-01T00:00:00+02:00', technologies }],
    });
  });

  test('adds the link with the Balearic Islands to the net imports of the mainland', async () => {
    respondWith({
      'month from 2026-01-01': bodyWith({
        '2026-01-01': {
          '10296': 24419542.496,
          '1473': -138536.266,
          '1474': -1066951.74,
          '10297': 22889191.021,
        },
      }),
    });

    const result = await getStorage({
      region: 'mainland',
      period: { start: '2026-01-01', end: '2026-01-31' },
      granularity: 'month',
    });

    expect(result.structuredContent).toHaveProperty('balance', {
      generation: 24419542.496,
      netImports: -1205488.006,
      demand: 22889191.021,
    });
  });

  test('gives only the exchanges with other countries as net imports of the mainland before its link with the Balearic Islands', async () => {
    respondWith({
      'month from 1990-01-01': bodyWith({
        '1990-01-01': { '10296': 12906889, '1474': -269297, '10297': 12568390 },
      }),
    });

    const result = await getStorage({
      region: 'mainland',
      period: { start: '1990-01-01', end: '1990-01-31' },
      granularity: 'month',
    });

    expect(result.structuredContent).toHaveProperty('balance', {
      generation: 12906889,
      netImports: -269297,
      demand: 12568390,
    });
  });

  test('gives the net imports of the Balearic Islands through their link with the mainland', async () => {
    respondWith({
      'month from 2026-01-01': bodyWith({
        '2026-01-01': { '10296': 362524.51, '1473': 138536.266, '10297': 501060.306 },
      }),
    });

    const result = await getStorage({
      region: 'balearic_islands',
      period: { start: '2026-01-01', end: '2026-01-31' },
      granularity: 'month',
    });

    expect(result.structuredContent).toHaveProperty('balance', {
      generation: 362524.51,
      netImports: 138536.266,
      demand: 501060.306,
    });
  });

  test('answers with the balance and no figures, not even zeros, where there is no storage', async () => {
    respondWith({
      'month from 2026-01-01': bodyWith({
        '2026-01-01': { '10296': 19173.944, '10297': 19173.944 },
      }),
    });

    const result = await getStorage({
      region: 'ceuta',
      period: { start: '2026-01-01', end: '2026-01-31' },
      granularity: 'month',
    });

    expect(JSON.parse(textOf(result))).toEqual({
      region: 'ceuta',
      period: { start: '2026-01-01', end: '2026-01-31' },
      granularity: 'month',
      unit: 'MWh',
      total: {},
      technologies: {},
      balance: { generation: 19173.944, demand: 19173.944 },
      points: [],
      missing: [
        withoutFigures('pumped_hydro', '2026-01-01', '2026-01-31'),
        withoutFigures('batteries', '2026-01-01', '2026-01-31'),
      ],
    });
  });

  test('gives the balance of an autonomous community, with its exchanges with the rest of Spain and abroad', async () => {
    respondWith({ month: catalanMonths });

    const result = await getStorage({
      region: 'catalonia',
      period: { start: '2025-01-01', end: '2025-01-31' },
      granularity: 'month',
    });

    expect(result.structuredContent).toMatchObject({
      total: { netConsumed: 16067.334 },
      points: [{ time: '2025-01-01T00:00:00+01:00', netConsumed: 16067.334 }],
    });
    expect(result.structuredContent).toHaveProperty('balance', {
      generation: 3525783.872,
      netImports: 518192.274,
      demand: 4027908.812,
    });
  });

  test('marks the balance of an autonomous community as partial, and not its storage, while some month has no exchanges', async () => {
    respondWith({ month: catalanMonths });

    const result = await getStorage({
      region: 'catalonia',
      period: { start: '2026-06-01', end: '2026-08-31' },
      granularity: 'month',
    });

    expect(result.structuredContent).toHaveProperty('balance', {
      generation: 10644749.224,
      netImports: 537184.518,
      demand: 11140106.599,
      partial: true,
    });
    expect(partialPointsOf(result)).toEqual([]);
  });

  test('answers with no figures and no error in an autonomous community without storage', async () => {
    respondWith({
      'month from 2024-01-01': bodyWith({
        '2024-01-01': { '10338': 104575.471, '1722': 2499761.743, '10339': 2604337.214 },
      }),
    });

    const result = await getStorage({
      region: 'madrid',
      period: { start: '2024-01-01', end: '2024-01-31' },
      granularity: 'month',
    });

    expect(JSON.parse(textOf(result))).toEqual({
      region: 'madrid',
      period: { start: '2024-01-01', end: '2024-01-31' },
      granularity: 'month',
      unit: 'MWh',
      total: {},
      technologies: {},
      balance: { generation: 104575.471, netImports: 2499761.743, demand: 2604337.214 },
      points: [],
      missing: [
        withoutFigures('pumped_hydro', '2024-01-01', '2024-01-31'),
        withoutFigures('batteries', '2024-01-01', '2024-01-31'),
      ],
    });
  });

  test('adds up the published figures of the balance, and marks it as partial, when some point has no demand', async () => {
    respondWith({
      'month from 2026-01-01': bodyWith({
        '2026-01-01': { '10296': 25591418.629, '1474': -1066951.74, '10297': 24199592.87 },
        '2026-02-01': { '10296': 21000000.5 },
      }),
    });

    const result = await getStorage({
      period: { start: '2026-01-01', end: '2026-02-28' },
      granularity: 'month',
    });

    expect(result.structuredContent).toHaveProperty('balance', {
      generation: 46591419.129,
      netImports: -1066951.74,
      demand: 24199592.87,
      partial: true,
    });
  });

  test('marks the current month as partial, and says from which day each technology is not published', async () => {
    respondWith({
      'month from 2026-12-01': bodyWith({
        '2026-12-01': {
          '10296': 19303785.27,
          '1445': 225314.008,
          '1472': -484068.479,
          '2180': 254.444,
          '2181': -7232.15,
          '10483': -265732.177,
          '1474': -1552007.132,
          '10297': 17485817.431,
        },
      }),
      day: lastDays,
    });

    const result = await getStorage({
      period: { start: '2026-12-01', end: '2026-12-25' },
      granularity: 'month',
    });

    const total = { delivered: 225568.452, consumed: 491300.629, netConsumed: 265732.177 };

    const technologies = {
      pumped_hydro: { delivered: 225314.008, consumed: 484068.479, netConsumed: 258754.471 },
      batteries: { delivered: 254.444, consumed: 7232.15, netConsumed: 6977.706 },
    };

    expect(result.structuredContent).toEqual({
      region: 'spain',
      period: { start: '2026-12-01', end: '2026-12-25' },
      granularity: 'month',
      unit: 'MWh',
      total,
      technologies,
      balance: {
        generation: 19303785.27,
        netImports: -1552007.132,
        demand: 17485817.431,
        partial: true,
      },
      points: [{ time: '2026-12-01T00:00:00+01:00', ...total, technologies, partial: true }],
      missing: [
        notPublished('pumped_hydro', '2026-12-24', '2026-12-25'),
        notPublished('batteries', '2026-12-11', '2026-12-25'),
      ],
    });
  });

  test('marks only the current year as partial, and says that batteries have no data before 2023', async () => {
    const figures = { '10296': 270000000, '1445': 4000000, '1472': -6000000 };

    respondWith({
      'year from 2022-01-01': bodyWith({ '2022-01-01': figures }),
      'year from 2023-01-01': bodyWith({
        '2023-01-01': { ...figures, '2180': 4052, '2181': -5000 },
      }),
      'year from 2024-01-01': bodyWith({
        '2024-01-01': { ...figures, '2180': 9243, '2181': -11418 },
      }),
      'year from 2025-01-01': bodyWith({
        '2025-01-01': { ...figures, '2180': 7504, '2181': -8256 },
      }),
      'year from 2026-01-01': bodyWith({
        '2026-01-01': { ...figures, '2180': 47065, '2181': -73556 },
      }),
      day: lastDays,
    });

    const result = await getStorage({
      period: { start: '2022-01-01', end: '2026-12-25' },
      granularity: 'year',
    });

    expect(result.structuredContent).toMatchObject({
      technologies: { batteries: { delivered: 67864, consumed: 98230, netConsumed: 30366 } },
      missing: [
        notPublished('pumped_hydro', '2026-12-24', '2026-12-25'),
        withoutFigures('batteries', '2022-01-01', '2022-12-31'),
        notPublished('batteries', '2026-12-11', '2026-12-25'),
      ],
    });
    expect(result.structuredContent).not.toHaveProperty('points[0].technologies.batteries');
    expect(partialPointsOf(result)).toEqual(['2026-01-01']);
  });

  test('says which days the batteries lack, and marks as partial only those days', async () => {
    respondWith({
      'day from 2026-12-09': bodyWith({
        '2026-12-09': dayWithBatteries,
        '2026-12-10': dayWithBatteries,
        '2026-12-11': dayWithoutBatteries,
        '2026-12-12': dayWithoutBatteries,
      }),
      day: lastDays,
    });

    const result = await getStorage({
      period: { start: '2026-12-09', end: '2026-12-12' },
      granularity: 'day',
    });

    expect(result.structuredContent).toMatchObject({
      total: { delivered: 40057, consumed: 81800, netConsumed: 41743 },
      technologies: {
        pumped_hydro: { delivered: 40000, consumed: 80000, netConsumed: 40000 },
        batteries: { delivered: 57, consumed: 1800, netConsumed: 1743 },
      },
      missing: [notPublished('batteries', '2026-12-11', '2026-12-12')],
    });
    expect(partialPointsOf(result)).toEqual(['2026-12-11', '2026-12-12']);
  });

  test('says that batteries are not published since the day after their last figure, whichever flow has it', async () => {
    const days = {
      '2026-12-07': { '10296': 24698.534, '2180': 0.001, '2181': -2.287 },
      '2026-12-08': { '10296': 23775.865, '2181': -0.157 },
      '2026-12-09': { '10296': 25040.991, '2181': -3.908 },
      '2026-12-10': { '10296': 25237.562, '2181': -0.577 },
      '2026-12-11': { '10296': 25483.983 },
      '2026-12-12': { '10296': 24345.651 },
    };

    respondWith({ day: bodyWith(days) });

    const result = await getStorage({
      region: 'canary_islands',
      period: { start: '2026-12-07', end: '2026-12-12' },
      granularity: 'day',
    });

    expect(result.structuredContent).toHaveProperty('missing', [
      withoutFigures('pumped_hydro', '2026-12-07', '2026-12-12'),
      withoutFigures('batteries', '2026-12-08', '2026-12-10', 'delivered'),
      notPublished('batteries', '2026-12-11', '2026-12-12'),
    ]);
  });

  test.each([
    [
      'partial while the batteries lack its last day',
      '2026-12-30',
      ['2026-12-01'],
      [notPublished('batteries', '2026-12-31', '2026-12-31')],
    ],
    ['whole once the batteries have all its days', '2026-12-31', [], []],
  ])('gives December in January as %s', async (_case, lastBatteryDay, partialPoints, missing) => {
    setSystemTime(new Date('2027-01-05T12:00:00+01:00'));
    respondWith({
      month: bodyWith({ '2026-12-01': dayWithBatteries }),
      day: bodyWith({
        ...eachDay('2026-12-01', '2027-01-03', dayWithoutBatteries),
        ...eachDay('2026-12-01', lastBatteryDay, dayWithBatteries),
      }),
    });

    const result = await getStorage({
      period: { start: '2026-12-01', end: '2026-12-31' },
      granularity: 'month',
    });

    expect(result.structuredContent).toHaveProperty('missing', missing);
    expect(partialPointsOf(result)).toEqual(partialPoints);
  });

  test('marks a day that was not over at the last update as partial, and the balance with it', async () => {
    respondWith({
      day: bodyWith(
        eachDay('2026-12-01', '2026-12-23', dayWithBatteries),
        '2026-12-23T11:38:05.000+01:00',
      ),
    });

    const result = await getStorage({
      period: { start: '2026-12-22', end: '2026-12-23' },
      granularity: 'day',
    });

    expect(result.structuredContent).toMatchObject({ balance: { partial: true }, missing: [] });
    expect(partialPointsOf(result)).toEqual(['2026-12-23']);
  });

  test('gives the balance of a period as whole when all its days were over at the last update', async () => {
    respondWith({
      day: bodyWith(
        eachDay('2026-12-01', '2026-12-23', { ...dayWithBatteries, '10297': 689128.5 }),
        '2026-12-23T11:38:05.000+01:00',
      ),
    });

    const result = await getStorage({
      period: { start: '2026-12-21', end: '2026-12-22' },
      granularity: 'day',
    });

    expect(result.structuredContent).toHaveProperty('balance', {
      generation: 1400000,
      demand: 1378257,
    });
    expect(partialPointsOf(result)).toEqual([]);
  });

  test.each([
    ['partial when it was last updated on its last day', '2026-11-30T18:29:30.000+01:00', true],
    ['whole when it was updated after its last day', '2026-12-01T11:38:05.000+01:00', false],
  ])('gives the month just finished as %s', async (_case, lastUpdate, isPartial) => {
    setSystemTime(new Date('2026-12-02T12:00:00+01:00'));

    const figures = { ...dayWithBatteries, '10297': 689128.5 };

    respondWith({
      month: bodyWith({ '2026-11-01': figures }),
      day: bodyWith(eachDay('2026-10-03', '2026-11-30', figures), lastUpdate),
    });

    const result = await getStorage({
      period: { start: '2026-11-01', end: '2026-11-30' },
      granularity: 'month',
    });

    const { balance, points, missing } = storageSchema.parse(result.structuredContent);

    expect(balance.partial ?? false).toBe(isPartial);
    expect(points.map(({ partial }) => partial ?? false)).toEqual([isPartial]);
    expect(missing).toEqual([]);
  });

  test('marks the current month of an autonomous community as partial once it has figures', async () => {
    const figures = {
      '10338': 3393427.367,
      '1694': 15445.341,
      '1721': -26541.91,
      '1722': 537184.518,
      '10339': 3909329.361,
    };

    respondWith({ month: bodyWith({ '2026-11-01': figures, '2026-12-01': figures }) });

    const result = await getStorage({
      region: 'catalonia',
      period: { start: '2026-11-01', end: '2026-12-25' },
      granularity: 'month',
    });

    expect(result.structuredContent).toMatchObject({ balance: { partial: true } });
    expect(partialPointsOf(result)).toEqual(['2026-12-01']);
  });

  test('gives a missing figure as absent, with the published net consumption, and a published zero as a zero', async () => {
    respondWith({
      'month from 2026-01-01': bodyWith({
        '2026-01-01': { '10296': 770559.799, '2180': 0, '2181': -10.08, '10483': -10.08 },
        '2026-02-01': { '10296': 700000.5, '2181': -14.559, '10483': -14.559 },
      }),
    });

    const result = await getStorage({
      region: 'canary_islands',
      period: { start: '2026-01-01', end: '2026-02-28' },
      granularity: 'month',
    });

    expect(JSON.parse(textOf(result))).toMatchObject({
      total: { delivered: 0, consumed: 24.639, netConsumed: 24.639 },
      points: [
        { delivered: 0, consumed: 10.08, netConsumed: 10.08 },
        { consumed: 14.559, netConsumed: 14.559 },
      ],
      missing: [
        withoutFigures('pumped_hydro', '2026-01-01', '2026-02-28'),
        withoutFigures('batteries', '2026-02-01', '2026-02-28', 'delivered'),
      ],
    });
    expect(JSON.parse(textOf(result)).points[1]).toEqual({
      time: '2026-02-01T00:00:00+01:00',
      consumed: 14.559,
      netConsumed: 14.559,
      technologies: { batteries: { consumed: 14.559 } },
    });
  });

  test('gives no net consumption of a point whose balance is not published, and adds up those that are', async () => {
    respondWith({
      'month from 2024-01-01': bodyWith({
        '2024-01-01': { '10296': 700000, '1445': 100.5, '1472': -300.75, '10483': -200.25 },
        '2024-02-01': { '10296': 700000, '1445': 50.5, '1472': -80.75 },
      }),
    });

    const result = await getStorage({
      period: { start: '2024-01-01', end: '2024-02-29' },
      granularity: 'month',
    });

    expect(JSON.parse(textOf(result))).toMatchObject({
      total: { delivered: 151, consumed: 381.5, netConsumed: 200.25 },
      points: [{ netConsumed: 200.25 }, { delivered: 50.5, consumed: 80.75 }],
    });
    expect(JSON.parse(textOf(result))).not.toHaveProperty('points[1].netConsumed');
  });

  test('says that a technology with no data is not published only since the generation is not', async () => {
    const day = { '10296': 700.5, '10297': 700.5 };

    respondWith({ day: bodyWith({ '2026-12-22': day, '2026-12-23': day }) });

    const result = await getStorage({
      region: 'ceuta',
      period: { start: '2026-12-22', end: '2026-12-25' },
      granularity: 'day',
    });

    expect(result.structuredContent).toMatchObject({
      balance: { generation: 1401, demand: 1401 },
      points: [],
      missing: [
        withoutFigures('pumped_hydro', '2026-12-22', '2026-12-23'),
        notPublished('pumped_hydro', '2026-12-24', '2026-12-25'),
        withoutFigures('batteries', '2026-12-22', '2026-12-23'),
        notPublished('batteries', '2026-12-24', '2026-12-25'),
      ],
    });
  });

  test('does not mark as partial the published months of an autonomous community', async () => {
    respondWith({
      'month from 2026-07-01': bodyWith({
        '2026-07-01': { '10338': 1000000.5, '1694': 30000.5, '1721': -70000.5 },
        '2026-08-01': { '10338': 1046402.271, '1694': 38130.359, '1721': -75222.47 },
      }),
      month: galicianMonths,
    });

    const result = await getStorage({
      region: 'galicia',
      period: { start: '2026-07-01', end: '2026-09-30' },
      granularity: 'month',
    });

    expect(partialPointsOf(result)).toEqual([]);
    expect(result.structuredContent).toHaveProperty('missing', [
      notPublished('pumped_hydro', '2026-09-01', '2026-09-30'),
      withoutFigures('batteries', '2026-07-01', '2026-08-31'),
      notPublished('batteries', '2026-09-01', '2026-09-30'),
    ]);
  });

  test('says from which month an autonomous community is not published in the current year', async () => {
    respondWith({
      'year from 2026-01-01': bodyWith({
        '2026-01-01': {
          '10338': 12729895.673,
          '1694': 237599.978,
          '1721': -604705.388,
          '2182': 4234.326,
          '2183': -4781.704,
          '10484': -367652.788,
        },
      }),
      month: galicianMonths,
    });

    const result = await getStorage({
      region: 'galicia',
      period: { start: '2026-01-01', end: '2026-12-25' },
      granularity: 'year',
    });

    expect(result.structuredContent).toMatchObject({
      total: { delivered: 241834.304, consumed: 609487.092, netConsumed: 367652.788 },
      points: [{ partial: true }],
      missing: [
        notPublished('pumped_hydro', '2026-09-01', '2026-12-25'),
        notPublished('batteries', '2026-09-01', '2026-12-25'),
      ],
    });
  });

  test.each([
    [31, '2024-03-31', true],
    [32, '2024-04-01', false],
  ])(
    'gives the technologies of each point in a period of up to 31 points: %i',
    async (_points, end, isDetailed) => {
      respondWith({
        'day from 2024-03-01': bodyWith({ '2024-03-01': dayWithBatteries }),
        'day from 2024-04-01': noData(),
      });

      const result = await getStorage({
        period: { start: '2024-03-01', end },
        granularity: 'day',
      });

      const [point] = storageSchema.parse(result.structuredContent).points;

      expect(point?.technologies).toEqual(
        isDetailed
          ? {
              pumped_hydro: { delivered: 10000, consumed: 20000, netConsumed: 10000 },
              batteries: { delivered: 28.5, consumed: 900, netConsumed: 871.5 },
            }
          : undefined,
      );
    },
  );

  test('explains until which day there is data when none of the period is published yet, and suggests a period that has it', async () => {
    respondWith({
      'day from 2026-12-24': noData(),
      'day from 2026-12-23': bodyWith({ '2026-12-23': dayWithoutBatteries }),
      day: lastDays,
    });

    const error = await getStorage({
      period: { start: '2026-12-24', end: '2026-12-25' },
      granularity: 'day',
    });
    const answer = await getStorage({
      period: { start: '2026-12-23', end: '2026-12-23' },
      granularity: 'day',
    });

    expect(error.isError).toBe(true);
    expect(textOf(error)).toBe(
      'There is no storage data for "spain" from 2026-12-24 to 2026-12-25 yet. It is published a few days late, and the last day with data is 2026-12-23. Use an earlier period, such as 2026-12-23 to 2026-12-23.',
    );
    expect(answer.structuredContent).toMatchObject({
      points: [{ time: '2026-12-23T00:00:00+01:00' }],
    });
  });

  test('explains until which month there is data of an autonomous community, and suggests a period that has it', async () => {
    respondWith({
      'month from 2026-09-01': noData(),
      'month from 2026-08-01': bodyWith({
        '2026-08-01': { '10338': 1046402.271, '1694': 38130.359, '1721': -75222.47 },
      }),
      month: galicianMonths,
    });

    const error = await getStorage({
      region: 'galicia',
      period: { start: '2026-09-01', end: '2026-09-30' },
      granularity: 'month',
    });
    const answer = await getStorage({
      region: 'galicia',
      period: { start: '2026-08-01', end: '2026-08-31' },
      granularity: 'month',
    });

    expect(error.isError).toBe(true);
    expect(textOf(error)).toBe(
      'There is no storage data for "galicia" from 2026-09-01 to 2026-09-30 yet. Autonomous communities are published about four months late, and the last day with data is 2026-08-31. Use an earlier period, such as 2026-08-01 to 2026-08-31.',
    );
    expect(answer.structuredContent).toMatchObject({
      points: [{ time: '2026-08-01T00:00:00+02:00' }],
    });
  });

  test.each([
    [
      'cuts a month',
      { period: { start: '2026-01-15', end: '2026-02-28' }, granularity: 'month' },
      'The period cuts a month. With granularity "month" it must cover whole months: use 2026-01-01 to 2026-02-28, or granularity "day" for the exact days.',
    ],
    [
      'is too long',
      { period: { start: '2020-01-01', end: '2025-12-31' }, granularity: 'year' },
      'The period has 6 years, and the limit with granularity "year" is 5. Use a shorter period, or split it into several calls.',
    ],
    [
      'starts before the data of Spain',
      { period: { start: '2006-01-01', end: '2007-12-31' }, granularity: 'year' },
      'Storage data for "spain" with granularity "year" starts on 2007-01-01. Use that date or a later one as "start".',
    ],
    [
      'starts before the data of an autonomous community',
      {
        region: 'galicia',
        period: { start: '2010-01-01', end: '2011-12-31' },
        granularity: 'month',
      },
      'Storage data for "galicia" with granularity "month" starts on 2011-01-01. Use that date or a later one as "start".',
    ],
    [
      'is by day in an autonomous community',
      {
        region: 'galicia',
        period: { start: '2026-01-01', end: '2026-01-31' },
        granularity: 'day',
      },
      'There is no daily data for autonomous communities such as "galicia". Use granularity "month" or "year", or one of these regions: spain, mainland, canary_islands, balearic_islands, ceuta, melilla.',
    ],
  ])('explains what to change when the period %s', async (_case, args, message) => {
    const fetch = respondWith({});

    const result = await getStorage(args);

    expect(result.isError).toBe(true);
    expect(textOf(result)).toBe(message);
    expect(fetch).not.toHaveBeenCalled();
  });

  test('tells the LLM when to use it and how to fill it in', async () => {
    expect(await findTool()).toMatchObject({
      description:
        'How much electricity storage gave back to the grid and took from it in Spain, or in one part of it, over a period: pumped hydro and batteries, the net consumption, and the evolution by day, month or year. Use it for questions about batteries, pumped storage or pumping, whether batteries are growing, or why generation does not match demand: "balance" has the generation, the net imports and the demand of the period, and demand = generation - total.netConsumed + netImports. What storage delivers is not new generation: it was generated before, and get_generation already counts it, so never add them. Do not work out an efficiency by dividing "delivered" by "consumed": some electricity is still stored. The figures of Spain and its electricity systems reach today or a couple of days ago, except those of batteries, which have data since 2023 and arrive about two weeks late: check "partial" and "missing", and to see whether they grow, compare whole months or the same months of each year. To compare the generation, the demand or the net imports of autonomous communities, or rank regions by them, use get_region_comparison, which has them all in one call. To compare the storage of several regions, or any figure over time or with "spain" or "mainland", call this tool once for each. For the generation mix, use get_generation; for demand alone, get_demand; for each country, get_exchanges; for the evolution of the link with the Balearic Islands, get_balearic_link; for the electricity lost in the transmission grid, get_transmission_losses. It does not cover installed power or capacity, hourly data, individual plants, forecasts or records.',
      inputSchema: {
        required: ['period', 'granularity'],
        properties: {
          region: {
            default: 'spain',
            description:
              'Part of Spain. "spain", the default, is the whole country. "mainland", "canary_islands", "balearic_islands", "ceuta" and "melilla" have data by day, month and year. The data of all of them reaches today or a couple of days ago, except that of batteries, about two weeks late. Autonomous communities have data by month and year only, published about four months late, and about six in the case of the exchanges of "balance".',
          },
          period: {
            description:
              'Range of days, in Madrid time. With granularity "month" or "year" it must cover whole months or years, and the current one can end today. Limits: 366 days, 24 months or 5 years. Data starts in 2011 by day. By month and year it starts in 2007, except in "mainland", in 1990, in "canary_islands" and "balearic_islands", in 2006, and in the autonomous communities, in 2011.',
            required: ['start', 'end'],
          },
          granularity: {
            enum: ['day', 'month', 'year'],
            description: 'Size of each point: "day", "month" or "year".',
          },
        },
      },
      annotations: { readOnlyHint: true, openWorldHint: true },
    });
  });

  test('describes every field of the answer', async () => {
    const figures = {
      delivered: {
        description:
          'Electricity that storage gave back to the grid, as a positive number. It is not new generation. Absent when there is no figure, which is not a zero.',
      },
      consumed: {
        description:
          'Electricity taken from the grid to pump water or charge batteries, as a positive number. Absent when there is no figure, which is not a zero.',
      },
      netConsumed: {
        description:
          'Electricity that storage took from the grid minus the electricity it gave back. Positive: it took more, which is the usual case. Negative: it gave back more. It is not a measure of losses. For all the storage together it has its own figure, also when "delivered" or "consumed" is absent. For one technology, it is absent when either of them is.',
      },
    };

    const tool = await findTool();

    expect(tool?.outputSchema).toMatchObject({
      properties: {
        region: { description: 'Part of Spain.' },
        period: { description: 'Range of days, in Madrid time.' },
        granularity: { description: 'Size of each point.' },
        unit: { description: 'Unit of all the figures.' },
        total: {
          description:
            'Pumped hydro and batteries together, in all the points. It does not include what is in "missing".',
          properties: figures,
        },
        technologies: {
          description:
            'Figures of each technology in all the points together: "pumped_hydro" are the plants that pump water up to generate with it later. A technology that is not listed has no figures in the period: see "missing".',
          additionalProperties: { properties: figures },
        },
        balance: {
          description:
            'Why generation does not match demand, in the days of the period published so far: demand = generation - total.netConsumed + netImports, leaving out the figures that are absent.',
          properties: {
            generation: {
              description: 'Electricity generated. It does not include what storage delivered.',
            },
            netImports: {
              description:
                'Electricity that entered the region minus the electricity that left it: through its links with other countries, through the link between them for "mainland" and "balearic_islands", and with the rest of Spain and abroad for autonomous communities. Positive: more entered than left. Absent when there is no figure, such as in "canary_islands", "ceuta" and "melilla", which have no links.',
            },
            demand: {
              description:
                'Electricity demand. It does not include what storage took from the grid. Absent when there is no figure.',
            },
            partial: {
              description:
                'Present when the balance is not whole: some days are not published yet or were not over at the last update, some point has no demand, or an autonomous community has months without exchanges, whose demand does not include them yet. The figures only cover the data there is.',
            },
          },
        },
        points: {
          description: 'Storage over time, in order. A point with no storage figures is left out.',
          items: {
            properties: {
              ...figures,
              time: { description: 'Start of the point, in ISO 8601 with the Madrid offset.' },
              technologies: {
                description:
                  'Figures of each technology in the point. Present when the period has 31 points or fewer. A technology with no figures in the point is left out.',
              },
              partial: {
                description:
                  'Present when the figures of the point are not complete yet: some of its days are not published, which "missing" lists, or were not over at the last update. Its figures, and those of the whole period, will change.',
              },
            },
          },
        },
        missing: {
          description:
            'Parts of the period with no data, for each technology. Empty when nothing is missing.',
          items: {
            properties: {
              technology: { description: 'Technology whose data is missing.' },
              flow: {
                description: 'Figure that is missing: "delivered", "consumed" or "both".',
              },
              start: { description: 'First day, as YYYY-MM-DD.' },
              end: { description: 'Last day, included, as YYYY-MM-DD.' },
              reason: {
                description:
                  'Why it is missing. "not_published_yet": the days are recent or still to come. "no_data": there is no figure for those days, because the region has no such storage or its figure was not published, which is not the same as a zero.',
              },
            },
          },
        },
      },
    });
  });
});
