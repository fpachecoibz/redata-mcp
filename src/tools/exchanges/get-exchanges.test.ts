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

/**
 * Values of an indicator, by the start of the point.
 */
type Values = Readonly<Record<string, number>>;

const addUpEachPoint = (exports: Values, imports: Values): Values =>
  Object.fromEntries(
    Object.keys({ ...exports, ...imports }).map((datetime) => [
      datetime,
      (exports[datetime] ?? 0) + (imports[datetime] ?? 0),
    ]),
  );

const indicatorWith = (id: string, values: Values, lastUpdate?: string | number) => ({
  id,
  attributes: {
    'last-update': lastUpdate,
    values: Object.entries(values).map(([datetime, value]) => ({ value, datetime })),
  },
});

const borderWith = (
  balanceId: string,
  exports: Values,
  imports: Values,
  balance = addUpEachPoint(exports, imports),
) => ({
  included: [
    indicatorWith('10310', exports),
    indicatorWith('10309', imports),
    indicatorWith(balanceId, balance),
  ],
});

const repeat = (value: number, points: readonly string[]): Values =>
  Object.fromEntries(points.map((point) => [point, value]));

const scheduledWithFrance = (points: readonly string[]) => ({
  included: [
    indicatorWith('102', repeat(-10, points)),
    indicatorWith('98', repeat(40, points)),
    indicatorWith('Francia', repeat(30, points)),
  ],
});

/**
 * Indicators of a group, as REData gives them.
 */
type Indicators = ReadonlyArray<ReturnType<typeof indicatorWith>>;

const inGroups = (groups: Readonly<Record<string, Indicators>>) => ({
  included: Object.entries(groups).map(([id, content]) => ({
    id,
    attributes: { title: id, content },
  })),
});

const lastScheduledDays = (days: readonly string[], lastUpdate: string) =>
  inGroups({
    Francia: [
      indicatorWith('102', repeat(-10, days), lastUpdate),
      indicatorWith('98', repeat(40, days), lastUpdate),
      indicatorWith('Francia', repeat(30, days), lastUpdate),
    ],
  });

const publishedUntil = (day: string) =>
  borderWith(
    'Intercambios',
    { [`${day}T00:00:00.000+01:00`]: -87307.326 },
    { [`${day}T00:00:00.000+01:00`]: 26489.888 },
  );

const unpublished = (country: string, start: string, end: string) => ({
  country,
  flow: 'both',
  start,
  end,
  reason: 'not_published_yet',
});

const respondWith = (bodies: Readonly<Record<string, unknown>>) =>
  spyOn(globalThis, 'fetch').mockImplementation(
    Object.assign(
      async (input: string | URL | Request) => {
        const url = new URL(input instanceof Request ? input.url : input);
        const widget = url.pathname.replace('/es/datos/intercambios/', '');
        const body = bodies[widget];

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

const textOf = ({ content }: CallToolResult) =>
  content.map((block) => (block.type === 'text' ? block.text : '')).join('\n');

describe('get_exchanges', () => {
  const client = new Client({ name: 'test', version: '1.0.0' });

  const getExchanges = async (args: Readonly<Record<string, unknown>>) =>
    client.callTool({ name: 'get_exchanges', arguments: args });

  const findTool = async () => {
    const { tools } = await client.listTools();

    return tools.find(({ name }) => name === 'get_exchanges');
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

  test('returns the exchanges with one country by month, with their total', async () => {
    respondWith({
      'francia-frontera': borderWith(
        'Francia',
        {
          '2023-10-01T00:00:00.000+02:00': -434909.499,
          '2023-11-01T00:00:00.000+01:00': -800000.5,
        },
        {
          '2023-10-01T00:00:00.000+02:00': 914786.953,
          '2023-11-01T00:00:00.000+01:00': 500000.25,
        },
      ),
    });

    const result = await getExchanges({
      country: 'france',
      period: { start: '2023-10-01', end: '2023-11-30' },
      granularity: 'month',
    });

    expect(result.structuredContent).toEqual({
      country: 'france',
      period: { start: '2023-10-01', end: '2023-11-30' },
      granularity: 'month',
      unit: 'MWh',
      total: { imports: 1414787.203, exports: 1234909.999, netImports: 179877.204 },
      points: [
        {
          time: '2023-10-01T00:00:00+02:00',
          imports: 914786.953,
          exports: 434909.499,
          netImports: 479877.454,
        },
        {
          time: '2023-11-01T00:00:00+01:00',
          imports: 500000.25,
          exports: 800000.5,
          netImports: -300000.25,
        },
      ],
      missing: [],
    });
  });

  test('returns the total of Spain and each country when no country is given', async () => {
    const start = '2024-01-01T00:00:00.000+01:00';

    respondWith({
      'francia-frontera': borderWith('Francia', { [start]: -4000.5 }, { [start]: 9000.25 }),
      'portugal-frontera': borderWith('Portugal', { [start]: -12000 }, { [start]: 2000 }),
      'marruecos-frontera': borderWith('Marruecos', { [start]: -3000 }, { [start]: 10.5 }),
      'andorra-frontera': borderWith('Andorra', { [start]: -200 }, { [start]: 0 }),
    });

    const result = await getExchanges({
      period: { start: '2024-01-01', end: '2024-12-31' },
      granularity: 'year',
    });

    const total = { imports: 11010.75, exports: 19200.5, netImports: -8189.75 };
    const countries = {
      france: { imports: 9000.25, exports: 4000.5, netImports: 4999.75 },
      portugal: { imports: 2000, exports: 12000, netImports: -10000 },
      morocco: { imports: 10.5, exports: 3000, netImports: -2989.5 },
      andorra: { imports: 0, exports: 200, netImports: -200 },
    };

    expect(result.structuredContent).toEqual({
      country: 'all',
      period: { start: '2024-01-01', end: '2024-12-31' },
      granularity: 'year',
      unit: 'MWh',
      total,
      countries,
      points: [{ time: '2024-01-01T00:00:00+01:00', ...total, countries }],
      missing: [],
    });
  });

  test('gives the published balance, and adds it up by country, by point and in the period', async () => {
    const january = '2024-01-01T00:00:00.000+01:00';
    const february = '2024-02-01T00:00:00.000+01:00';

    respondWith({
      'francia-frontera': borderWith(
        'Francia',
        { [january]: -100, [february]: -100 },
        { [january]: 300, [february]: 300 },
        { [january]: 205.5, [february]: 199 },
      ),
      'portugal-frontera': borderWith(
        'Portugal',
        { [january]: -50 },
        { [january]: 10 },
        { [january]: -41 },
      ),
      'marruecos-frontera': { included: [] },
      'andorra-frontera': { included: [] },
    });

    const result = await getExchanges({
      period: { start: '2024-01-01', end: '2024-02-29' },
      granularity: 'month',
    });

    expect(result.structuredContent).toMatchObject({
      total: { imports: 610, exports: 250, netImports: 363.5 },
      countries: {
        france: { imports: 600, exports: 200, netImports: 404.5 },
        portugal: { imports: 10, exports: 50, netImports: -41 },
      },
      points: [
        {
          netImports: 164.5,
          countries: { france: { netImports: 205.5 }, portugal: { netImports: -41 } },
        },
        { netImports: 199, countries: { france: { netImports: 199 } } },
      ],
    });
  });

  test('leaves out a flow with no data, but not a zero, and keeps the published balance of its point', async () => {
    respondWith({
      'marruecos-frontera': borderWith(
        'Marruecos',
        {
          '2010-05-01T00:00:00.000+02:00': -300000,
          '2010-06-01T00:00:00.000+02:00': -402306,
          '2010-07-01T00:00:00.000+02:00': -437763,
        },
        { '2010-05-01T00:00:00.000+02:00': 0, '2010-06-01T00:00:00.000+02:00': 21 },
      ),
    });

    const result = await getExchanges({
      country: 'morocco',
      period: { start: '2010-05-01', end: '2010-07-31' },
      granularity: 'month',
    });

    expect(result.structuredContent).toMatchObject({
      total: { imports: 21, exports: 1140069, netImports: -1140048 },
      missing: [
        {
          country: 'morocco',
          flow: 'imports',
          start: '2010-07-01',
          end: '2010-07-31',
          reason: 'no_data',
        },
      ],
    });
    expect(result.structuredContent).toHaveProperty('points', [
      { time: '2010-05-01T00:00:00+02:00', imports: 0, exports: 300000, netImports: -300000 },
      { time: '2010-06-01T00:00:00+02:00', imports: 21, exports: 402306, netImports: -402285 },
      { time: '2010-07-01T00:00:00+02:00', exports: 437763, netImports: -437763 },
    ]);
  });

  test('leaves out the balance when it is not published, although both flows are', async () => {
    respondWith({
      'marruecos-frontera': borderWith(
        'Marruecos',
        { '2010-07-01T00:00:00.000+02:00': -437763 },
        { '2010-07-01T00:00:00.000+02:00': 21 },
        {},
      ),
    });

    const result = await getExchanges({
      country: 'morocco',
      period: { start: '2010-07-01', end: '2010-07-31' },
      granularity: 'month',
    });

    expect(result.structuredContent).toHaveProperty('total', { imports: 21, exports: 437763 });
    expect(result.structuredContent).toHaveProperty('points', [
      { time: '2010-07-01T00:00:00+02:00', imports: 21, exports: 437763 },
    ]);
  });

  test('gives a balance published without its flows, and lists both flows as missing', async () => {
    respondWith({
      'marruecos-frontera': borderWith(
        'Marruecos',
        {},
        {},
        { '2010-07-01T00:00:00.000+02:00': -437763 },
      ),
    });

    const result = await getExchanges({
      country: 'morocco',
      period: { start: '2010-07-01', end: '2010-07-31' },
      granularity: 'month',
    });

    expect(result.structuredContent).toHaveProperty('points', [
      { time: '2010-07-01T00:00:00+02:00', netImports: -437763 },
    ]);
    expect(result.structuredContent).toHaveProperty('missing', [
      {
        country: 'morocco',
        flow: 'both',
        start: '2010-07-01',
        end: '2010-07-31',
        reason: 'no_data',
      },
    ]);
  });

  test('leaves out the exports of a point with only imports, and lists them as missing', async () => {
    respondWith({
      'marruecos-frontera': borderWith(
        'Marruecos',
        { '2010-05-01T00:00:00.000+02:00': -300000 },
        { '2010-05-01T00:00:00.000+02:00': 40, '2010-06-01T00:00:00.000+02:00': 21 },
      ),
    });

    const result = await getExchanges({
      country: 'morocco',
      period: { start: '2010-05-01', end: '2010-06-30' },
      granularity: 'month',
    });

    expect(result.structuredContent).toHaveProperty('points', [
      { time: '2010-05-01T00:00:00+02:00', imports: 40, exports: 300000, netImports: -299960 },
      { time: '2010-06-01T00:00:00+02:00', imports: 21, netImports: 21 },
    ]);
    expect(result.structuredContent).toHaveProperty('missing', [
      {
        country: 'morocco',
        flow: 'exports',
        start: '2010-06-01',
        end: '2010-06-30',
        reason: 'no_data',
      },
    ]);
  });

  test('keeps the points in order when the first one has only one flow', async () => {
    respondWith({
      'marruecos-frontera': borderWith(
        'Marruecos',
        { '2010-07-01T00:00:00.000+02:00': -437763, '2010-08-01T00:00:00.000+02:00': -486102 },
        { '2010-08-01T00:00:00.000+02:00': 5 },
      ),
    });

    const result = await getExchanges({
      country: 'morocco',
      period: { start: '2010-07-01', end: '2010-08-31' },
      granularity: 'month',
    });

    expect(result.structuredContent).toHaveProperty('points', [
      { time: '2010-07-01T00:00:00+02:00', exports: 437763, netImports: -437763 },
      { time: '2010-08-01T00:00:00+02:00', imports: 5, exports: 486102, netImports: -486097 },
    ]);
  });

  test('leaves out a point with no data and lists it as missing', async () => {
    respondWith({
      'andorra-frontera': borderWith(
        'Andorra',
        { '2003-05-01T00:00:00.000+02:00': -1929, '2003-07-01T00:00:00.000+02:00': -434 },
        { '2003-05-01T00:00:00.000+02:00': 0, '2003-07-01T00:00:00.000+02:00': 0 },
      ),
    });

    const result = await getExchanges({
      country: 'andorra',
      period: { start: '2003-05-01', end: '2003-07-31' },
      granularity: 'month',
    });

    expect(result.structuredContent).toMatchObject({
      total: { imports: 0, exports: 2363, netImports: -2363 },
      points: [
        { time: '2003-05-01T00:00:00+02:00', exports: 1929 },
        { time: '2003-07-01T00:00:00+02:00', exports: 434 },
      ],
      missing: [
        {
          country: 'andorra',
          flow: 'both',
          start: '2003-06-01',
          end: '2003-06-30',
          reason: 'no_data',
        },
      ],
    });
  });

  test('leaves out a country with no data and adds up the rest', async () => {
    const start = '2001-01-01T00:00:00.000+01:00';

    respondWith({
      'francia-frontera': borderWith('Francia', { [start]: -400 }, { [start]: 900 }),
      'portugal-frontera': borderWith('Portugal', { [start]: -100 }, { [start]: 50 }),
      'marruecos-frontera': { included: [] },
      'andorra-frontera': borderWith('Andorra', { [start]: -2 }, { [start]: 0 }),
    });

    const result = await getExchanges({
      period: { start: '2001-01-01', end: '2001-12-31' },
      granularity: 'year',
    });

    const figures = { imports: 950, exports: 502, netImports: 448 };
    const countries = {
      france: { imports: 900, exports: 400, netImports: 500 },
      portugal: { imports: 50, exports: 100, netImports: -50 },
      andorra: { imports: 0, exports: 2, netImports: -2 },
    };

    expect(result.structuredContent).toHaveProperty('total', figures);
    expect(result.structuredContent).toHaveProperty('countries', countries);
    expect(result.structuredContent).toHaveProperty('points', [
      { time: '2001-01-01T00:00:00+01:00', ...figures, countries },
    ]);
    expect(result.structuredContent).toHaveProperty('missing', [
      {
        country: 'morocco',
        flow: 'both',
        start: '2001-01-01',
        end: '2001-12-31',
        reason: 'no_data',
      },
    ]);
  });

  test('lists as missing by year only the years with no figure', async () => {
    respondWith({
      'marruecos-frontera': borderWith(
        'Marruecos',
        { '2003-01-01T00:00:00.000+01:00': -219364, '2004-01-01T00:00:00.000+01:00': -1567643 },
        { '2003-01-01T00:00:00.000+01:00': 5280, '2004-01-01T00:00:00.000+01:00': 21191 },
      ),
    });

    const result = await getExchanges({
      country: 'morocco',
      period: { start: '2002-01-01', end: '2004-12-31' },
      granularity: 'year',
    });

    expect(result.structuredContent).toHaveProperty('points', [
      { time: '2003-01-01T00:00:00+01:00', imports: 5280, exports: 219364, netImports: -214084 },
      { time: '2004-01-01T00:00:00+01:00', imports: 21191, exports: 1567643, netImports: -1546452 },
    ]);
    expect(result.structuredContent).toHaveProperty('missing', [
      {
        country: 'morocco',
        flow: 'both',
        start: '2002-01-01',
        end: '2002-12-31',
        reason: 'no_data',
      },
    ]);
  });

  test('tells the days not published yet from those with no data, after the last published day', async () => {
    respondWith({
      'francia-frontera': borderWith(
        'Francia',
        { '2026-12-07T00:00:00.000+01:00': -10 },
        { '2026-12-07T00:00:00.000+01:00': 20 },
      ),
      'frontera-fisicos': publishedUntil('2026-12-10'),
    });

    const result = await getExchanges({
      country: 'france',
      period: { start: '2026-12-07', end: '2026-12-12' },
      granularity: 'day',
    });

    expect(result.structuredContent).toHaveProperty('missing', [
      {
        country: 'france',
        flow: 'both',
        start: '2026-12-08',
        end: '2026-12-10',
        reason: 'no_data',
      },
      unpublished('france', '2026-12-11', '2026-12-12'),
    ]);
    expect(result.structuredContent).toHaveProperty('points', [
      { time: '2026-12-07T00:00:00+01:00', imports: 20, exports: 10, netImports: 10 },
    ]);
  });

  test('does not mark a day as partial when only a country lacks it, and lists it as having no data', async () => {
    const ninth = '2026-12-09T00:00:00.000+01:00';
    const tenth = '2026-12-10T00:00:00.000+01:00';
    const bothDaysOf = (balanceId: string) =>
      borderWith(balanceId, { [ninth]: -10, [tenth]: -10 }, { [ninth]: 1, [tenth]: 1 });

    respondWith({
      'francia-frontera': bothDaysOf('Francia'),
      'portugal-frontera': bothDaysOf('Portugal'),
      'marruecos-frontera': bothDaysOf('Marruecos'),
      'andorra-frontera': borderWith('Andorra', { [ninth]: -10 }, { [ninth]: 1 }),
      'frontera-fisicos': publishedUntil('2026-12-10'),
    });

    const result = await getExchanges({
      period: { start: '2026-12-09', end: '2026-12-10' },
      granularity: 'day',
    });

    const figures = { imports: 1, exports: 10, netImports: -9 };

    expect(result.structuredContent).toHaveProperty('points', [
      {
        time: '2026-12-09T00:00:00+01:00',
        imports: 4,
        exports: 40,
        netImports: -36,
        countries: { france: figures, portugal: figures, morocco: figures, andorra: figures },
      },
      {
        time: '2026-12-10T00:00:00+01:00',
        imports: 3,
        exports: 30,
        netImports: -27,
        countries: { france: figures, portugal: figures, morocco: figures },
      },
    ]);
    expect(result.structuredContent).toHaveProperty('missing', [
      {
        country: 'andorra',
        flow: 'both',
        start: '2026-12-10',
        end: '2026-12-10',
        reason: 'no_data',
      },
    ]);
  });

  describe('by month or year, when the last days are not published yet', () => {
    const novemberAndDecember = borderWith(
      'Francia',
      {
        '2026-11-01T00:00:00.000+01:00': -730940.605,
        '2026-12-01T00:00:00.000+01:00': -270482.349,
      },
      {
        '2026-11-01T00:00:00.000+01:00': 320923.338,
        '2026-12-01T00:00:00.000+01:00': 89035.919,
      },
    );

    const november = {
      time: '2026-11-01T00:00:00+01:00',
      imports: 320923.338,
      exports: 730940.605,
      netImports: -410017.267,
    };

    const december = {
      time: '2026-12-01T00:00:00+01:00',
      imports: 89035.919,
      exports: 270482.349,
      netImports: -181446.43,
    };

    test('marks the current month as partial and says up to which day it goes', async () => {
      respondWith({
        'francia-frontera': novemberAndDecember,
        'frontera-fisicos': publishedUntil('2026-12-10'),
      });

      const result = await getExchanges({
        country: 'france',
        period: { start: '2026-11-01', end: '2026-12-24' },
        granularity: 'month',
      });

      expect(result.structuredContent).toEqual({
        country: 'france',
        period: { start: '2026-11-01', end: '2026-12-24' },
        granularity: 'month',
        unit: 'MWh',
        total: { imports: 409959.257, exports: 1001422.954, netImports: -591463.697 },
        points: [november, { ...december, partial: true }],
        missing: [unpublished('france', '2026-12-11', '2026-12-24')],
      });
    });

    test('goes up to the latest day of either flow when they end on different days', async () => {
      respondWith({
        'francia-frontera': novemberAndDecember,
        'frontera-fisicos': borderWith(
          'Intercambios',
          {
            '2026-12-08T00:00:00.000+01:00': -91237.261,
            '2026-12-09T00:00:00.000+01:00': -94390.115,
            '2026-12-10T00:00:00.000+01:00': -87307.326,
          },
          {
            '2026-12-08T00:00:00.000+01:00': 5470.781,
            '2026-12-09T00:00:00.000+01:00': 15965.518,
          },
        ),
      });

      const result = await getExchanges({
        country: 'france',
        period: { start: '2026-11-01', end: '2026-12-24' },
        granularity: 'month',
      });

      expect(result.structuredContent).toHaveProperty('missing', [
        unpublished('france', '2026-12-11', '2026-12-24'),
      ]);
    });

    test('marks the current year as partial for all the countries', async () => {
      const start = '2026-01-01T00:00:00.000+01:00';

      respondWith({
        'francia-frontera': borderWith(
          'Francia',
          { [start]: -6642122.824 },
          { [start]: 7199840.869 },
        ),
        'portugal-frontera': borderWith(
          'Portugal',
          { [start]: -14865102.464 },
          { [start]: 2966513.881 },
        ),
        'marruecos-frontera': borderWith(
          'Marruecos',
          { [start]: -4755518.943 },
          { [start]: 95703.39 },
        ),
        'andorra-frontera': borderWith('Andorra', { [start]: -234543.034 }, { [start]: 7.88 }),
        'frontera-fisicos': publishedUntil('2026-12-10'),
      });

      const result = await getExchanges({
        period: { start: '2026-01-01', end: '2026-12-24' },
        granularity: 'year',
      });

      const total = {
        imports: 10262066.02,
        exports: 26497287.265,
        netImports: -16235221.245,
      };
      const countries = {
        france: { imports: 7199840.869, exports: 6642122.824, netImports: 557718.045 },
        portugal: { imports: 2966513.881, exports: 14865102.464, netImports: -11898588.583 },
        morocco: { imports: 95703.39, exports: 4755518.943, netImports: -4659815.553 },
        andorra: { imports: 7.88, exports: 234543.034, netImports: -234535.154 },
      };

      expect(result.structuredContent).toEqual({
        country: 'all',
        period: { start: '2026-01-01', end: '2026-12-24' },
        granularity: 'year',
        unit: 'MWh',
        total,
        countries,
        points: [{ time: '2026-01-01T00:00:00+01:00', ...total, countries, partial: true }],
        missing: [
          unpublished('france', '2026-12-11', '2026-12-24'),
          unpublished('portugal', '2026-12-11', '2026-12-24'),
          unpublished('morocco', '2026-12-11', '2026-12-24'),
          unpublished('andorra', '2026-12-11', '2026-12-24'),
        ],
      });
    });

    test('marks December as partial on 5 January, when it has ended but is not published whole', async () => {
      setSystemTime(new Date('2027-01-05T12:00:00+01:00'));
      respondWith({
        'francia-frontera': novemberAndDecember,
        'frontera-fisicos': publishedUntil('2026-12-20'),
      });

      const result = await getExchanges({
        country: 'france',
        period: { start: '2026-11-01', end: '2026-12-31' },
        granularity: 'month',
      });

      expect(result.structuredContent).toHaveProperty('points', [
        november,
        { ...december, partial: true },
      ]);
      expect(result.structuredContent).toHaveProperty('missing', [
        unpublished('france', '2026-12-21', '2026-12-31'),
      ]);
    });

    test('does not mark the last month once all its days are published', async () => {
      respondWith({
        'francia-frontera': borderWith(
          'Francia',
          { '2026-11-01T00:00:00.000+01:00': -730940.605 },
          { '2026-11-01T00:00:00.000+01:00': 320923.338 },
        ),
        'frontera-fisicos': publishedUntil('2026-11-30'),
      });

      const result = await getExchanges({
        country: 'france',
        period: { start: '2026-11-01', end: '2026-11-30' },
        granularity: 'month',
      });

      expect(result.structuredContent).toHaveProperty('points', [november]);
      expect(result.structuredContent).toHaveProperty('missing', []);
    });

    test('joins the days not published yet with the months still to come', async () => {
      respondWith({
        'francia-frontera': novemberAndDecember,
        'frontera-fisicos': publishedUntil('2026-12-10'),
      });

      const result = await getExchanges({
        country: 'france',
        period: { start: '2026-11-01', end: '2027-02-28' },
        granularity: 'month',
      });

      expect(result.structuredContent).toHaveProperty('points', [
        november,
        { ...december, partial: true },
      ]);
      expect(result.structuredContent).toHaveProperty('missing', [
        unpublished('france', '2026-12-11', '2027-02-28'),
      ]);
    });

    test('takes the last 60 days as not published when none of them has data', async () => {
      respondWith({
        'francia-frontera': borderWith(
          'Francia',
          { '2026-10-01T00:00:00.000+02:00': -500 },
          { '2026-10-01T00:00:00.000+02:00': 900 },
        ),
        'frontera-fisicos': { included: [] },
      });

      const result = await getExchanges({
        country: 'france',
        period: { start: '2026-10-01', end: '2026-12-24' },
        granularity: 'month',
      });

      expect(result.structuredContent).toHaveProperty('points', [
        {
          time: '2026-10-01T00:00:00+02:00',
          imports: 900,
          exports: 500,
          netImports: 400,
          partial: true,
        },
      ]);
      expect(result.structuredContent).toHaveProperty('missing', [
        unpublished('france', '2026-10-25', '2026-12-24'),
      ]);
    });
  });

  describe('with scheduled exchanges', () => {
    const yesterday = '2026-12-23T00:00:00.000+01:00';
    const today = '2026-12-24T00:00:00.000+01:00';

    test('returns those with one country, and says that they are scheduled', async () => {
      respondWith({
        'francia-frontera-programado': {
          included: [
            indicatorWith('102', {
              '2024-01-01T00:00:00.000+01:00': -300000.5,
              '2024-02-01T00:00:00.000+01:00': -100000,
            }),
            indicatorWith('98', {
              '2024-01-01T00:00:00.000+01:00': 700000.25,
              '2024-02-01T00:00:00.000+01:00': 50000,
            }),
            indicatorWith('Francia', {
              '2024-01-01T00:00:00.000+01:00': 399999.75,
              '2024-02-01T00:00:00.000+01:00': -50000,
            }),
          ],
        },
      });

      const result = await getExchanges({
        country: 'france',
        kind: 'scheduled',
        period: { start: '2024-01-01', end: '2024-02-29' },
        granularity: 'month',
      });

      expect(result.structuredContent).toEqual({
        country: 'france',
        kind: 'scheduled',
        period: { start: '2024-01-01', end: '2024-02-29' },
        granularity: 'month',
        unit: 'MWh',
        total: { imports: 750000.25, exports: 400000.5, netImports: 349999.75 },
        points: [
          {
            time: '2024-01-01T00:00:00+01:00',
            imports: 700000.25,
            exports: 300000.5,
            netImports: 399999.75,
          },
          {
            time: '2024-02-01T00:00:00+01:00',
            imports: 50000,
            exports: 100000,
            netImports: -50000,
          },
        ],
        missing: [],
      });
    });

    test('marks today as partial by day, and not the days before it', async () => {
      respondWith({
        'francia-frontera-programado': scheduledWithFrance([yesterday, today]),
        'todas-fronteras-programados': lastScheduledDays(
          [yesterday, today],
          '2026-12-24T09:12:40.000+01:00',
        ),
      });

      const result = await getExchanges({
        country: 'france',
        kind: 'scheduled',
        period: { start: '2026-12-23', end: '2026-12-24' },
        granularity: 'day',
      });

      expect(result.structuredContent).toHaveProperty('points', [
        { time: '2026-12-23T00:00:00+01:00', imports: 40, exports: 10, netImports: 30 },
        {
          time: '2026-12-24T00:00:00+01:00',
          imports: 40,
          exports: 10,
          netImports: 30,
          partial: true,
        },
      ]);
      expect(result.structuredContent).toHaveProperty('missing', []);
    });

    test('marks the current month as partial until today is over, and not the ones before', async () => {
      respondWith({
        'francia-frontera-programado': scheduledWithFrance([
          '2026-11-01T00:00:00.000+01:00',
          '2026-12-01T00:00:00.000+01:00',
        ]),
        'todas-fronteras-programados': lastScheduledDays(
          [yesterday, today],
          '2026-12-24T09:12:40.000+01:00',
        ),
      });

      const result = await getExchanges({
        country: 'france',
        kind: 'scheduled',
        period: { start: '2026-11-01', end: '2026-12-24' },
        granularity: 'month',
      });

      const figures = { imports: 40, exports: 10, netImports: 30 };

      expect(result.structuredContent).toHaveProperty('points', [
        { time: '2026-11-01T00:00:00+01:00', ...figures },
        { time: '2026-12-01T00:00:00+01:00', ...figures, partial: true },
      ]);
      expect(result.structuredContent).toHaveProperty('missing', []);
    });

    test('lists as not published yet the days after the last one with data', async () => {
      respondWith({
        'francia-frontera-programado': scheduledWithFrance(['2026-12-01T00:00:00.000+01:00']),
        'todas-fronteras-programados': lastScheduledDays(
          [yesterday],
          '2026-12-24T00:12:40.000+01:00',
        ),
      });

      const result = await getExchanges({
        country: 'france',
        kind: 'scheduled',
        period: { start: '2026-12-01', end: '2026-12-31' },
        granularity: 'month',
      });

      expect(result.structuredContent).toMatchObject({ points: [{ imports: 40, partial: true }] });
      expect(result.structuredContent).toHaveProperty('missing', [
        unpublished('france', '2026-12-24', '2026-12-31'),
      ]);
    });

    test('marks a day as partial when the last update came before it was over', async () => {
      respondWith({
        'francia-frontera-programado': scheduledWithFrance([yesterday]),
        'todas-fronteras-programados': lastScheduledDays(
          [yesterday],
          '2026-12-23T23:55:32.000+01:00',
        ),
      });

      const result = await getExchanges({
        country: 'france',
        kind: 'scheduled',
        period: { start: '2026-12-23', end: '2026-12-24' },
        granularity: 'day',
      });

      expect(result.structuredContent).toMatchObject({
        points: [{ time: '2026-12-23T00:00:00+01:00', partial: true }],
        missing: [unpublished('france', '2026-12-24', '2026-12-24')],
      });
    });

    test('goes by the latest update of all the series, because one with no new data keeps its own', async () => {
      respondWith({
        'francia-frontera-programado': scheduledWithFrance([yesterday]),
        'todas-fronteras-programados': inGroups({
          Marruecos: [
            indicatorWith('100', repeat(12.475, [yesterday]), '2026-12-23T23:55:32.000+01:00'),
          ],
          Andorra: [
            indicatorWith(
              '105',
              repeat(-1352, [yesterday, today]),
              '2026-12-24T02:56:34.000+01:00',
            ),
          ],
        }),
      });

      const result = await getExchanges({
        country: 'france',
        kind: 'scheduled',
        period: { start: '2026-12-23', end: '2026-12-23' },
        granularity: 'day',
      });

      expect(result.structuredContent).toHaveProperty('points', [
        { time: '2026-12-23T00:00:00+01:00', imports: 40, exports: 10, netImports: 30 },
      ]);
    });

    test('does not go by a balance whose last update is not a date', async () => {
      respondWith({
        'andorra-frontera-programado': {
          included: [indicatorWith('105', repeat(-1352, [yesterday]))],
        },
        'todas-fronteras-programados': inGroups({
          Andorra: [
            indicatorWith('105', repeat(-1352, [yesterday]), '2026-12-23T23:55:32.000+01:00'),
            indicatorWith('Andorra', repeat(-1352, [yesterday]), 1),
          ],
        }),
      });

      const result = await getExchanges({
        country: 'andorra',
        kind: 'scheduled',
        period: { start: '2026-12-23', end: '2026-12-23' },
        granularity: 'day',
      });

      expect(result.structuredContent).toMatchObject({
        points: [{ exports: 1352, partial: true }],
      });
    });

    test('does not list as missing by day a figure that arrived after the last published day', async () => {
      respondWith({
        'francia-frontera-programado': scheduledWithFrance([yesterday, today]),
        'todas-fronteras-programados': lastScheduledDays(
          [yesterday],
          '2026-12-24T00:12:40.000+01:00',
        ),
      });

      const result = await getExchanges({
        country: 'france',
        kind: 'scheduled',
        period: { start: '2026-12-23', end: '2026-12-24' },
        granularity: 'day',
      });

      expect(result.structuredContent).toMatchObject({
        points: [
          { time: '2026-12-23T00:00:00+01:00' },
          { time: '2026-12-24T00:00:00+01:00', imports: 40, partial: true },
        ],
        missing: [],
      });
    });

    test('lists a direction with no figure as missing, also in the last days', async () => {
      respondWith({
        'andorra-frontera-programado': {
          included: [
            indicatorWith('105', repeat(-1352, [yesterday, today])),
            indicatorWith('Andorra', repeat(-1352, [yesterday, today])),
          ],
        },
        'todas-fronteras-programados': lastScheduledDays(
          [yesterday, today],
          '2026-12-24T09:12:40.000+01:00',
        ),
      });

      const result = await getExchanges({
        country: 'andorra',
        kind: 'scheduled',
        period: { start: '2026-12-23', end: '2026-12-24' },
        granularity: 'day',
      });

      expect(result.structuredContent).toHaveProperty('missing', [
        {
          country: 'andorra',
          flow: 'imports',
          start: '2026-12-23',
          end: '2026-12-24',
          reason: 'no_data',
        },
      ]);
    });

    test('gives the total of Spain and each country when no country is given', async () => {
      const start = '2024-01-01T00:00:00.000+01:00';

      respondWith({
        'francia-frontera-programado': {
          included: [
            indicatorWith('102', { [start]: -100 }),
            indicatorWith('98', { [start]: 300.5 }),
            indicatorWith('Francia', { [start]: 200.5 }),
          ],
        },
        'portugal-frontera-programado': {
          included: [
            indicatorWith('103', { [start]: -900 }),
            indicatorWith('99', { [start]: 50 }),
            indicatorWith('Portugal', { [start]: -850 }),
          ],
        },
        'marruecos-frontera-programado': {
          included: [
            indicatorWith('104', { [start]: -400 }),
            indicatorWith('100', { [start]: 10 }),
            indicatorWith('Marruecos', { [start]: -390 }),
          ],
        },
        'andorra-frontera-programado': {
          included: [
            indicatorWith('105', { [start]: -20 }),
            indicatorWith('Andorra', { [start]: -20 }),
          ],
        },
      });

      const result = await getExchanges({
        kind: 'scheduled',
        period: { start: '2024-01-01', end: '2024-12-31' },
        granularity: 'year',
      });

      expect(result.structuredContent).toMatchObject({
        country: 'all',
        kind: 'scheduled',
        total: { imports: 360.5, exports: 1420, netImports: -1059.5 },
        countries: {
          france: { imports: 300.5, exports: 100, netImports: 200.5 },
          portugal: { imports: 50, exports: 900, netImports: -850 },
          morocco: { imports: 10, exports: 400, netImports: -390 },
          andorra: { exports: 20, netImports: -20 },
        },
      });
    });

    test('says which is the last day with data for dates still to come, and suggests a period that has it', async () => {
      const lastDays = lastScheduledDays([yesterday, today], '2026-12-24T09:12:40.000+01:00');

      respondWith({
        'francia-frontera-programado': noData(),
        'todas-fronteras-programados': lastDays,
      });

      const error = await getExchanges({
        country: 'france',
        kind: 'scheduled',
        period: { start: '2026-12-25', end: '2026-12-31' },
        granularity: 'day',
      });

      respondWith({
        'francia-frontera-programado': scheduledWithFrance([today]),
        'todas-fronteras-programados': lastDays,
      });

      const answer = await getExchanges({
        country: 'france',
        kind: 'scheduled',
        period: { start: '2026-12-24', end: '2026-12-24' },
        granularity: 'day',
      });

      expect(error.isError).toBe(true);
      expect(textOf(error)).toBe(
        'There is no scheduled exchange data for "france" from 2026-12-25 to 2026-12-31 yet. Scheduled exchanges are published up to today, and the last day with data is 2026-12-24. Use an earlier period, such as 2026-12-24 to 2026-12-24.',
      );
      expect(answer.structuredContent).toMatchObject({
        total: { imports: 40, exports: 10, netImports: 30 },
      });
    });

    test('asks for other dates when a period in the past has no data', async () => {
      respondWith({ 'marruecos-frontera-programado': noData() });

      const result = await getExchanges({
        country: 'morocco',
        kind: 'scheduled',
        period: { start: '2024-03-01', end: '2024-03-01' },
        granularity: 'day',
      });

      expect(result.isError).toBe(true);
      expect(textOf(result)).toBe(
        'There is no scheduled exchange data for "morocco" from 2024-03-01 to 2024-03-01. Use other dates.',
      );
    });

    test.each([
      ['day', { start: '2013-12-31', end: '2014-01-31' }],
      ['month', { start: '2013-12-01', end: '2014-01-31' }],
      ['year', { start: '2013-01-01', end: '2014-12-31' }],
    ])('rejects a period by %s before 2014', async (granularity, period) => {
      const fetch = respondWith({});

      const result = await getExchanges({ kind: 'scheduled', period, granularity });

      expect(result.isError).toBe(true);
      expect(textOf(result)).toBe(
        `Scheduled exchange data with granularity "${granularity}" starts on 2014-01-01. Use that date or a later one as "start".`,
      );
      expect(fetch).not.toHaveBeenCalled();
    });
  });

  describe('with power lines', () => {
    const year2024 = '2024-01-01T00:00:00.000+01:00';
    const year2025 = '2025-01-01T00:00:00.000+01:00';
    const twoYears = { start: '2024-01-01', end: '2025-12-31' };

    test('answers about one line, with its name and its country, which can be left out', async () => {
      respondWith({
        'lineas-francia': inGroups({
          'Santa Llogaia - Baixas': [
            indicatorWith('1555', { [year2024]: -2000.5, [year2025]: -1000 }),
            indicatorWith('1534', { [year2024]: 3000, [year2025]: 500 }),
            indicatorWith('Santa Llogaia - Baixas', { [year2024]: 999.5, [year2025]: -500 }),
          ],
          'Vic-Baixas': [
            indicatorWith('1556', { [year2024]: -7 }),
            indicatorWith('1535', { [year2024]: 9 }),
            indicatorWith('Vic-Baixas', { [year2024]: 2 }),
          ],
        }),
      });

      const result = await getExchanges({
        line: 'santa_llogaia_baixas',
        period: twoYears,
        granularity: 'year',
      });

      expect(result.structuredContent).toEqual({
        country: 'france',
        line: 'santa_llogaia_baixas',
        name: 'Santa Llogaia - Baixas',
        period: twoYears,
        granularity: 'year',
        unit: 'MWh',
        total: { imports: 3500, exports: 3000.5, netImports: 499.5 },
        points: [
          { time: '2024-01-01T00:00:00+01:00', imports: 3000, exports: 2000.5, netImports: 999.5 },
          { time: '2025-01-01T00:00:00+01:00', imports: 500, exports: 1000, netImports: -500 },
        ],
        missing: [],
      });
    });

    test('lists the parts of the period with no figure for the line', async () => {
      respondWith({
        'lineas-francia': inGroups({
          'Santa Llogaia - Baixas': [
            indicatorWith('1534', { [year2025]: 500 }),
            indicatorWith('Santa Llogaia - Baixas', { [year2025]: 500 }),
          ],
          'Vic-Baixas': [
            indicatorWith('1556', repeat(-7, [year2024, year2025])),
            indicatorWith('1535', repeat(9, [year2024, year2025])),
          ],
        }),
      });

      const result = await getExchanges({
        country: 'france',
        line: 'santa_llogaia_baixas',
        period: twoYears,
        granularity: 'year',
      });

      expect(result.structuredContent).toHaveProperty('missing', [
        {
          country: 'france',
          flow: 'both',
          start: '2024-01-01',
          end: '2024-12-31',
          reason: 'no_data',
        },
        {
          country: 'france',
          flow: 'exports',
          start: '2025-01-01',
          end: '2025-12-31',
          reason: 'no_data',
        },
      ]);
    });

    test('says up to which day a line goes in the current month', async () => {
      const december = '2026-12-01T00:00:00.000+01:00';

      respondWith({
        'lineas-andorra': inGroups({
          'Adrall - Margineda': [
            indicatorWith('1549', { [december]: -8000 }),
            indicatorWith('1528', { [december]: 0 }),
            indicatorWith('Adrall - Margineda', { [december]: -8000 }),
          ],
        }),
        'frontera-fisicos': publishedUntil('2026-12-10'),
      });

      const result = await getExchanges({
        line: 'adrall_margineda',
        period: { start: '2026-12-01', end: '2026-12-24' },
        granularity: 'month',
      });

      expect(result.structuredContent).toMatchObject({
        country: 'andorra',
        points: [{ exports: 8000, partial: true }],
        missing: [unpublished('andorra', '2026-12-11', '2026-12-24')],
      });
    });

    test('says that a line has no data for the days that are already published', async () => {
      const october = '2026-10-01T00:00:00.000+02:00';

      respondWith({
        'lineas-portugal': inGroups({
          'Conchas - Lindoso': [
            indicatorWith('1558', { [october]: -60 }),
            indicatorWith('1537', { [october]: 20 }),
            indicatorWith('Conchas - Lindoso', { [october]: -40 }),
          ],
        }),
        'frontera-fisicos': publishedUntil('2026-12-10'),
      });

      const result = await getExchanges({
        line: 'conchas_lindoso',
        period: { start: '2026-10-01', end: '2026-12-24' },
        granularity: 'month',
      });

      expect(result.structuredContent).toHaveProperty('missing', [
        {
          country: 'portugal',
          flow: 'both',
          start: '2026-11-01',
          end: '2026-12-10',
          reason: 'no_data',
        },
        unpublished('portugal', '2026-12-11', '2026-12-24'),
      ]);
    });

    test('adds to the exchanges with a country the total of each line, from the one that carries the most', async () => {
      const points = ['2024-01-01T00:00:00.000+01:00', '2024-02-01T00:00:00.000+01:00'];

      respondWith({
        'francia-frontera': borderWith('Francia', repeat(-300, points), repeat(500.5, points)),
        'lineas-francia': inGroups({
          'Arkale - Argia': [
            indicatorWith('1551', repeat(0, points)),
            indicatorWith('1530', repeat(110, points)),
            indicatorWith('Arkale - Argia', repeat(110, points)),
          ],
          'Hernani - Argia': [
            indicatorWith('1552', repeat(-200, points)),
            indicatorWith('1531', repeat(90.5, points)),
            indicatorWith('Hernani - Argia', repeat(-109.5, points)),
          ],
          'Vic-Baixas': [
            indicatorWith('1556', repeat(-100, points)),
            indicatorWith('1535', repeat(300, points)),
            indicatorWith('Vic-Baixas', repeat(200, points)),
          ],
          'Santa Llogaia - Baixas': [],
        }),
      });

      const result = await getExchanges({
        country: 'france',
        line: 'all',
        period: { start: '2024-01-01', end: '2024-02-29' },
        granularity: 'month',
      });

      const figures = { imports: 500.5, exports: 300, netImports: 200.5 };

      expect(result.structuredContent).toEqual({
        country: 'france',
        line: 'all',
        period: { start: '2024-01-01', end: '2024-02-29' },
        granularity: 'month',
        unit: 'MWh',
        total: { imports: 1001, exports: 600, netImports: 401 },
        lines: [
          { line: 'vic_baixas', name: 'Vic-Baixas', imports: 600, exports: 200, netImports: 400 },
          {
            line: 'hernani_argia',
            name: 'Hernani - Argia',
            imports: 181,
            exports: 400,
            netImports: -219,
          },
          {
            line: 'arkale_argia',
            name: 'Arkale - Argia',
            imports: 220,
            exports: 0,
            netImports: 220,
          },
        ],
        points: [
          { time: '2024-01-01T00:00:00+01:00', ...figures },
          { time: '2024-02-01T00:00:00+01:00', ...figures },
        ],
        missing: [],
      });
    });

    test('marks the lines that lack a figure for some day of the period, and only those', async () => {
      const points = [year2024, year2025];

      respondWith({
        'portugal-frontera': borderWith('Portugal', repeat(-30, points), repeat(20, points)),
        'lineas-portugal': inGroups({
          'Cartelle - Lindoso': [
            indicatorWith('1557', repeat(-15, points)),
            indicatorWith('1536', repeat(10, points)),
          ],
          'Rosal - Ficalho': [
            indicatorWith('1568', repeat(-5, points)),
            indicatorWith('1547', { [year2024]: 4 }),
          ],
        }),
      });

      const result = await getExchanges({
        country: 'portugal',
        line: 'all',
        period: twoYears,
        granularity: 'year',
      });

      expect(result.structuredContent).toHaveProperty('lines', [
        { line: 'cartelle_lindoso', name: 'Cartelle - Lindoso', imports: 20, exports: 30 },
        { line: 'rosal_ficalho', name: 'Rosal - Ficalho', imports: 4, exports: 10, partial: true },
      ]);
      expect(result.structuredContent).toHaveProperty('missing', []);
    });

    test('marks every line as partial while the last days are not published', async () => {
      const start = '2026-01-01T00:00:00.000+01:00';

      respondWith({
        'marruecos-frontera': borderWith('Marruecos', { [start]: -3000 }, { [start]: 10 }),
        'lineas-marruecos': inGroups({
          'P. de la Cruz - Melloussa': [
            indicatorWith('1569', { [start]: -3000 }),
            indicatorWith('1548', { [start]: 10 }),
            indicatorWith('P. de la Cruz - Melloussa', { [start]: -2990 }),
          ],
        }),
        'frontera-fisicos': publishedUntil('2026-12-10'),
      });

      const result = await getExchanges({
        country: 'morocco',
        line: 'all',
        period: { start: '2026-01-01', end: '2026-12-24' },
        granularity: 'year',
      });

      expect(result.structuredContent).toMatchObject({
        lines: [{ line: 'puerto_de_la_cruz_melloussa', exports: 3000, partial: true }],
        points: [{ partial: true }],
        missing: [unpublished('morocco', '2026-12-11', '2026-12-24')],
      });
    });

    test('says that a line has no data in the period', async () => {
      respondWith({
        'lineas-francia': inGroups({
          'Santa Llogaia - Baixas': [],
          'Vic-Baixas': [indicatorWith('1556', { '2010-01-01T00:00:00.000+01:00': -807680 })],
        }),
      });

      const result = await getExchanges({
        line: 'santa_llogaia_baixas',
        period: { start: '2010-01-01', end: '2010-12-31' },
        granularity: 'year',
      });

      expect(result.isError).toBe(true);
      expect(textOf(result)).toBe(
        'There is no exchange data for "santa_llogaia_baixas" from 2010-01-01 to 2010-12-31. Use other dates.',
      );
    });

    test.each([
      [
        'scheduled exchanges by line',
        { country: 'france', kind: 'scheduled', line: 'all' },
        'There are no scheduled exchanges by line. Use kind "physical", or leave "line" out.',
      ],
      [
        'all the lines without a country',
        { line: 'all' },
        'With "all" as "line", "country" must be one country: "france", "portugal", "morocco" or "andorra".',
      ],
      [
        'a line with another country',
        { country: 'france', line: 'rosal_ficalho' },
        'The line "rosal_ficalho" is with "portugal", not with "france". Use "portugal" as "country", or leave it out.',
      ],
    ])('rejects %s, and says what to change', async (_case, args, message) => {
      const fetch = respondWith({});

      const result = await getExchanges({ ...args, period: twoYears, granularity: 'year' });

      expect(result.isError).toBe(true);
      expect(textOf(result)).toBe(message);
      expect(fetch).not.toHaveBeenCalled();
    });
  });

  test('gives the same answer as text, without the fields that are absent', async () => {
    respondWith({
      'marruecos-frontera': borderWith(
        'Marruecos',
        { '2010-07-01T00:00:00.000+02:00': -437763 },
        {},
      ),
    });

    const result = await getExchanges({
      country: 'morocco',
      period: { start: '2010-07-01', end: '2010-07-31' },
      granularity: 'month',
    });

    expect(JSON.parse(textOf(result))).toStrictEqual({
      country: 'morocco',
      period: { start: '2010-07-01', end: '2010-07-31' },
      granularity: 'month',
      unit: 'MWh',
      total: { exports: 437763, netImports: -437763 },
      points: [{ time: '2010-07-01T00:00:00+02:00', exports: 437763, netImports: -437763 }],
      missing: [
        {
          country: 'morocco',
          flow: 'imports',
          start: '2010-07-01',
          end: '2010-07-31',
          reason: 'no_data',
        },
      ],
    });
  });

  test('tells the LLM when to use it and how to fill it in', async () => {
    expect(await findTool()).toMatchObject({
      description:
        'How much electricity Spain imports from and exports to France, Portugal, Morocco and Andorra over a period, and the net balance: the total, each country, each power line across the border, and the evolution by day, month or year. Use it for questions about electricity imports, exports, cross-border exchanges or interconnections, or how much Spain buys from or sells to another country. There are two kinds of figures. "physical", the default, is the electricity that crossed the border. It is published about two weeks late: "missing" says which days are not there yet. "scheduled" is the electricity that was agreed to be exchanged, mostly by buying and selling in the markets. It reaches today, whose figures can still change. They differ because electricity does not follow contracts: it spreads over all the lines, so what is bought from one country can cross another border. To compare both, make a call for each with the same days, up to the last one with physical figures. To compare countries, leave "country" out: one call gives them all. Each point has its own countries when there are 31 points or fewer; for a longer series of one country, ask for that country. To know which line carries the most, ask for a country with "line": "all"; for the evolution of a line, ask for that line. For the link between the mainland and the Balearic Islands, use get_balearic_link. It does not cover hourly data, the capacity of the interconnections or the value in euros.',
      inputSchema: {
        required: ['period', 'granularity'],
        properties: {
          country: {
            default: 'all',
            enum: ['all', 'france', 'portugal', 'morocco', 'andorra'],
            description:
              'Country on the other side of the border. "all", the default, gives the total of Spain and each country, so one call is enough to compare them.',
          },
          kind: {
            default: 'physical',
            enum: ['physical', 'scheduled'],
            description:
              'What the figures measure. "physical", the default: electricity that crossed the border, for how much really flowed. "scheduled": electricity that was agreed to be exchanged, for what was bought, sold or planned. Scheduled data starts in 2014 and reaches today.',
          },
          line: {
            enum: [
              'all',
              'irun_errondenia',
              'arkale_argia',
              'hernani_argia',
              'biescas_pragneres',
              'benos_lac_d_oo',
              'santa_llogaia_baixas',
              'vic_baixas',
              'cartelle_lindoso',
              'conchas_lindoso',
              'aldeadavila_lagoaca',
              'aldeadavila_pocinho_1',
              'aldeadavila_pocinho_2',
              'saucelle_pocinho',
              'cedillo_falagueira',
              'badajoz_alcacovas',
              'brovales_alqueva',
              'encinasola_barrancos',
              'puebla_de_guzman_tavira',
              'rosal_ficalho',
              'puerto_de_la_cruz_melloussa',
              'adrall_margineda',
            ],
            description:
              'Power line across the border, named after the places at its ends, the one in Spain first. "all" adds the total of each line of the country in "country", which is required then. With one line, the whole answer is about it, and "country" can be left out. Only for "physical". Leave it out when the question is not about lines.',
          },
          period: {
            description:
              'Range of days, in Madrid time. With granularity "month" or "year" it must cover whole months or years, and the current one can end today. Limits: 366 days, 24 months or 5 years. Data starts in 2011 by day, and in 1990 by month and year. Scheduled exchanges start in 2014.',
            required: ['start', 'end'],
            properties: {
              start: { description: 'First day, as YYYY-MM-DD.' },
              end: { description: 'Last day, included, as YYYY-MM-DD.' },
            },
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

    const figures = {
      imports: {
        description:
          'Electricity that entered Spain, or that was agreed to enter it when "kind" is "scheduled", as a positive number. Absent when it is missing.',
      },
      exports: {
        description:
          'Electricity that left Spain, or that was agreed to leave it when "kind" is "scheduled", as a positive number. Absent when it is missing.',
      },
      netImports: {
        description:
          'Published net balance, or the sum of several. Positive: more imports than exports. Negative: more exports than imports. It can be there when "imports" or "exports" is not. Absent when none is published.',
      },
    };

    expect(tool?.outputSchema).toMatchObject({
      properties: {
        country: {
          description: 'Country that Spain exchanges electricity with, or "all" of them.',
        },
        kind: {
          description:
            'Present when all the figures are electricity that was agreed to be exchanged. Absent when they are electricity that crossed the border.',
        },
        line: {
          description:
            'Power line that the whole answer is about, or "all" when "lines" has those of the country. Absent when no line was asked for.',
        },
        name: {
          description:
            'Name of the line, as Red Eléctrica publishes it. Present when the whole answer is about one line.',
        },
        period: { description: 'Range of days, in Madrid time.' },
        granularity: { description: 'Size of each point.' },
        unit: { description: 'Unit of all the figures.' },
        total: {
          description:
            'Exchanges of all the points together: those of the line when "line" is one, and those of the whole border otherwise. "imports" and "exports" do not include what is in "missing".',
          properties: figures,
        },
        lines: {
          description:
            'Exchanges through each line of the country in all the points together, from the line that carried the most, imports plus exports, to the one that carried the least. Present when "line" is "all". A line with no data at all is left out.',
          items: {
            properties: {
              line: {
                description:
                  'Power line across the border, named after the places at its ends, the one in Spain first.',
              },
              name: { description: 'Name of the line, as Red Eléctrica publishes it.' },
              ...figures,
              partial: {
                description:
                  'Present when the line has no figure for imports, exports or both on some day of the period. To know which days, ask for that line.',
              },
            },
          },
        },
        countries: {
          description:
            'Exchanges with each country in all the points together. Present when "country" is "all". A country with no data at all is left out.',
          additionalProperties: { properties: figures },
        },
        points: {
          description:
            'Exchanges over time, in order: those of the line when "line" is one, and those of the whole border otherwise. A point with no data at all is left out.',
          items: {
            properties: {
              time: { description: 'Start of the point, in ISO 8601 with the Madrid offset.' },
              ...figures,
              countries: {
                description:
                  'Exchanges with each country in the point. Present when "country" is "all" and the period has 31 points or fewer. A country with no data in the point is left out.',
                additionalProperties: { properties: figures },
              },
              partial: {
                description:
                  'Present when the point does not have all its data yet, such as the current month: some of its days are not published, which "missing" lists, or were not over at the last update. Its figures, and those of the whole period, will change.',
              },
            },
          },
        },
        missing: {
          description:
            'Parts of the period with no figure for imports, exports or both, for each country asked for, or for the line when "line" is one. The balance can be there all the same. Empty when nothing is missing.',
          items: {
            properties: {
              country: { description: 'Country whose data is missing.' },
              flow: { description: 'Flow that is missing: "imports", "exports" or "both".' },
              start: { description: 'First day, as YYYY-MM-DD.' },
              end: { description: 'Last day, included, as YYYY-MM-DD.' },
              reason: {
                description:
                  'Why it is missing. "not_published_yet": the days come after the last one published. Physical exchanges are published about two weeks late, and scheduled ones reach today. "no_data": the exchanges of those days are already published, without this figure, which is not the same as a zero.',
              },
            },
          },
        },
      },
    });
  });

  describe('without calling REData', () => {
    test('rejects a country without a border with Spain, and lists the valid ones', async () => {
      const result = await getExchanges({
        country: 'italy',
        period: { start: '2024-01-01', end: '2024-01-31' },
        granularity: 'month',
      });

      expect(result.isError).toBe(true);
      expect(textOf(result)).toContain('"all"|"france"|"portugal"|"morocco"|"andorra"');
    });

    test.each([
      [
        'after 2011, with the whole months or the exact days',
        { start: '2024-01-15', end: '2024-03-31' },
        'use 2024-01-01 to 2024-03-31, or granularity "day" for the exact days.',
      ],
      [
        'before 2011, with only the whole months',
        { start: '2005-01-15', end: '2005-03-31' },
        'use 2005-01-01 to 2005-03-31.',
      ],
    ])('rejects a period that cuts a month %s', async (_case, period, advice) => {
      const result = await getExchanges({ period, granularity: 'month' });

      expect(result.isError).toBe(true);
      expect(textOf(result)).toBe(
        `The period cuts a month. With granularity "month" it must cover whole months: ${advice}`,
      );
    });

    test.each([
      ['day', { start: '2010-12-31', end: '2011-01-31' }, '2011-01-01'],
      ['month', { start: '1989-12-01', end: '1990-03-31' }, '1990-01-01'],
      ['year', { start: '1989-01-01', end: '1990-12-31' }, '1990-01-01'],
    ])('rejects a period by %s before its first data', async (granularity, period, firstDay) => {
      const result = await getExchanges({ period, granularity });

      expect(result.isError).toBe(true);
      expect(textOf(result)).toBe(
        `Exchange data with granularity "${granularity}" starts on ${firstDay}. Use that date or a later one as "start".`,
      );
    });

    test.each([
      ['367 days', '366', 'day', { start: '2024-01-01', end: '2025-01-01' }],
      ['25 months', '24', 'month', { start: '2023-01-01', end: '2025-01-31' }],
      ['6 years', '5', 'year', { start: '2019-01-01', end: '2024-12-31' }],
    ])(
      'rejects a period of %s, over the limit of %s',
      async (length, limit, granularity, period) => {
        const result = await getExchanges({ period, granularity });

        expect(result.isError).toBe(true);
        expect(textOf(result)).toBe(
          `The period has ${length}, and the limit with granularity "${granularity}" is ${limit}. Use a shorter period, or split it into several calls.`,
        );
      },
    );
  });

  describe('when REData has no data', () => {
    test('says so for a period in the past', async () => {
      respondWith({ 'marruecos-frontera': noData() });

      const result = await getExchanges({
        country: 'morocco',
        period: { start: '2001-01-01', end: '2001-12-31' },
        granularity: 'year',
      });

      expect(result.isError).toBe(true);
      expect(textOf(result)).toBe(
        'There is no exchange data for "morocco" from 2001-01-01 to 2001-12-31. Use other dates.',
      );
    });

    test.each([
      [
        'day',
        { start: '2026-12-15', end: '2026-12-24' },
        { start: '2026-12-10', end: '2026-12-10' },
      ],
      [
        'month',
        { start: '2027-01-01', end: '2027-01-31' },
        { start: '2026-12-01', end: '2026-12-31' },
      ],
      [
        'year',
        { start: '2027-01-01', end: '2027-12-31' },
        { start: '2026-01-01', end: '2026-12-31' },
      ],
    ])(
      'says which is the last day with data for recent dates by %s, and suggests a period that has it',
      async (granularity, period, suggestion) => {
        respondWith({
          'francia-frontera': noData(),
          'frontera-fisicos': publishedUntil('2026-12-10'),
        });

        const error = await getExchanges({ country: 'france', period, granularity });

        const start = `${suggestion.start}T00:00:00.000+01:00`;

        respondWith({
          'francia-frontera': borderWith('Francia', { [start]: -10 }, { [start]: 40 }),
          'frontera-fisicos': publishedUntil('2026-12-10'),
        });

        const answer = await getExchanges({ country: 'france', period: suggestion, granularity });

        expect(error.isError).toBe(true);
        expect(textOf(error)).toBe(
          `There is no exchange data for "france" from ${period.start} to ${period.end} yet. Exchanges are published about two weeks late, and the last day with data is 2026-12-10. Use an earlier period, such as ${suggestion.start} to ${suggestion.end}.`,
        );
        expect(answer.structuredContent).toMatchObject({
          period: suggestion,
          total: { imports: 40, exports: 10, netImports: 30 },
        });
      },
    );

    test('says since when there is none when nothing recent is published', async () => {
      respondWith({ 'francia-frontera': noData(), 'frontera-fisicos': noData() });

      const result = await getExchanges({
        country: 'france',
        period: { start: '2026-12-01', end: '2026-12-24' },
        granularity: 'day',
      });

      expect(result.isError).toBe(true);
      expect(textOf(result)).toBe(
        'There is no exchange data for "france" from 2026-12-01 to 2026-12-24 yet. Exchanges are published about two weeks late, and there is none since 2026-10-25. Use an earlier period, such as 2026-10-24 to 2026-10-24.',
      );
    });

    test('does not blame the delay when the dates are already published', async () => {
      respondWith({
        'andorra-frontera': noData(),
        'frontera-fisicos': publishedUntil('2026-12-10'),
      });

      const result = await getExchanges({
        country: 'andorra',
        period: { start: '2026-11-01', end: '2026-11-30' },
        granularity: 'month',
      });

      expect(result.isError).toBe(true);
      expect(textOf(result)).toBe(
        'There is no exchange data for "andorra" from 2026-11-01 to 2026-11-30. Use other dates.',
      );
    });
  });

  describe('when REData fails', () => {
    const start = '2026-12-01T00:00:00.000+01:00';
    const oneMonthOf = (balanceId: string) =>
      borderWith(balanceId, { [start]: -5 }, { [start]: 8 });
    const widgets = {
      'francia-frontera': oneMonthOf('Francia'),
      'portugal-frontera': oneMonthOf('Portugal'),
      'marruecos-frontera': oneMonthOf('Marruecos'),
      'andorra-frontera': oneMonthOf('Andorra'),
      'frontera-fisicos': publishedUntil('2026-12-10'),
    };

    test.each([
      ['a single country, instead of a total without it', 'andorra-frontera'],
      ['the last day published', 'frontera-fisicos'],
    ])('fails when it does not give %s', async (_case, widget) => {
      respondWith({ ...widgets, [widget]: new Response('<html>Error</html>', { status: 503 }) });

      const result = await getExchanges({
        period: { start: '2026-12-01', end: '2026-12-24' },
        granularity: 'month',
      });

      expect(result.isError).toBe(true);
      expect(textOf(result)).toBe(
        'The data source (REData) is not available right now, or is blocking the requests because it got too many. The request is valid: wait two minutes before trying again.',
      );
    });
  });

  describe('by day with all the countries', () => {
    const day = '2024-03-01T00:00:00.000+01:00';
    const time = '2024-03-01T00:00:00+01:00';

    beforeEach(() => {
      respondWith({
        'francia-frontera': borderWith('Francia', { [day]: -400 }, { [day]: 900 }),
        'portugal-frontera': borderWith('Portugal', { [day]: -100 }, { [day]: 50 }),
        'marruecos-frontera': borderWith('Marruecos', { [day]: -30 }, { [day]: 0 }),
        'andorra-frontera': borderWith('Andorra', { [day]: -2 }, { [day]: 0 }),
      });
    });

    test('gives the countries of each point when there are 31', async () => {
      const result = await getExchanges({
        period: { start: '2024-03-01', end: '2024-03-31' },
        granularity: 'day',
      });

      expect(result.structuredContent).toHaveProperty('points', [
        {
          time,
          imports: 950,
          exports: 532,
          netImports: 418,
          countries: {
            france: { imports: 900, exports: 400, netImports: 500 },
            portugal: { imports: 50, exports: 100, netImports: -50 },
            morocco: { imports: 0, exports: 30, netImports: -30 },
            andorra: { imports: 0, exports: 2, netImports: -2 },
          },
        },
      ]);
    });

    test('leaves out the countries of each point when there are 32, and keeps their totals', async () => {
      const result = await getExchanges({
        period: { start: '2024-03-01', end: '2024-04-01' },
        granularity: 'day',
      });

      expect(result.structuredContent).toMatchObject({
        countries: { france: { imports: 900, exports: 400, netImports: 500 } },
      });
      expect(result.structuredContent).toHaveProperty('points', [
        { time, imports: 950, exports: 532, netImports: 418 },
      ]);
    });
  });
});
