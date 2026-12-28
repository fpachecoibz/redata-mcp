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
 * Figures of a month or a year, by the id of the indicator.
 */
type Figures = Readonly<Record<string, number>>;

/**
 * Figures of each month, as YYYY-MM, or of each year, as YYYY.
 */
type FiguresByPoint = Readonly<Record<string, Figures>>;

const idsByWidget: Readonly<Record<string, readonly string[]>> = {
  'energia-gestionada-servicios-ajuste': ['10321', '10322', '10323+1839', '10324+1840'],
  'volumen-energia-servicios-ajuste-variacion': ['10325', '10325-lpd'],
  'energia-restricciones': ['701', '702', '720', '721'],
  'precios-restricciones': ['10326', '10327', '10340', '10341'],
  'banda-regulacion-secundaria': ['632', '633', '10388'],
  'energia-precios-regulacion-secundaria': ['680', '681', '718/680', '719/681'],
  'energia-precios-regulacion-terciaria': ['10395', '10394', '716/10395', '717/10394'],
  'reserva-potencia-adicional': ['627', '711/627'],
  'energia-precios-ponderados-gestion-desvios': ['714/666', '715/667', '714+715', '666+667'],
};

const widgetsInGroups = new Set([
  'precios-restricciones',
  'energia-precios-ponderados-gestion-desvios',
]);

const startOf = (point: string) => {
  const [year, month = '01'] = point.split('-');
  const isSummerTime = month >= '04' && month <= '10';

  return `${year}-${month}-01T00:00:00.000${isSummerTime ? '+02:00' : '+01:00'}`;
};

const respondWith = (published: FiguresByPoint) =>
  spyOn(globalThis, 'fetch').mockImplementation(
    Object.assign(
      async (input: string | URL | Request) => {
        const { pathname, searchParams } = new URL(input instanceof Request ? input.url : input);
        const widget = pathname.replace('/es/datos/mercados/', '');
        const start = searchParams.get('start_date') ?? '';
        const end = searchParams.get('end_date') ?? '';

        const indicators = (idsByWidget[widget] ?? [])
          .map((id) => ({
            id,
            attributes: {
              values: Object.entries(published)
                .filter(([point]) => startOf(point) >= start && startOf(point) <= end)
                .flatMap(([point, { [id]: value }]) =>
                  value === undefined ? [] : [{ value, datetime: startOf(point) }],
                ),
            },
          }))
          .filter(({ attributes }) => attributes.values.length > 0);

        const groups = [{ attributes: { content: [] } }, { attributes: { content: indicators } }];

        return indicators.length > 0
          ? Response.json({ included: widgetsInGroups.has(widget) ? groups : indicators })
          : Response.json(
              { errors: [{ description: 'No hay datos para los filtros seleccionados.' }] },
              { status: 502 },
            );
      },
      { preconnect: () => {} },
    ),
  );

const year2018: Figures = {
  '10321': 11_136_849.8,
  '10322': -663_094.7,
  '10323+1839': 4_884_710.4,
  '10324+1840': -3_098_921.9,
  '10325': 19_783_576.8,
  '10325-lpd': -4.619_820_278_761_377,
  '701': 10_968_544,
  '702': -373_543.7,
  '720': 168_305.8,
  '721': -289_551,
  '10326': 88.495_606_848_357_55,
  '10327': 54.326_367_716_483_546,
  '10340': 114.648_295_244_039_93,
  '10341': 21.919_876_399_514_507,
  '632': 616.456_506_849_32,
  '633': -515.882_990_867_58,
  '10388': 23.417_318_103_041_058,
  '680': 1_086_235,
  '681': -1_506_229.8,
  '718/680': 57.490_239_616_657_54,
  '719/681': 50.917_240_543_242_48,
  '10395': 1_913_492.8,
  '10394': -1_117_800.8,
  '716/10395': 64.975_151_137_229_26,
  '717/10394': 34.629_564_158_479_76,
  '627': 5_332_691.7,
  '711/627': 11.064_503_275_147_146,
  '714/666': 67.594_511_349_866_04,
  '715/667': 44.636_382_620_612_34,
  '714+715': 148_611_907.52,
  '666+667': 2_359_873.9,
};

const textOf = ({ content }: CallToolResult) =>
  content.map((block) => (block.type === 'text' ? block.text : '')).join('\n');

const isObject = (value: unknown): value is Readonly<Record<string, unknown>> =>
  typeof value === 'object' && value !== null;

const listFieldsWithoutDescription = (schema: unknown, path = ''): readonly string[] => {
  if (!isObject(schema)) {
    return [];
  }

  const { items, properties } = schema;
  const fields = isObject(properties) ? Object.entries(properties) : [];

  return [
    listFieldsWithoutDescription(items, path),
    fields
      .filter(([, field]) => !isObject(field) || !field['description'])
      .map(([name]) => `${path}${name}`),
    fields.flatMap(([name, field]) => listFieldsWithoutDescription(field, `${path}${name}.`)),
  ].flat();
};

describe('get_adjustment_services', () => {
  const client = new Client({ name: 'test', version: '1.0.0' });

  const getAdjustmentServices = async (args: Readonly<Record<string, unknown>>) =>
    client.callTool({ name: 'get_adjustment_services', arguments: args });

  const findTool = async () => {
    const { tools } = await client.listTools();

    return tools.find(({ name }) => name === 'get_adjustment_services');
  };

  beforeEach(async () => {
    setSystemTime(new Date('2026-12-27T12:00:00+01:00'));

    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();

    await createServer().connect(serverTransport);
    await client.connect(clientTransport);
  });

  afterEach(async () => {
    await client.close();
    mock.restore();
    setSystemTime();
  });

  test('gives the energy and the price of each service of a year, also as text', async () => {
    respondWith({ '2018': year2018 });

    const result = await getAdjustmentServices({
      period: { start: '2018-01-01', end: '2018-12-31' },
      granularity: 'year',
    });

    const figures = {
      total: { energy: 19_783_576.8, change: -4.6 },
      balancing: { upward: 4_884_710.4, downward: 3_098_921.9 },
      services: {
        technicalConstraints: {
          energy: { upward: 11_136_849.8, downward: 663_094.7 },
          dailySchedule: {
            upward: { energy: 10_968_544, price: 88.5 },
            downward: { energy: 373_543.7, price: 54.33 },
          },
          realTime: {
            upward: { energy: 168_305.8, price: 114.65 },
            downward: { energy: 289_551, price: 21.92 },
          },
        },
        secondaryReserve: { power: { upward: 616.5, downward: 515.9 }, price: 23.42 },
        secondaryEnergy: {
          upward: { energy: 1_086_235, price: 57.49 },
          downward: { energy: 1_506_229.8, price: 50.92 },
        },
        tertiaryEnergy: {
          upward: { energy: 1_913_492.8, price: 64.98 },
          downward: { energy: 1_117_800.8, price: 34.63 },
        },
        deviationManagement: {
          energy: 2_359_873.9,
          averagePrice: 62.97,
          upwardPrice: 67.59,
          downwardPrice: 44.64,
        },
        additionalReserve: { energy: 5_332_691.7, price: 11.06 },
      },
    };

    expect(result.structuredContent).toEqual({
      region: 'mainland',
      period: { start: '2018-01-01', end: '2018-12-31' },
      granularity: 'year',
      energyUnit: 'MWh',
      priceUnit: '€/MWh',
      powerUnit: 'MW',
      summary: figures,
      points: [{ time: '2018-01-01T00:00:00+01:00', ...figures }],
      missing: [],
    });
    expect(JSON.parse(textOf(result))).toEqual(result.structuredContent);
  });

  test('gives by month what is published so far, with the month in progress as partial', async () => {
    respondWith({
      '2026-11': { '10325': 3000, '10395': 100, '716/10395': 90 },
      '2026-12': { '10325': 2000, '10395': 300, '716/10395': 110 },
    });

    const { structuredContent } = await getAdjustmentServices({
      period: { start: '2026-11-01', end: '2027-01-31' },
      granularity: 'month',
    });

    expect(structuredContent).toEqual({
      region: 'mainland',
      period: { start: '2026-11-01', end: '2027-01-31' },
      granularity: 'month',
      energyUnit: 'MWh',
      priceUnit: '€/MWh',
      powerUnit: 'MW',
      summary: {
        total: { energy: 5000 },
        services: { tertiaryEnergy: { upward: { energy: 400, price: 105 } } },
        partial: true,
      },
      points: [
        {
          time: '2026-11-01T00:00:00+01:00',
          total: { energy: 3000 },
          services: { tertiaryEnergy: { upward: { energy: 100, price: 90 } } },
        },
        {
          time: '2026-12-01T00:00:00+01:00',
          total: { energy: 2000 },
          services: { tertiaryEnergy: { upward: { energy: 300, price: 110 } } },
          partial: true,
        },
      ],
      missing: [{ start: '2027-01-01', end: '2027-01-31' }],
    });
  });

  describe('when there is no data', () => {
    test.each([
      ['2026-12-27', 'month', '2027-01-01', '2027-02-28', '2026-12-31'],
      ['2026-12-27', 'month', '2027-06-01', '2027-06-30', '2026-12-31'],
      ['2026-12-27', 'year', '2028-01-01', '2028-12-31', '2026-12-31'],
    ])(
      'says on %s until when to ask, without calling REData, by %s from %s to %s',
      async (today, granularity, start, end, lastDay) => {
        setSystemTime(new Date(`${today}T12:00:00+01:00`));

        const fetch = respondWith({});

        const result = await getAdjustmentServices({ period: { start, end }, granularity });

        expect(result.isError).toBe(true);
        expect(textOf(result)).toBe(
          `There is no data on the adjustment services from ${start} to ${end} yet. The data of each day can take a couple of days to arrive. Use an earlier period, which can end on ${lastDay} at the latest.`,
        );
        expect(fetch).not.toHaveBeenCalled();
      },
    );

    test.each([
      ['2027-01-01', 'month', '2027-01-01', '2027-01-31', '2026-12-31'],
      ['2027-01-01', 'year', '2027-01-01', '2027-12-31', '2026-12-31'],
      ['2027-01-02', 'month', '2026-12-01', '2026-12-31', '2026-11-30'],
    ])(
      'says on %s until when to ask, if REData has nothing yet, by %s from %s to %s',
      async (today, granularity, start, end, lastDay) => {
        setSystemTime(new Date(`${today}T12:00:00+01:00`));
        respondWith({});

        const result = await getAdjustmentServices({ period: { start, end }, granularity });

        expect(result.isError).toBe(true);
        expect(textOf(result)).toBe(
          `There is no data on the adjustment services from ${start} to ${end} yet. The data of each day can take a couple of days to arrive. Use an earlier period, which can end on ${lastDay} at the latest.`,
        );
      },
    );

    test('says that months that should be published have none', async () => {
      respondWith({});

      const result = await getAdjustmentServices({
        period: { start: '2024-01-01', end: '2024-03-31' },
        granularity: 'month',
      });

      expect(result.isError).toBe(true);
      expect(textOf(result)).toBe(
        'There is no data on the adjustment services from 2024-01-01 to 2024-03-31. Use other dates.',
      );
    });
  });

  test('says that REData is not available when a request fails', async () => {
    respondWith({ '2018': year2018 }).mockResolvedValueOnce(
      new Response('<html>Error</html>', { status: 503 }),
    );

    const result = await getAdjustmentServices({
      period: { start: '2018-01-01', end: '2018-12-31' },
      granularity: 'year',
    });

    expect(result.isError).toBe(true);
    expect(textOf(result)).toBe(
      'The data source (REData) is not available right now, or is blocking the requests because it got too many. The request is valid: wait two minutes before trying again.',
    );
  });

  test.each([
    [
      'starts before 2014',
      'month',
      '2013-12-01',
      '2014-06-30',
      'The data on the adjustment services with granularity "month" starts on 2014-01-01. Use that date or a later one as "start".',
    ],
    [
      'cuts a month',
      'month',
      '2026-09-15',
      '2026-10-31',
      'The period cuts a month. With granularity "month" it must cover whole months: use 2026-09-01 to 2026-10-31.',
    ],
    [
      'cuts a year and touches 4',
      'year',
      '2022-06-01',
      '2025-05-31',
      'The period cuts a year. With granularity "year" it must cover whole years: split 2022-01-01 to 2025-12-31 into several calls of 3 years at most.',
    ],
    [
      'has 4 years even from the first data',
      'year',
      '2013-01-01',
      '2017-12-31',
      'The data on the adjustment services with granularity "year" starts on 2014-01-01. Use that date or a later one as "start", and 3 years at most in each call.',
    ],
    [
      'has 25 months',
      'month',
      '2024-01-01',
      '2026-01-31',
      'The period has 25 months, and the limit with granularity "month" is 24. Use a shorter period, or split it into several calls.',
    ],
    [
      'has 4 years',
      'year',
      '2022-01-01',
      '2025-12-31',
      'The period has 4 years, and the limit with granularity "year" is 3. Use a shorter period, or split it into several calls.',
    ],
  ])('rejects a period that %s', async (_case, granularity, start, end, message) => {
    const result = await getAdjustmentServices({ period: { start, end }, granularity });

    expect(result.isError).toBe(true);
    expect(textOf(result)).toBe(message);
  });

  test('rejects granularity "day", and says which ones it has', async () => {
    const result = await getAdjustmentServices({
      period: { start: '2026-10-01', end: '2026-10-31' },
      granularity: 'day',
    });

    expect(result.isError).toBe(true);
    expect(textOf(result)).toContain('expected one of "month"|"year"');
  });

  test('tells the LLM when to use it and how to fill it in', async () => {
    const tool = await findTool();

    expect(tool).toMatchObject({
      description:
        'Which adjustment services Red Eléctrica uses to keep the grid of mainland Spain stable, how much energy each one moves and at what price, by month or year: technical constraints, secondary reserve and the energy used from it, tertiary energy, deviation management and additional reserve. Use it for how much energy is rescheduled because of technical constraints and at what price, for whether a service is used more than some years ago, or for which services explain that the adjustment services went up. For what they cost in euros, how much they weigh in the final price, or why the price of electricity went up, use get_price_breakdown. "upward" is generating more, or consuming less, than scheduled, and "downward" is generating less. The price of "downward" is what a plant gives back for the electricity it stops producing; when it is negative, the plant is paid to stop. "total" and "balancing" are figures that Red Eléctrica gives on their own, not the sum of the services: do not add them to the services, or the services to each other. To compare two years, use granularity "year" in one call or, when one of them is in progress, the finished months of each with granularity "month", with one call for each, and look at "summary". The current month has data up to today or a couple of days ago, depending on the service: do not compare anything marked as "partial" with a whole month or year.',
      inputSchema: {
        required: ['period', 'granularity'],
        properties: {
          period: {
            description:
              'Range of days, in Madrid time, since 2014-01-01. It must cover whole months with granularity "month" and whole years with "year". It can include the current month or year, which have the data published so far. Limits: 24 months or 3 years.',
            required: ['start', 'end'],
          },
          granularity: {
            enum: ['month', 'year'],
            description: 'Size of each point: "month" or "year".',
          },
        },
      },
    });
    expect(tool?.inputSchema.properties).not.toHaveProperty('region');
  });

  test('is read-only and depends on an outside service', async () => {
    const tool = await findTool();

    expect(tool?.annotations).toEqual({ readOnlyHint: true, openWorldHint: true });
  });

  test('describes every field of the answer', async () => {
    const tool = await findTool();

    expect(tool?.outputSchema?.properties).toHaveProperty('summary');
    expect(listFieldsWithoutDescription(tool?.outputSchema)).toEqual([]);
  });

  test('tells the LLM why the figures of the technical constraints can be absent', async () => {
    const tool = await findTool();

    const figures = {
      services: {
        properties: {
          technicalConstraints: {
            properties: {
              energy: {
                description:
                  'Energy of all the technical constraints, those of "dailySchedule" and "realTime" together. Absent when it has no figure and, in the summary of several points, absent in a direction when some point has none.',
              },
              dailySchedule: {
                description:
                  'Changes made the day before, to the schedule that comes out of the market. The summary of several points has no prices, because they cannot be averaged exactly: use those of the points, or granularity "year" for a whole year. Absent when no energy was moved or it has no figure, such as one not published yet.',
              },
              realTime: {
                description:
                  'Changes made on the day itself, in real time. Absent when no energy was moved or it has no figure, such as one not published yet.',
              },
            },
          },
        },
      },
    };

    expect(tool?.outputSchema).toMatchObject({
      properties: {
        summary: { properties: figures },
        points: { items: { properties: figures } },
      },
    });
  });

  test('tells the LLM not to add up the figures of Red Eléctrica and the services', async () => {
    const tool = await findTool();

    const figures = {
      total: {
        description:
          'Volume of all the adjustment services, as Red Eléctrica gives it. It is a figure of its own, not the sum of "services": do not add them up. Absent when it has no figure.',
      },
      balancing: {
        description:
          'Energy that balances generation and demand, as Red Eléctrica gives it. It is a figure of its own, not the sum of some of "services", and it is not to be added to them. In the summary of several points, absent in a direction when some point has none.',
      },
      services: {
        description:
          'Services that were used, each with its energy and its price. One that is absent moved no energy or has no figure. Do not add them up: "total" has the total volume.',
      },
    };

    expect(tool?.outputSchema).toMatchObject({
      properties: {
        summary: { properties: figures },
        points: { items: { properties: figures } },
      },
    });
  });
});
