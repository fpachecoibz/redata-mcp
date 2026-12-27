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

const borderWith = (
  balanceId: string,
  exports: Values,
  imports: Values,
  balance = addUpEachPoint(exports, imports),
) => ({
  included: [
    { id: '10310', values: exports },
    { id: '10309', values: imports },
    { id: balanceId, values: balance },
  ].map(({ id, values }) => ({
    id,
    attributes: {
      values: Object.entries(values).map(([datetime, value]) => ({ value, datetime })),
    },
  })),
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

  test('tells the days not published yet from those with no data, 60 days ago', async () => {
    respondWith({
      'francia-frontera': borderWith(
        'Francia',
        { '2026-10-21T00:00:00.000+02:00': -10, '2026-10-28T00:00:00.000+01:00': -30 },
        { '2026-10-21T00:00:00.000+02:00': 20, '2026-10-28T00:00:00.000+01:00': 40 },
      ),
    });

    const result = await getExchanges({
      country: 'france',
      period: { start: '2026-10-21', end: '2026-10-28' },
      granularity: 'day',
    });

    expect(result.structuredContent).toHaveProperty('missing', [
      {
        country: 'france',
        flow: 'both',
        start: '2026-10-22',
        end: '2026-10-24',
        reason: 'no_data',
      },
      {
        country: 'france',
        flow: 'both',
        start: '2026-10-25',
        end: '2026-10-27',
        reason: 'not_published_yet',
      },
    ]);
    expect(result.structuredContent).toHaveProperty('points', [
      { time: '2026-10-21T00:00:00+02:00', imports: 20, exports: 10, netImports: 10 },
      { time: '2026-10-28T00:00:00+01:00', imports: 40, exports: 30, netImports: 10 },
    ]);
  });

  test('marks a day as partial when a country has not arrived yet', async () => {
    const ninth = '2026-12-09T00:00:00.000+01:00';
    const tenth = '2026-12-10T00:00:00.000+01:00';
    const bothDaysOf = (balanceId: string) =>
      borderWith(balanceId, { [ninth]: -10, [tenth]: -10 }, { [ninth]: 1, [tenth]: 1 });

    respondWith({
      'francia-frontera': bothDaysOf('Francia'),
      'portugal-frontera': bothDaysOf('Portugal'),
      'marruecos-frontera': bothDaysOf('Marruecos'),
      'andorra-frontera': borderWith('Andorra', { [ninth]: -10 }, { [ninth]: 1 }),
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
        partial: true,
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
        'How much electricity Spain imports from and exports to France, Portugal, Morocco and Andorra over a period, and the net balance: the total, each country, and the evolution by day, month or year. Use it for questions about electricity imports, exports, cross-border exchanges, or how much Spain buys from or sells to another country. To compare countries, leave "country" out: one call gives them all. Each point has its own countries when there are 31 points or fewer; for a longer series of one country, ask for that country. The figures are physical flows, the electricity that crossed the border, not commercial contracts. They are published about two weeks late: "missing" says which days are not there yet. It does not cover scheduled exchanges, each power line, the link with the Balearic Islands, hourly data or the value in euros.',
      inputSchema: {
        required: ['period', 'granularity'],
        properties: {
          country: {
            default: 'all',
            enum: ['all', 'france', 'portugal', 'morocco', 'andorra'],
            description:
              'Country on the other side of the border. "all", the default, gives the total of Spain and each country, so one call is enough to compare them.',
          },
          period: {
            description:
              'Range of days, in Madrid time. With granularity "month" or "year" it must cover whole months or years, and the current one can end today. Limits: 366 days, 24 months or 5 years. Data starts in 2011 by day, and in 1990 by month and year.',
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
          'Electricity that entered Spain, as a positive number. Absent when it is missing.',
      },
      exports: {
        description:
          'Electricity that left Spain, as a positive number. Absent when it is missing.',
      },
      netImports: {
        description:
          'Published net balance, or the sum of several. Positive: Spain imported more than it exported. Negative: it exported more. It can be there when "imports" or "exports" is not. Absent when none is published.',
      },
    };

    expect(tool?.outputSchema).toMatchObject({
      properties: {
        country: {
          description: 'Country that Spain exchanges electricity with, or "all" of them.',
        },
        period: { description: 'Range of days, in Madrid time.' },
        granularity: { description: 'Size of each point.' },
        unit: { description: 'Unit of all the figures.' },
        total: {
          description:
            'Exchanges of all the points together. "imports" and "exports" do not include what is in "missing".',
          properties: figures,
        },
        countries: {
          description:
            'Exchanges with each country in all the points together. Present when "country" is "all". A country with no data at all is left out.',
          additionalProperties: { properties: figures },
        },
        points: {
          description: 'Exchanges over time, in order. A point with no data at all is left out.',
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
                  'Present when the point does not have all its data yet, such as the current month: "missing" says which days are not there. Its figures, and those of the whole period, will change.',
              },
            },
          },
        },
        missing: {
          description:
            'Parts of the period with no figure for imports, exports or both, for each country asked for. The balance can be there all the same. Empty when nothing is missing.',
          items: {
            properties: {
              country: { description: 'Country whose data is missing.' },
              flow: { description: 'Flow that is missing: "imports", "exports" or "both".' },
              start: { description: 'First day, as YYYY-MM-DD.' },
              end: { description: 'Last day, included, as YYYY-MM-DD.' },
              reason: {
                description:
                  'Why it is missing. "not_published_yet": the days are recent or still to come, and exchanges are published about two weeks late. "no_data": there is no figure for those days, which is not the same as a zero.',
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
      ['day', { start: '2026-12-15', end: '2026-12-24' }, 'Use it or an earlier day as "end".'],
      [
        'month',
        { start: '2027-01-01', end: '2027-01-31' },
        'Use the month of that day or an earlier one.',
      ],
      [
        'year',
        { start: '2027-01-01', end: '2027-12-31' },
        'Use the year of that day or an earlier one.',
      ],
    ])(
      'says which is the last day with data for recent dates by %s',
      async (granularity, period, advice) => {
        respondWith({
          'francia-frontera': noData(),
          'frontera-fisicos': publishedUntil('2026-12-10'),
        });

        const result = await getExchanges({ country: 'france', period, granularity });

        expect(result.isError).toBe(true);
        expect(textOf(result)).toBe(
          `There is no exchange data for "france" from ${period.start} to ${period.end} yet. Exchanges are published about two weeks late, and the last day with data is 2026-12-10. ${advice}`,
        );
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
        'There is no exchange data for "france" from 2026-12-01 to 2026-12-24 yet. Exchanges are published about two weeks late, and there is none since 2026-10-25. Use an earlier "end".',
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
