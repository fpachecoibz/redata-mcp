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
type Prices = Readonly<Record<string, number>>;

/**
 * Figures of each month, as YYYY-MM, or of each year, as YYYY.
 */
type PricesByPoint = Readonly<Record<string, Prices>>;

const finalPrice = 'Precio total';

const energy = 'Energía de cierre';

const cost = 'Coste de servicios de ajuste';

const startOf = (point: string) => {
  const [year, month = '01'] = point.split('-');
  const isSummerTime = month >= '04' && month <= '10';

  return `${year}-${month}-01T00:00:00.000${isSummerTime ? '+02:00' : '+01:00'}`;
};

const indicatorsOf = (points: PricesByPoint) =>
  [...new Set(Object.values(points).flatMap((prices) => Object.keys(prices)))].map((id) => ({
    id,
    attributes: {
      values: Object.entries(points).flatMap(([point, { [id]: value }]) =>
        value === undefined ? [] : [{ value, datetime: startOf(point) }],
      ),
    },
  }));

const respondWith = (prices: PricesByPoint, costs: PricesByPoint = {}) =>
  spyOn(globalThis, 'fetch').mockImplementation(
    Object.assign(
      async (input: string | URL | Request) => {
        const { pathname, searchParams } = new URL(input instanceof Request ? input.url : input);
        const start = searchParams.get('start_date') ?? '';
        const end = searchParams.get('end_date') ?? '';
        const hasCosts = pathname.endsWith('/coste-servicios-ajuste');

        const indicators = indicatorsOf(
          Object.fromEntries(
            Object.entries(hasCosts ? costs : prices).filter(
              ([point]) => startOf(point) >= start && startOf(point) <= end,
            ),
          ),
        );

        return indicators.length > 0
          ? Response.json({
              included: hasCosts ? indicators : [{ attributes: { content: indicators } }],
            })
          : Response.json(
              { errors: [{ description: 'No hay datos para los filtros seleccionados.' }] },
              { status: 502 },
            );
      },
      { preconnect: () => {} },
    ),
  );

const costOfFirstMonths = (year: number, count: number, value: number): PricesByPoint =>
  Object.fromEntries(
    Array.from({ length: count }, (_, index) => [
      `${year}-${String(index + 1).padStart(2, '0')}`,
      { [cost]: value },
    ]),
  );

const october2026: Prices = {
  '883': 168.45,
  '886': -0.35,
  '884': 18.23,
  '885': 3.03,
  '889': 4.84,
  '1362': -0.89,
  '890': 0.66,
  '891': -0.69,
  '1289': -0.01,
  '893': 0.12,
  Ajustes: 25.29,
  '892': 0.13,
  [finalPrice]: 192,
  [energy]: 19_171_580.814,
};

const november2026: Prices = {
  '883': 170.6,
  '886': -0.38,
  '884': 16.13,
  '885': 3,
  '889': 4.5,
  '1362': -0.69,
  '890': 0.56,
  '891': -0.74,
  '1289': -0.01,
  '893': 0.02,
  Ajustes: 22.77,
  '892': 0.17,
  [finalPrice]: 191.69,
  [energy]: 19_687_136.495,
};

const textOf = ({ content }: CallToolResult) =>
  content.map((block) => (block.type === 'text' ? block.text : '')).join('\n');

describe('get_price_breakdown', () => {
  const client = new Client({ name: 'test', version: '1.0.0' });

  const getPriceBreakdown = async (args: Readonly<Record<string, unknown>>) =>
    client.callTool({ name: 'get_price_breakdown', arguments: args });

  const findTool = async () => {
    const { tools } = await client.listTools();

    return tools.find(({ name }) => name === 'get_price_breakdown');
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

  test('gives what the final price is made of by month, also as text', async () => {
    respondWith(
      { '2026-10': october2026, '2026-11': november2026 },
      { '2026-10': { [cost]: 455_708_475.948_78 }, '2026-11': { [cost]: 419_532_878.708_45 } },
    );

    const result = await getPriceBreakdown({
      period: { start: '2026-10-01', end: '2026-11-30' },
      granularity: 'month',
    });

    expect(result.structuredContent).toEqual({
      region: 'mainland',
      period: { start: '2026-10-01', end: '2026-11-30' },
      granularity: 'month',
      unit: '€/MWh',
      energyUnit: 'MWh',
      costUnit: '€',
      averageType: 'weighted',
      summary: {
        finalPrice: 191.84,
        components: {
          dayAhead: 169.54,
          intraday: -0.37,
          technicalConstraints: 20.18,
          secondaryReserve: 4.67,
          otherAdjustments: -0.84,
          capacityPayments: 0.15,
        },
        adjustmentServices: { price: 24.01, percentage: 12.5, cost: 875_241_355 },
        energy: 38_858_717.309,
      },
      points: [
        {
          time: '2026-10-01T00:00:00+02:00',
          finalPrice: 192,
          components: {
            dayAhead: 168.45,
            intraday: -0.35,
            technicalConstraints: 21.26,
            secondaryReserve: 4.84,
            otherAdjustments: -0.81,
            capacityPayments: 0.13,
          },
          adjustmentServices: { price: 25.29, percentage: 13.2, cost: 455_708_476 },
          energy: 19_171_580.814,
        },
        {
          time: '2026-11-01T00:00:00+01:00',
          finalPrice: 191.69,
          components: {
            dayAhead: 170.6,
            intraday: -0.38,
            technicalConstraints: 19.13,
            secondaryReserve: 4.5,
            otherAdjustments: -0.86,
            capacityPayments: 0.17,
          },
          adjustmentServices: { price: 22.77, percentage: 11.9, cost: 419_532_879 },
          energy: 19_687_136.495,
        },
      ],
      missing: [],
    });
    expect(JSON.parse(textOf(result))).toEqual(result.structuredContent);
  });

  test('gives the yearly figures, with the year in progress as partial', async () => {
    respondWith(
      {
        '2025': { '961': 60, Ajustes: 15, [finalPrice]: 75, [energy]: 1000 },
        '2026': { '961': 90, Ajustes: 20, [finalPrice]: 110, [energy]: 3000 },
      },
      { ...costOfFirstMonths(2025, 12, 1000), ...costOfFirstMonths(2026, 11, 2000) },
    );

    const { structuredContent } = await getPriceBreakdown({
      period: { start: '2025-01-01', end: '2026-12-31' },
      granularity: 'year',
    });

    expect(structuredContent).toEqual({
      region: 'mainland',
      period: { start: '2025-01-01', end: '2026-12-31' },
      granularity: 'year',
      unit: '€/MWh',
      energyUnit: 'MWh',
      costUnit: '€',
      averageType: 'weighted',
      summary: {
        finalPrice: 101.25,
        components: { dayAhead: 82.5 },
        adjustmentServices: { price: 18.75, percentage: 18.5, cost: 34_000 },
        energy: 4000,
        partial: true,
      },
      points: [
        {
          time: '2025-01-01T00:00:00+01:00',
          finalPrice: 75,
          components: { dayAhead: 60 },
          adjustmentServices: { price: 15, percentage: 20, cost: 12_000 },
          energy: 1000,
        },
        {
          time: '2026-01-01T00:00:00+01:00',
          finalPrice: 110,
          components: { dayAhead: 90 },
          adjustmentServices: { price: 20, percentage: 18.2, cost: 22_000 },
          energy: 3000,
          partial: true,
        },
      ],
      missing: [{ start: '2026-12-01', end: '2026-12-31' }],
    });
  });

  test('leaves out the month in progress of a longer period, which is partial', async () => {
    respondWith({ '2026-11': november2026 });

    const { structuredContent } = await getPriceBreakdown({
      period: { start: '2026-11-01', end: '2026-12-31' },
      granularity: 'month',
    });

    expect(structuredContent).toMatchObject({
      summary: { finalPrice: 191.69, partial: true },
      points: [{ time: '2026-11-01T00:00:00+01:00', finalPrice: 191.69 }],
      missing: [{ start: '2026-12-01', end: '2026-12-31' }],
    });
    expect(structuredContent).not.toHaveProperty('points[0].partial');
  });

  describe('when nothing is published yet', () => {
    test.each([
      ['2026-12-25', 'month', '2026-12-01', '2026-12-31', '2026-11-30'],
      ['2026-12-05', 'month', '2026-12-01', '2026-12-31', '2026-10-31'],
      ['2026-12-25', 'month', '2027-03-01', '2027-04-30', '2026-11-30'],
      ['2027-01-20', 'year', '2027-01-01', '2027-12-31', '2026-12-31'],
      ['2026-12-25', 'year', '2028-01-01', '2028-12-31', '2026-12-31'],
    ])(
      'says on %s until when to ask, without calling REData, by %s from %s to %s',
      async (today, granularity, start, end, lastDay) => {
        setSystemTime(new Date(`${today}T12:00:00+01:00`));

        const fetch = respondWith({});

        const result = await getPriceBreakdown({ period: { start, end }, granularity });

        expect(result.isError).toBe(true);
        expect(textOf(result)).toBe(
          `There is no price breakdown from ${start} to ${end} yet. Each month is published around the 11th of the next one. Use an earlier period, which can end on ${lastDay} at the latest.`,
        );
        expect(fetch).not.toHaveBeenCalled();
      },
    );

    test.each([
      ['2026-12-05', 'month', '2026-11-01', '2026-11-30', '2026-10-31'],
      ['2026-12-14', 'month', '2026-11-01', '2026-12-31', '2026-10-31'],
      ['2027-02-05', 'year', '2027-01-01', '2027-12-31', '2026-12-31'],
      ['2027-04-20', 'year', '2027-01-01', '2027-12-31', '2026-12-31'],
    ])(
      'says on %s until when to ask, if REData has nothing yet, by %s from %s to %s',
      async (today, granularity, start, end, lastDay) => {
        setSystemTime(new Date(`${today}T12:00:00+01:00`));
        respondWith({});

        const result = await getPriceBreakdown({ period: { start, end }, granularity });

        expect(result.isError).toBe(true);
        expect(textOf(result)).toBe(
          `There is no price breakdown from ${start} to ${end} yet. Each month is published around the 11th of the next one. Use an earlier period, which can end on ${lastDay} at the latest.`,
        );
      },
    );
  });

  test('says that there is no data for months that should be published', async () => {
    respondWith({});

    const result = await getPriceBreakdown({
      period: { start: '2024-01-01', end: '2024-03-31' },
      granularity: 'month',
    });

    expect(result.isError).toBe(true);
    expect(textOf(result)).toBe(
      'There is no price breakdown from 2024-01-01 to 2024-03-31. Use other dates.',
    );
  });

  test('says that REData is not available when it fails', async () => {
    spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response('<html>Error</html>', { status: 503 }),
    );

    const result = await getPriceBreakdown({
      period: { start: '2026-10-01', end: '2026-10-31' },
      granularity: 'month',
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
      'The price breakdown with granularity "month" starts on 2014-01-01. Use that date or a later one as "start".',
    ],
    [
      'cuts a month',
      'month',
      '2026-09-15',
      '2026-10-31',
      'The period cuts a month. With granularity "month" it must cover whole months: use 2026-09-01 to 2026-10-31.',
    ],
    [
      'cuts a year',
      'year',
      '2025-01-01',
      '2025-06-30',
      'The period cuts a year. With granularity "year" it must cover whole years: use 2025-01-01 to 2025-12-31.',
    ],
    [
      'has 25 months',
      'month',
      '2024-01-01',
      '2026-01-31',
      'The period has 25 months, and the limit with granularity "month" is 24. Use a shorter period, or split it into several calls.',
    ],
    [
      'has 6 years',
      'year',
      '2020-01-01',
      '2025-12-31',
      'The period has 6 years, and the limit with granularity "year" is 5. Use a shorter period, or split it into several calls.',
    ],
  ])('rejects a period that %s', async (_case, granularity, start, end, message) => {
    const result = await getPriceBreakdown({ period: { start, end }, granularity });

    expect(result.isError).toBe(true);
    expect(textOf(result)).toBe(message);
  });

  test('rejects granularity "day", and says which ones it has', async () => {
    const result = await getPriceBreakdown({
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
        'What the final price of electricity in mainland Spain is made of, by month or year: the day-ahead and intraday markets, the adjustment services that keep the grid stable, with the technical constraints on their own, the capacity payments and the gas price cap of 2022 and 2023. It also gives what the adjustment services cost in euros. Use it for why the price of electricity went up or down, whether it was the market or the adjustment services, or how much each part weighs. To explain a rise, compare the same months of two years with granularity "month", with one call for each, and look at "summary". Do not compare anything marked as "partial" with a whole year: for all the months published of the year in progress, use granularity "month". Each month is published around the 11th of the next one: for the month in progress, today or hours, use get_prices, which has only the market price and the PVPC. "dayAhead" is the same market as "spot" in get_prices, but here the hours with more electricity count more and there every hour counts the same, so the averages differ. The final price is the average for all consumers before tolls, charges and taxes, not a tariff or a bill. For how much energy each adjustment service moves, and at what price, use get_adjustment_services.',
      inputSchema: {
        required: ['period', 'granularity'],
        properties: {
          period: {
            description:
              'Range of days, in Madrid time, since 2014-01-01. It must cover whole months with granularity "month" and whole years with "year". It can include the current month or year, but only the months already published have data. Limits: 24 months or 5 years.',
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

    const breakdownFields = {
      finalPrice: {
        description:
          'Final price: the average for all consumers, before tolls, charges and taxes, so it is not the cost of a bill.',
      },
      components: {
        description:
          'Parts of the final price. A part with no figure is left out, which is not a zero.',
        properties: {
          dayAhead: {
            description:
              'Day-ahead market, where most of the electricity is bought the day before. It is the same market as "spot" in get_prices, with another average: here the hours with more electricity count more, and there every hour counts the same.',
          },
          intraday: {
            description:
              'Intraday markets, which correct what was bought the day before. It can be negative.',
          },
          technicalConstraints: {
            description:
              'Adjustment service: technical constraints, which change the plants that run so that the grid can carry the electricity safely, both in the daily schedule and in real time.',
          },
          secondaryReserve: {
            description:
              'Adjustment service: secondary reserve, the power kept ready to correct the balance between generation and demand within minutes.',
          },
          otherAdjustments: {
            description:
              'The rest of the adjustment services together, such as deviations from the schedule, balancing energy that was not delivered and power factor control. It can be negative.',
          },
          capacityPayments: {
            description: 'Capacity payments, which plants receive for being available.',
          },
          gasCap: {
            description:
              'Gas price cap of 2022 and 2023: what consumers paid to compensate power plants for it. It is not what the cap saved, because "dayAhead" was lower with it.',
          },
        },
      },
      adjustmentServices: {
        description:
          'All the adjustment services together, which keep the grid stable. They are already in "components": do not add them again.',
        properties: {
          price: {
            description: 'Price of all of them together. Absent when it has no figure.',
          },
          percentage: {
            description: 'Share of the final price, from 0 to 100. Absent when "price" is.',
          },
          cost: {
            description:
              'What all of them cost in €. That of a year is the sum of its months and, with "partial", of those published so far, which can be more than the months that the prices and "energy" cover. Absent when it, or one of the months it adds up, has no figure.',
          },
        },
      },
      energy: {
        description:
          'Electricity that the final price was paid for, in MWh. Absent when it has no figure.',
      },
    };

    expect(tool?.outputSchema).toMatchObject({
      properties: {
        region: { description: 'Part of Spain with these prices.' },
        period: { description: 'Range of days, in Madrid time.' },
        granularity: { description: 'Size of each point.' },
        unit: { description: 'Unit of all the prices. Divide by 1000 for €/kWh.' },
        energyUnit: { description: 'Unit of "energy".' },
        costUnit: { description: 'Unit of "cost".' },
        averageType: {
          description:
            'Kind of average that all the prices are. "weighted": the hours and the months with more electricity count more. In get_prices every hour counts the same, so "dayAhead" here and "spot" there differ, although they are the same market.',
        },
        summary: {
          description:
            'Final price of the whole period, its parts and its energy: the average of the points, weighted by their energy, in which a part counts as 0 in the points without it. Absent when a point has no energy to weight it by.',
          properties: {
            ...breakdownFields,
            partial: {
              description:
                'Present when some point is "partial" or some months of the period are in "missing": the figures do not cover all of it. Do not compare them with those of a whole period.',
            },
          },
        },
        points: {
          description:
            'Final price over time, in order. A month or a year with no final price published is left out.',
          items: {
            properties: {
              time: { description: 'Start of the point, in ISO 8601 with the Madrid offset.' },
              ...breakdownFields,
              partial: {
                description:
                  'Present when the figures of a year do not cover all of it yet, such as the year in progress. Its prices and its energy can cover fewer months than those already published with granularity "month". Do not compare them with those of a whole year. Only with granularity "year".',
              },
            },
          },
        },
        missing: {
          description:
            'Parts of the period with no data, such as future dates or months not published yet. Empty when nothing is missing.',
        },
      },
    });
  });
});
