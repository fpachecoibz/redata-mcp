import {
  afterEach,
  beforeEach,
  describe,
  expect,
  jest,
  mock,
  setSystemTime,
  spyOn,
  test,
} from 'bun:test';

import { Client, InMemoryTransport } from '@modelcontextprotocol/client';
import type { CallToolResult } from '@modelcontextprotocol/client';

import { createServer } from '../../server.ts';

type Values = Readonly<Record<string, number>>;

const indicatorWith = (id: string, values: Values) => ({
  id,
  attributes: {
    values: Object.entries(values).map(([datetime, value]) => ({ value, datetime })),
  },
});

const firstDayInQuarters = '2025-01-01';

const inQuarters = (hourlyPrices: Values): Values =>
  Object.fromEntries(
    Object.entries(hourlyPrices).flatMap(([hour, price]) =>
      hour < firstDayInQuarters
        ? [[hour, price]]
        : ['00', '15', '30', '45'].map((minute) => [
            hour.replace(':00:00.000', `:${minute}:00.000`),
            price,
          ]),
    ),
  );

const respondWith = ({
  pvpc,
  spot,
  spotQuarters = spot && inQuarters(spot),
}: Readonly<{ pvpc?: Values; spot?: Values; spotQuarters?: Values }>) =>
  spyOn(globalThis, 'fetch').mockResolvedValueOnce(
    Response.json({
      included: [
        ...(pvpc ? [indicatorWith('1001', pvpc)] : []),
        ...(spotQuarters ? [indicatorWith('600', spotQuarters)] : []),
      ],
    }),
  );

const noData = 'No hay datos para los filtros seleccionados.';

const answerNoData = () => {
  spyOn(globalThis, 'fetch').mockResolvedValueOnce(
    Response.json({ errors: [{ status: '502', description: noData }] }, { status: 502 }),
  );
};

const wholeDay = (day: string, offset: string, price: number): Values =>
  Object.fromEntries(
    Array.from({ length: 24 }, (_, hour) => [
      `${day}T${String(hour).padStart(2, '0')}:00:00.000${offset}`,
      price,
    ]),
  );

const hourInMilliseconds = 3_600_000;

const madridClock = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'Europe/Madrid',
  dateStyle: 'short',
  timeStyle: 'medium',
});

const toMadridTime = (instant: number) => {
  const clock = madridClock.format(instant).replace(' ', 'T');
  const offset = (Date.parse(`${clock}Z`) - instant) / hourInMilliseconds;

  return `${clock}.000+0${offset}:00`;
};

const wholeDays = (start: string, end: string, price: number): Values => {
  const first = Date.parse(`${start}T00:00Z`) - 2 * hourInMilliseconds;
  const last = Date.parse(`${end}T23:00Z`);
  const count = (last - first) / hourInMilliseconds + 1;

  return Object.fromEntries(
    Array.from({ length: count }, (_, index) => toMadridTime(first + index * hourInMilliseconds))
      .filter((time) => time.slice(0, 10) >= start && time.slice(0, 10) <= end)
      .map((time) => [time, price]),
  );
};

const without = (values: Values, missingTime: string): Values =>
  Object.fromEntries(Object.entries(values).filter(([time]) => time !== missingTime));

const respondToEachRequest = ({
  pvpc = {},
  spot = {},
  spotQuarters = inQuarters(spot),
}: Readonly<{ pvpc?: Values; spot?: Values; spotQuarters?: Values }>) =>
  spyOn(globalThis, 'fetch').mockImplementation(
    Object.assign(
      async (input: string | URL | Request) => {
        const { searchParams } = new URL(input instanceof Request ? input.url : input);
        const start = searchParams.get('start_date') ?? '';
        const end = searchParams.get('end_date') ?? '';

        const included = [indicatorWith('1001', pvpc), indicatorWith('600', spotQuarters)]
          .map(({ id, attributes }) => ({
            id,
            attributes: {
              values: attributes.values.filter(
                ({ datetime }) => datetime.slice(0, 16) >= start && datetime.slice(0, 16) <= end,
              ),
            },
          }))
          .filter(({ attributes }) => attributes.values.length > 0);

        return included.length > 0
          ? Response.json({ included })
          : Response.json({ errors: [{ status: '502', description: noData }] }, { status: 502 });
      },
      { preconnect: () => {} },
    ),
  );

const noHoursAtZeroOrBelow = { hoursWithNegativeSpot: 0, hoursWithZeroSpot: 0 };

const textOf = ({ content }: CallToolResult) =>
  content.map((block) => (block.type === 'text' ? block.text : '')).join('\n');

describe('get_prices', () => {
  const client = new Client({ name: 'test', version: '1.0.0' });

  const getPrices = async (args: Readonly<Record<string, unknown>>) =>
    client.callTool({ name: 'get_prices', arguments: args });

  const findTool = async () => {
    const { tools } = await client.listTools();

    return tools.find(({ name }) => name === 'get_prices');
  };

  beforeEach(async () => {
    setSystemTime(new Date('2026-12-24T17:30:00+01:00'));

    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();

    await createServer().connect(serverTransport);
    await client.connect(clientTransport);
  });

  afterEach(async () => {
    jest.useRealTimers();
    await client.close();
    mock.restore();
    setSystemTime();
  });

  test('returns the prices of today by hour, with a summary and the price now', async () => {
    respondWith({
      pvpc: {
        ...wholeDay('2026-12-24', '+01:00', 200),
        '2026-12-24T14:00:00.000+01:00': 141.02,
        '2026-12-24T17:00:00.000+01:00': 261.93,
        '2026-12-24T18:00:00.000+01:00': 379.94,
      },
      spot: {
        ...wholeDay('2026-12-24', '+01:00', 100),
        '2026-12-24T03:00:00.000+01:00': 57.5,
        '2026-12-24T17:00:00.000+01:00': 194.55,
        '2026-12-24T19:00:00.000+01:00': 236.93,
      },
    });

    const result = await getPrices({
      period: { start: '2026-12-24', end: '2026-12-24' },
      granularity: 'hour',
    });

    expect(result.structuredContent).toEqual({
      region: 'mainland',
      period: { start: '2026-12-24', end: '2026-12-24' },
      granularity: 'hour',
      unit: '€/MWh',
      averageType: 'simple',
      current: { time: '2026-12-24T17:00:00+01:00', pvpc: 261.93, spot: 194.55 },
      summary: {
        pvpc: {
          average: 207.62,
          min: { time: '2026-12-24T14:00:00+01:00', price: 141.02 },
          max: { time: '2026-12-24T18:00:00+01:00', price: 379.94 },
        },
        spot: {
          average: 107.87,
          min: { time: '2026-12-24T03:00:00+01:00', price: 57.5 },
          max: { time: '2026-12-24T19:00:00+01:00', price: 236.93 },
          ...noHoursAtZeroOrBelow,
        },
      },
      points: [
        { time: '2026-12-24T00:00:00+01:00', pvpc: 200, spot: 100 },
        { time: '2026-12-24T01:00:00+01:00', pvpc: 200, spot: 100 },
        { time: '2026-12-24T02:00:00+01:00', pvpc: 200, spot: 100 },
        { time: '2026-12-24T03:00:00+01:00', pvpc: 200, spot: 57.5 },
        { time: '2026-12-24T04:00:00+01:00', pvpc: 200, spot: 100 },
        { time: '2026-12-24T05:00:00+01:00', pvpc: 200, spot: 100 },
        { time: '2026-12-24T06:00:00+01:00', pvpc: 200, spot: 100 },
        { time: '2026-12-24T07:00:00+01:00', pvpc: 200, spot: 100 },
        { time: '2026-12-24T08:00:00+01:00', pvpc: 200, spot: 100 },
        { time: '2026-12-24T09:00:00+01:00', pvpc: 200, spot: 100 },
        { time: '2026-12-24T10:00:00+01:00', pvpc: 200, spot: 100 },
        { time: '2026-12-24T11:00:00+01:00', pvpc: 200, spot: 100 },
        { time: '2026-12-24T12:00:00+01:00', pvpc: 200, spot: 100 },
        { time: '2026-12-24T13:00:00+01:00', pvpc: 200, spot: 100 },
        { time: '2026-12-24T14:00:00+01:00', pvpc: 141.02, spot: 100 },
        { time: '2026-12-24T15:00:00+01:00', pvpc: 200, spot: 100 },
        { time: '2026-12-24T16:00:00+01:00', pvpc: 200, spot: 100 },
        { time: '2026-12-24T17:00:00+01:00', pvpc: 261.93, spot: 194.55 },
        { time: '2026-12-24T18:00:00+01:00', pvpc: 379.94, spot: 100 },
        { time: '2026-12-24T19:00:00+01:00', pvpc: 200, spot: 236.93 },
        { time: '2026-12-24T20:00:00+01:00', pvpc: 200, spot: 100 },
        { time: '2026-12-24T21:00:00+01:00', pvpc: 200, spot: 100 },
        { time: '2026-12-24T22:00:00+01:00', pvpc: 200, spot: 100 },
        { time: '2026-12-24T23:00:00+01:00', pvpc: 200, spot: 100 },
      ],
      missing: [],
    });
  });

  test('returns the prices by day, with today as one more day', async () => {
    respondWith({
      pvpc: {
        ...wholeDay('2026-12-23', '+01:00', 150),
        ...wholeDay('2026-12-24', '+01:00', 200),
        '2026-12-24T17:00:00.000+01:00': 320,
      },
      spot: {
        ...wholeDay('2026-12-23', '+01:00', 90),
        '2026-12-23T04:00:00.000+01:00': 30,
        ...wholeDay('2026-12-24', '+01:00', 110),
      },
    });

    const { structuredContent } = await getPrices({
      period: { start: '2026-12-23', end: '2026-12-24' },
      granularity: 'day',
    });

    expect(structuredContent).toEqual({
      region: 'mainland',
      period: { start: '2026-12-23', end: '2026-12-24' },
      granularity: 'day',
      unit: '€/MWh',
      averageType: 'simple',
      current: { time: '2026-12-24T17:00:00+01:00', pvpc: 320, spot: 110 },
      summary: {
        pvpc: {
          average: 177.5,
          min: { time: '2026-12-23T00:00:00+01:00', price: 150 },
          max: { time: '2026-12-24T17:00:00+01:00', price: 320 },
        },
        spot: {
          average: 98.75,
          min: { time: '2026-12-23T04:00:00+01:00', price: 30 },
          max: { time: '2026-12-24T00:00:00+01:00', price: 110 },
          ...noHoursAtZeroOrBelow,
        },
      },
      points: [
        { time: '2026-12-23T00:00:00+01:00', pvpc: 150, spot: 87.5, ...noHoursAtZeroOrBelow },
        { time: '2026-12-24T00:00:00+01:00', pvpc: 205, spot: 110, ...noHoursAtZeroOrBelow },
      ],
      missing: [],
    });
  });

  test('gives the same answer as text, without the prices that are missing', async () => {
    respondWith({ spot: wholeDay('2020-01-01', '+01:00', 40) });

    const result = await getPrices({
      period: { start: '2020-01-01', end: '2020-01-01' },
      granularity: 'day',
    });

    expect(JSON.parse(textOf(result))).toStrictEqual({
      region: 'mainland',
      period: { start: '2020-01-01', end: '2020-01-01' },
      granularity: 'day',
      unit: '€/MWh',
      averageType: 'simple',
      summary: {
        spot: {
          average: 40,
          min: { time: '2020-01-01T00:00:00+01:00', price: 40 },
          max: { time: '2020-01-01T00:00:00+01:00', price: 40 },
          ...noHoursAtZeroOrBelow,
        },
      },
      points: [{ time: '2020-01-01T00:00:00+01:00', spot: 40, ...noHoursAtZeroOrBelow }],
      missing: [
        {
          price: 'pvpc',
          firstHour: '2020-01-01T00:00:00+01:00',
          lastHour: '2020-01-01T23:00:00+01:00',
          reason: 'no_data',
        },
      ],
    });
  });

  test('gives the quarters of an hour that are published, and tells which are missing', async () => {
    respondWith({
      pvpc: wholeDay('2026-12-24', '+01:00', 200),
      spotQuarters: {
        '2026-12-24T17:00:00.000+01:00': 100.25,
        '2026-12-24T17:15:00.000+01:00': 110.5,
        '2026-12-24T17:30:00.000+01:00': 120.75,
        '2026-12-24T17:45:00.000+01:00': 150.5,
        '2026-12-24T18:15:00.000+01:00': 90,
      },
    });

    const result = await getPrices({
      period: { start: '2026-12-24', end: '2026-12-25' },
      granularity: 'quarter_hour',
    });

    const answer = {
      region: 'mainland',
      period: { start: '2026-12-24', end: '2026-12-25' },
      granularity: 'quarter_hour',
      unit: '€/MWh',
      averageType: 'simple',
      current: { time: '2026-12-24T17:30:00+01:00', spot: 120.75 },
      summary: {
        spot: {
          average: 105.25,
          partial: true,
          min: { time: '2026-12-24T17:00:00+01:00', price: 120.5 },
          max: { time: '2026-12-24T17:00:00+01:00', price: 120.5 },
          minQuarter: { time: '2026-12-24T18:15:00+01:00', price: 90 },
          maxQuarter: { time: '2026-12-24T17:45:00+01:00', price: 150.5 },
          ...noHoursAtZeroOrBelow,
        },
      },
      points: [
        { time: '2026-12-24T17:00:00+01:00', spot: 100.25 },
        { time: '2026-12-24T17:15:00+01:00', spot: 110.5 },
        { time: '2026-12-24T17:30:00+01:00', spot: 120.75 },
        { time: '2026-12-24T17:45:00+01:00', spot: 150.5 },
        { time: '2026-12-24T18:15:00+01:00', spot: 90 },
      ],
      missing: [
        {
          price: 'spot',
          firstQuarter: '2026-12-24T00:00:00+01:00',
          lastQuarter: '2026-12-24T16:45:00+01:00',
          reason: 'no_data',
        },
        {
          price: 'spot',
          firstQuarter: '2026-12-24T18:00:00+01:00',
          lastQuarter: '2026-12-24T18:00:00+01:00',
          reason: 'no_data',
        },
        {
          price: 'spot',
          firstQuarter: '2026-12-24T18:30:00+01:00',
          lastQuarter: '2026-12-24T23:45:00+01:00',
          reason: 'no_data',
        },
        {
          price: 'spot',
          firstQuarter: '2026-12-25T00:00:00+01:00',
          lastQuarter: '2026-12-25T23:45:00+01:00',
          reason: 'not_published_yet',
        },
      ],
    };

    expect(result.structuredContent).toEqual(answer);
    expect(JSON.parse(textOf(result))).toStrictEqual(answer);
  });

  test('tells the LLM when to use it and how to fill it in', async () => {
    const tool = await findTool();

    expect(tool).toMatchObject({
      description:
        'How much electricity costs in Spain: the PVPC, which is the regulated tariff that households can choose, and the spot market price, which is the wholesale one, by hour or as averages by day, month or year. It gives the price right now, the average of the period, and its cheapest and most expensive hour; by month or year, also its cheapest and most expensive day and month. It also tells how many hours the spot price was zero or negative. Use it for questions about electricity prices now, tomorrow, on past days, or over months and years. For the price now or the cheapest hours, ask for the day with granularity "hour"; for how prices have moved over a week or a month, use "day"; for the months of a year, or the most expensive one, use "month"; for the price of a year, or how it has changed over several, use "year". Use "quarter_hour" only for the exact price of a quarter of an hour, for how much the price moves within an hour, or for someone who buys at the market price by quarters: it gives the spot price every 15 minutes, with the cheapest and most expensive quarter. For anything else within a day use "hour", also for households on the PVPC, which is set by hour and is not in the answer by quarters. Up to 2025-09-30 the four quarters of each hour have the same price, because the market still set it by hour. For how many hours the price was zero or negative, one call with "month" or "year" is enough: it counts them in the whole period and in each month or year. For exact days, such as last week, "day" counts them too, for up to one month. That is the wholesale price: when it is zero, a household on the PVPC still pays tolls and charges. What is marked as "partial" lacks part of its data: hours of the day, month, year or period, or quarters of an hour of the spot price. "missing" tells which hours of the period have no price, or which quarters with "quarter_hour". Do not compare it with something whole: for a month or a year, ask for the same days of both, such as 1 January to 25 December of each year, with one call for each. Prices are in €/MWh: divide by 1000 for €/kWh. The PVPC is not what a bill costs: it includes tolls and charges, but not taxes or the fixed charge for contracted power. For what the price is made of, or why it went up or down, use get_price_breakdown. It does not cover the tariffs of the free market, bills, forecasts or all-time price records.',
      inputSchema: {
        required: ['period', 'granularity'],
        properties: {
          period: {
            description:
              'Range of days, in Madrid time. It can end tomorrow, whose prices are published today. With granularity "month" or "year" it must start on the first day of a month or a year, and it can end on any day. Limits: 2 days with granularity "quarter_hour", 7 days with "hour", one month with "day", 24 months or 5 years. The spot price starts on 2014-01-01, or on 2025-01-01 with "quarter_hour", and the PVPC on 2021-06-01.',
            required: ['start', 'end'],
            properties: {
              start: { description: 'First day, as YYYY-MM-DD.' },
              end: { description: 'Last day, included, as YYYY-MM-DD.' },
            },
          },
          granularity: {
            enum: ['quarter_hour', 'hour', 'day', 'month', 'year'],
            description:
              'Size of each point: "hour", or "day", "month" or "year" for the average of their hours. "quarter_hour" is only for the spot price of each 15 minutes, and has no PVPC: use "hour" for it, and unless the question is about quarters.',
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

    const hour = 'Start of the hour, in ISO 8601 with the Madrid offset.';

    const quarterFields = {
      time: { description: 'Start of the quarter, in ISO 8601 with the Madrid offset.' },
      price: { description: 'Price in that quarter.' },
    };

    const dayFields = {
      time: { description: 'Start of the day, in ISO 8601 with the Madrid offset.' },
      price: { description: 'Average price of that day.' },
    };

    const monthFields = {
      time: { description: 'Start of the month, in ISO 8601 with the Madrid offset.' },
      price: { description: 'Average price of that month.' },
    };

    const summaryFields = {
      average: {
        description:
          'Average of all the hours of the period that have a price. It does not count those in "missing".',
      },
      partial: {
        description:
          'Present when some hour of the period has no price, or lacks a quarter of the spot price: the average is not that of the whole period.',
      },
      min: {
        description:
          'Cheapest hour of the period, whatever the size of the points. Only whole hours count, those that lack no quarter. The first one if several tie. Absent when no hour is whole.',
        properties: { time: { description: hour }, price: { description: 'Price in that hour.' } },
      },
      max: {
        description:
          'Most expensive hour of the period, whatever the size of the points. Only whole hours count, those that lack no quarter. The first one if several tie. Absent when no hour is whole.',
        properties: { time: { description: hour }, price: { description: 'Price in that hour.' } },
      },
      minDay: {
        description:
          'Day of the period with the lowest average. Only whole days count, those in which every hour has this price and is whole. The first one if several tie. Absent when no day is whole. Only with granularity "month" or "year".',
        properties: dayFields,
      },
      maxDay: {
        description:
          'Day of the period with the highest average. Only whole days count, those in which every hour has this price and is whole. The first one if several tie. Absent when no day is whole. Only with granularity "month" or "year".',
        properties: dayFields,
      },
      minMonth: {
        description:
          'Month of the period with the lowest average. Only whole months count, those in which every hour has this price and is whole. The first one if several tie. Absent when no month is whole. Only with granularity "month" or "year".',
        properties: monthFields,
      },
      maxMonth: {
        description:
          'Month of the period with the highest average. Only whole months count, those in which every hour has this price and is whole. The first one if several tie. Absent when no month is whole. Only with granularity "month" or "year".',
        properties: monthFields,
      },
    };

    expect(tool?.outputSchema).toMatchObject({
      properties: {
        region: {
          description:
            'Part of Spain with these prices. The PVPC is the same in the Balearic and Canary Islands, and differs in some hours in Ceuta and Melilla.',
        },
        period: { description: 'Range of days, in Madrid time.' },
        granularity: { description: 'Size of each point.' },
        unit: { description: 'Unit of all the prices. Divide by 1000 for €/kWh.' },
        averageType: {
          description:
            'Kind of average that "average" and the points by day, month and year are. "simple": every hour counts the same, however much electricity was consumed in it, so it differs from the averages weighted by energy, such as "dayAhead" in get_price_breakdown, which is the same market as "spot".',
        },
        current: {
          description:
            'Prices right now: those of the hour in progress or, with granularity "quarter_hour", the spot price of the quarter in progress. Absent when the period does not include it or it has no price.',
          properties: {
            time: {
              description:
                'Start of the hour, or of the quarter with granularity "quarter_hour", in ISO 8601 with the Madrid offset.',
            },
            pvpc: {
              description:
                'PVPC in this hour. Without taxes or the fixed charge for contracted power, so it is not the cost of a bill. Absent when it is missing, and with granularity "quarter_hour".',
            },
            spot: {
              description:
                'Spot market price in this hour, or in this quarter with granularity "quarter_hour". Absent when it is missing.',
            },
            partial: {
              description:
                'Present when this hour lacks some of the four quarters that the spot price has had since 2025-01-01: "spot" is the average of those there are. Never with granularity "quarter_hour".',
            },
          },
        },
        summary: {
          description:
            'Average and extremes of each price over the whole period: its cheapest and most expensive hour and, with granularity "month" or "year", also day and month, or with "quarter_hour", also quarter of an hour. For the spot price, also how many hours it was zero or negative.',
          properties: {
            pvpc: {
              description:
                'Summary of the PVPC, the regulated tariff. Without taxes or the fixed charge for contracted power, so it is not the cost of a bill. Absent when no hour of the period has it, and with granularity "quarter_hour".',
              properties: summaryFields,
            },
            spot: {
              description:
                'Summary of the spot market price. Absent when no hour of the period has it.',
              properties: {
                ...summaryFields,
                minQuarter: {
                  description:
                    'Cheapest quarter of an hour of the period, while "min" is a whole hour. The first one if several tie. Only with granularity "quarter_hour".',
                  properties: quarterFields,
                },
                maxQuarter: {
                  description:
                    'Most expensive quarter of an hour of the period, while "max" is a whole hour. The first one if several tie. Only with granularity "quarter_hour".',
                  properties: quarterFields,
                },
                hoursWithNegativeSpot: {
                  description:
                    'Number of hours of the period with a spot price below zero, whatever the size of the points. It goes by the price of each hour rounded to two decimals, the one given with granularity "hour". Only whole hours count, those that lack no quarter: with "partial", it covers only the hours there are. Absent when no hour is whole.',
                },
                hoursWithZeroSpot: {
                  description:
                    'Number of hours of the period with a spot price of exactly zero, whatever the size of the points. The negative ones are not in it. It goes by the price of each hour rounded to two decimals, the one given with granularity "hour". Only whole hours count, those that lack no quarter: with "partial", it covers only the hours there are. Absent when no hour is whole.',
                },
              },
            },
          },
        },
        points: {
          description: 'Prices over time, in order. A point with no price at all is left out.',
          items: {
            properties: {
              time: { description: 'Start of the point, in ISO 8601 with the Madrid offset.' },
              pvpc: {
                description:
                  'PVPC in the point: the price of the hour, or the average of the hours of the day, month or year that have it. Without taxes or the fixed charge for contracted power, so it is not the cost of a bill. Absent when no hour of the point has it, and with granularity "quarter_hour", because it is set by hour: use "hour" for it.',
              },
              spot: {
                description:
                  'Spot market price in the point: the price of the quarter or the hour, or the average of the hours of the day, month or year that have it. Absent when no hour of the point has it.',
              },
              hoursWithNegativeSpot: {
                description:
                  'Number of hours of the point with a spot price below zero. It goes by the price of each hour rounded to two decimals, the one given with granularity "hour". Only whole hours count, those that lack no quarter: with "partial", it covers only the hours there are. Absent when no hour of the point has a whole spot price. Only with granularity "day", "month" or "year".',
              },
              hoursWithZeroSpot: {
                description:
                  'Number of hours of the point with a spot price of exactly zero. The negative ones are not in it. It goes by the price of each hour rounded to two decimals, the one given with granularity "hour". Only whole hours count, those that lack no quarter: with "partial", it covers only the hours there are. Absent when no hour of the point has a whole spot price. Only with granularity "day", "month" or "year".',
              },
              partial: {
                description:
                  'Present when "pvpc", "spot" or both do not cover the whole point, and are the average of what there is. An hour is partial when it lacks some of the four quarters that the spot price has had since 2025-01-01. A day, month or year is partial when some of its hours have no price, such as those not published yet, or are partial, and a month or year also when the period ends before it does. "missing" tells which price lacks which hours of the period, but not which quarters. With granularity "quarter_hour" no point is partial: a quarter with no price is left out, and "missing" tells which. A price that is absent from the point does not count. Do not compare a partial price with a whole one.',
              },
              lastDay: {
                description:
                  'Last day that all the prices in the point reach. Only with "partial", and granularity "month" or "year".',
              },
            },
          },
        },
        missing: {
          description:
            'Runs of hours of the period with no price, for each price. An hour that only lacks some quarter of the spot price has one, so it is not here. Empty when every hour has both prices. With granularity "quarter_hour", runs of quarters with no spot price instead, whether they are a whole day or one quarter of an hour, and empty when every quarter has it.',
          items: {
            properties: {
              price: { description: 'Price that is missing.' },
              firstHour: {
                description:
                  'Start of the first hour without it, in ISO 8601 with the Madrid offset. Absent with granularity "quarter_hour", which has "firstQuarter".',
              },
              lastHour: {
                description:
                  'Start of the last hour without it, included, in ISO 8601 with the Madrid offset. Absent with granularity "quarter_hour", which has "lastQuarter".',
              },
              firstQuarter: {
                description:
                  'Start of the first quarter of an hour without it, in ISO 8601 with the Madrid offset. Only with granularity "quarter_hour".',
              },
              lastQuarter: {
                description:
                  'Start of the last quarter of an hour without it, included, in ISO 8601 with the Madrid offset. Only with granularity "quarter_hour".',
              },
              reason: {
                description:
                  'Why it is missing. "not_published_yet": the day is still to come, and its prices are published the day before. "no_data": there is no price for those hours or quarters, such as the PVPC before 2021-06-01.',
              },
            },
          },
        },
      },
    });
  });

  test('gives tomorrow without the PVPC when only the spot price is published', async () => {
    respondWith({
      pvpc: wholeDay('2026-12-24', '+01:00', 200),
      spot: {
        ...wholeDay('2026-12-24', '+01:00', 100),
        ...wholeDay('2026-12-25', '+01:00', 60),
      },
    });

    const { structuredContent } = await getPrices({
      period: { start: '2026-12-24', end: '2026-12-25' },
      granularity: 'hour',
    });

    expect(structuredContent).toMatchObject({
      summary: { pvpc: { average: 200 }, spot: { average: 80 } },
      missing: [
        {
          price: 'pvpc',
          firstHour: '2026-12-25T00:00:00+01:00',
          lastHour: '2026-12-25T23:00:00+01:00',
          reason: 'not_published_yet',
        },
      ],
    });
    expect(structuredContent).toHaveProperty('points.length', 48);
    expect(structuredContent).toHaveProperty('points[23]', {
      time: '2026-12-24T23:00:00+01:00',
      pvpc: 200,
      spot: 100,
    });
    expect(structuredContent).toHaveProperty('points[24]', {
      time: '2026-12-25T00:00:00+01:00',
      spot: 60,
    });
  });

  test('leaves out the summary of the PVPC when tomorrow has only the spot price', async () => {
    respondWith({ spot: wholeDay('2026-12-25', '+01:00', 60) });

    const { structuredContent } = await getPrices({
      period: { start: '2026-12-25', end: '2026-12-25' },
      granularity: 'day',
    });

    expect(structuredContent).toMatchObject({
      points: [{ time: '2026-12-25T00:00:00+01:00', spot: 60 }],
      missing: [{ price: 'pvpc', reason: 'not_published_yet' }],
    });
    expect(structuredContent).toHaveProperty('summary', {
      spot: {
        average: 60,
        min: { time: '2026-12-25T00:00:00+01:00', price: 60 },
        max: { time: '2026-12-25T00:00:00+01:00', price: 60 },
        ...noHoursAtZeroOrBelow,
      },
    });
  });

  test('lists the days of the week still to come as missing, for both prices', async () => {
    const published = {
      ...wholeDay('2026-12-23', '+01:00', 150),
      ...wholeDay('2026-12-24', '+01:00', 200),
      ...wholeDay('2026-12-25', '+01:00', 100),
    };

    respondWith({ pvpc: published, spot: published });

    const { structuredContent } = await getPrices({
      period: { start: '2026-12-23', end: '2026-12-27' },
      granularity: 'day',
    });

    const days = {
      firstHour: '2026-12-26T00:00:00+01:00',
      lastHour: '2026-12-27T23:00:00+01:00',
      reason: 'not_published_yet',
    };

    expect(structuredContent).toHaveProperty('points', [
      { time: '2026-12-23T00:00:00+01:00', pvpc: 150, spot: 150, ...noHoursAtZeroOrBelow },
      { time: '2026-12-24T00:00:00+01:00', pvpc: 200, spot: 200, ...noHoursAtZeroOrBelow },
      { time: '2026-12-25T00:00:00+01:00', pvpc: 100, spot: 100, ...noHoursAtZeroOrBelow },
    ]);
    expect(structuredContent).toHaveProperty('missing', [
      { price: 'pvpc', ...days },
      { price: 'spot', ...days },
    ]);
  });

  test.each(['2026-12-23', '2026-12-24'])(
    'lists a single hour without price on %s, and does not count it in the average',
    async (day) => {
      const { [`${day}T00:00:00.000+01:00`]: _missing, ...restOfDay } = wholeDay(
        day,
        '+01:00',
        100,
      );

      respondWith({ pvpc: restOfDay, spot: wholeDay(day, '+01:00', 50) });

      const { structuredContent } = await getPrices({
        period: { start: day, end: day },
        granularity: 'day',
      });

      expect(structuredContent).toMatchObject({
        summary: { pvpc: { average: 100 } },
        points: [{ time: `${day}T00:00:00+01:00`, pvpc: 100, spot: 50 }],
        missing: [
          {
            price: 'pvpc',
            firstHour: `${day}T00:00:00+01:00`,
            lastHour: `${day}T00:00:00+01:00`,
            reason: 'no_data',
          },
        ],
      });
    },
  );

  test('lists each gap of a day on its own', async () => {
    respondWith({
      pvpc: wholeDay('2026-12-23', '+01:00', 100),
      spot: {
        '2026-12-23T00:00:00.000+01:00': 50,
        '2026-12-23T03:00:00.000+01:00': 50,
        '2026-12-23T04:00:00.000+01:00': 50,
      },
    });

    const { structuredContent } = await getPrices({
      period: { start: '2026-12-23', end: '2026-12-23' },
      granularity: 'hour',
    });

    expect(structuredContent).toHaveProperty('missing', [
      {
        price: 'spot',
        firstHour: '2026-12-23T01:00:00+01:00',
        lastHour: '2026-12-23T02:00:00+01:00',
        reason: 'no_data',
      },
      {
        price: 'spot',
        firstHour: '2026-12-23T05:00:00+01:00',
        lastHour: '2026-12-23T23:00:00+01:00',
        reason: 'no_data',
      },
    ]);
  });

  test('tells the hours missing today from those of tomorrow', async () => {
    const { '2026-12-24T23:00:00.000+01:00': _missing, ...restOfToday } = wholeDay(
      '2026-12-24',
      '+01:00',
      100,
    );

    respondWith({
      pvpc: restOfToday,
      spot: {
        ...wholeDay('2026-12-24', '+01:00', 50),
        ...wholeDay('2026-12-25', '+01:00', 50),
      },
    });

    const { structuredContent } = await getPrices({
      period: { start: '2026-12-24', end: '2026-12-25' },
      granularity: 'hour',
    });

    expect(structuredContent).toHaveProperty('missing', [
      {
        price: 'pvpc',
        firstHour: '2026-12-24T23:00:00+01:00',
        lastHour: '2026-12-24T23:00:00+01:00',
        reason: 'no_data',
      },
      {
        price: 'pvpc',
        firstHour: '2026-12-25T00:00:00+01:00',
        lastHour: '2026-12-25T23:00:00+01:00',
        reason: 'not_published_yet',
      },
    ]);
  });

  test('gives only the spot price before the PVPC starts', async () => {
    respondWith({
      pvpc: wholeDay('2021-06-01', '+02:00', 120),
      spot: {
        ...wholeDay('2021-05-31', '+02:00', 70),
        ...wholeDay('2021-06-01', '+02:00', 80),
      },
    });

    const { structuredContent } = await getPrices({
      period: { start: '2021-05-31', end: '2021-06-01' },
      granularity: 'day',
    });

    expect(structuredContent).toMatchObject({
      points: [
        { time: '2021-05-31T00:00:00+02:00', spot: 70 },
        { time: '2021-06-01T00:00:00+02:00', pvpc: 120, spot: 80 },
      ],
      missing: [
        {
          price: 'pvpc',
          firstHour: '2021-05-31T00:00:00+02:00',
          lastHour: '2021-05-31T23:00:00+02:00',
          reason: 'no_data',
        },
      ],
    });
  });

  test('gives a period from before the PVPC with the spot price alone', async () => {
    respondWith({ spot: wholeDay('2020-01-01', '+01:00', 40) });

    const { structuredContent } = await getPrices({
      period: { start: '2020-01-01', end: '2020-01-01' },
      granularity: 'day',
    });

    expect(structuredContent).toMatchObject({
      points: [{ time: '2020-01-01T00:00:00+01:00', spot: 40 }],
      missing: [
        {
          price: 'pvpc',
          firstHour: '2020-01-01T00:00:00+01:00',
          lastHour: '2020-01-01T23:00:00+01:00',
          reason: 'no_data',
        },
      ],
    });
  });

  test('gives the cheapest and the most expensive hour by day too, the first in a tie', async () => {
    respondWith({
      pvpc: {
        ...wholeDay('2026-12-22', '+01:00', 100),
        '2026-12-22T04:00:00.000+01:00': 60,
        '2026-12-22T20:00:00.000+01:00': 250,
        ...wholeDay('2026-12-23', '+01:00', 100),
        '2026-12-23T04:00:00.000+01:00': 60,
        '2026-12-23T20:00:00.000+01:00': 250,
      },
    });

    const { structuredContent } = await getPrices({
      period: { start: '2026-12-22', end: '2026-12-23' },
      granularity: 'day',
    });

    expect(structuredContent).toMatchObject({
      summary: {
        pvpc: {
          min: { time: '2026-12-22T04:00:00+01:00', price: 60 },
          max: { time: '2026-12-22T20:00:00+01:00', price: 250 },
        },
      },
    });
  });

  test('takes prices that round to the same cent as a tie', async () => {
    respondWith({
      spotQuarters: {
        '2026-12-23T01:00:00.000+01:00': 50,
        '2026-12-23T01:15:00.000+01:00': 50,
        '2026-12-23T01:30:00.000+01:00': 50,
        '2026-12-23T01:45:00.000+01:00': 50.01,
        ...inQuarters({ '2026-12-23T02:00:00.000+01:00': 50 }),
      },
    });

    const { structuredContent } = await getPrices({
      period: { start: '2026-12-23', end: '2026-12-23' },
      granularity: 'hour',
    });

    expect(structuredContent).toMatchObject({
      summary: { spot: { min: { time: '2026-12-23T01:00:00+01:00', price: 50 } } },
    });
  });

  describe('when an hour of the spot price lacks a quarter', () => {
    const quartersOfToday = {
      ...inQuarters({
        ...wholeDay('2026-12-24', '+01:00', 100),
        '2026-12-24T16:00:00.000+01:00': 90,
        '2026-12-24T18:00:00.000+01:00': 300,
      }),
      '2026-12-24T17:00:00.000+01:00': 10,
      '2026-12-24T17:15:00.000+01:00': 20,
      '2026-12-24T17:30:00.000+01:00': 60,
    };

    const spotQuarters = without(
      without(quartersOfToday, '2026-12-24T17:45:00.000+01:00'),
      '2026-12-24T18:00:00.000+01:00',
    );

    const getToday = async (granularity: string) => {
      respondWith({ pvpc: wholeDay('2026-12-24', '+01:00', 200), spotQuarters });

      return getPrices({ period: { start: '2026-12-24', end: '2026-12-24' }, granularity });
    };

    test('marks the hour as partial, with the average of the quarters there are', async () => {
      const { structuredContent } = await getToday('hour');

      expect(structuredContent).toHaveProperty('points[16]', {
        time: '2026-12-24T16:00:00+01:00',
        pvpc: 200,
        spot: 90,
      });
      expect(structuredContent).toHaveProperty('points[17]', {
        time: '2026-12-24T17:00:00+01:00',
        pvpc: 200,
        spot: 30,
        partial: true,
      });
      expect(structuredContent).toHaveProperty('missing', []);
    });

    test.each(['hour', 'day'])('marks the price now as partial, by %s', async (granularity) => {
      const { structuredContent } = await getToday(granularity);

      expect(structuredContent).toHaveProperty('current', {
        time: '2026-12-24T17:00:00+01:00',
        pvpc: 200,
        spot: 30,
        partial: true,
      });
    });

    test('marks its day as partial', async () => {
      const { structuredContent } = await getToday('day');

      expect(structuredContent).toHaveProperty('points', [
        {
          time: '2026-12-24T00:00:00+01:00',
          pvpc: 200,
          spot: 105,
          ...noHoursAtZeroOrBelow,
          partial: true,
        },
      ]);
    });

    test.each(['hour', 'day'])(
      'counts it in the average of the period, marked as partial, and not as the cheapest or the most expensive, by %s',
      async (granularity) => {
        const { structuredContent } = await getToday(granularity);

        expect(structuredContent).toHaveProperty('summary.spot', {
          average: 105,
          partial: true,
          min: { time: '2026-12-24T16:00:00+01:00', price: 90 },
          max: { time: '2026-12-24T00:00:00+01:00', price: 100 },
          ...noHoursAtZeroOrBelow,
        });
        expect(structuredContent).not.toHaveProperty('summary.pvpc.partial');
      },
    );

    test.each(['hour', 'day', 'month', 'year'])(
      'gives the average alone when nothing is whole, by %s',
      async (granularity) => {
        respondWith({ spotQuarters: { '2026-01-01T10:00:00.000+01:00': 70 } });

        const result = await getPrices({
          period: { start: '2026-01-01', end: '2026-01-01' },
          granularity,
        });

        expect(JSON.parse(textOf(result))).toHaveProperty('summary.spot', {
          average: 70,
          partial: true,
        });
      },
    );

    test.each([
      ['month', '2025-01-31'],
      ['year', '2025-12-31'],
    ])('marks its %s as partial', async (granularity, end) => {
      respondToEachRequest({
        spotQuarters: without(
          inQuarters(wholeDays('2025-01-01', end, 90)),
          '2025-01-10T14:15:00.000+01:00',
        ),
      });

      const { structuredContent } = await getPrices({
        period: { start: '2025-01-01', end },
        granularity,
      });

      expect(structuredContent).toHaveProperty('points', [
        {
          time: '2025-01-01T00:00:00+01:00',
          spot: 90,
          ...noHoursAtZeroOrBelow,
          partial: true,
          lastDay: end,
        },
      ]);
    });
  });

  test('marks a day as partial when one price lacks an hour, without a last day', async () => {
    respondWith({
      pvpc: without(wholeDay('2026-12-23', '+01:00', 150), '2026-12-23T10:00:00.000+01:00'),
      spot: {
        ...wholeDay('2026-12-22', '+01:00', 80),
        ...wholeDay('2026-12-23', '+01:00', 90),
      },
    });

    const { structuredContent } = await getPrices({
      period: { start: '2026-12-22', end: '2026-12-23' },
      granularity: 'day',
    });

    expect(structuredContent).toHaveProperty('points', [
      { time: '2026-12-22T00:00:00+01:00', spot: 80, ...noHoursAtZeroOrBelow },
      {
        time: '2026-12-23T00:00:00+01:00',
        pvpc: 150,
        spot: 90,
        ...noHoursAtZeroOrBelow,
        partial: true,
      },
    ]);
  });

  test('gives tomorrow as whole by day when only the spot price is published', async () => {
    respondWith({
      pvpc: wholeDay('2026-12-24', '+01:00', 200),
      spot: {
        ...wholeDay('2026-12-24', '+01:00', 100),
        ...wholeDay('2026-12-25', '+01:00', 60),
      },
    });

    const { structuredContent } = await getPrices({
      period: { start: '2026-12-24', end: '2026-12-25' },
      granularity: 'day',
    });

    expect(structuredContent).toHaveProperty('points', [
      { time: '2026-12-24T00:00:00+01:00', pvpc: 200, spot: 100, ...noHoursAtZeroOrBelow },
      { time: '2026-12-25T00:00:00+01:00', spot: 60, ...noHoursAtZeroOrBelow },
    ]);
  });

  test('gives the price now by day too', async () => {
    respondWith({
      pvpc: {
        ...wholeDay('2026-12-24', '+01:00', 200),
        '2026-12-24T17:00:00.000+01:00': 261.93,
      },
    });

    const { structuredContent } = await getPrices({
      period: { start: '2026-12-24', end: '2026-12-24' },
      granularity: 'day',
    });

    expect(structuredContent).toHaveProperty('current', {
      time: '2026-12-24T17:00:00+01:00',
      pvpc: 261.93,
    });
  });

  test.each([
    [
      'after midnight, still the day before in UTC',
      '2026-12-24T00:30:00+01:00',
      { '2026-12-24T00:00:00.000+01:00': 180.79, '2026-12-24T23:00:00.000+01:00': 90 },
      { time: '2026-12-24T00:00:00+01:00', pvpc: 180.79 },
    ],
    [
      'in the second 02:00 of October',
      '2025-10-26T02:30:00+01:00',
      { '2025-10-26T02:00:00.000+02:00': 91.1, '2025-10-26T02:00:00.000+01:00': 85.2 },
      { time: '2025-10-26T02:00:00+01:00', pvpc: 85.2 },
    ],
  ])('gives the price now %s', async (_case, now, pvpc, current) => {
    setSystemTime(new Date(now));
    respondWith({ pvpc });

    const day = current.time.slice(0, 10);
    const { structuredContent } = await getPrices({
      period: { start: day, end: day },
      granularity: 'hour',
    });

    expect(structuredContent).toHaveProperty('current', current);
  });

  test.each([
    ['the period is in the past', '2026-12-23'],
    ['the hour in progress has none', '2026-12-24'],
  ])('leaves out the price now when %s', async (_case, day) => {
    respondWith({ pvpc: { [`${day}T16:00:00.000+01:00`]: 200 } });

    const result = await getPrices({ period: { start: day, end: day }, granularity: 'hour' });

    expect(result.isError).toBeFalsy();
    expect(JSON.parse(textOf(result))).not.toHaveProperty('current');
  });

  test.each([
    ['the first day with data', 'day', '2014-01-01', '2014-01-01', '+01:00'],
    ['7 days by hour', 'hour', '2026-12-18', '2026-12-24', '+01:00'],
    ['a month of 745 hours', 'day', '2025-10-01', '2025-10-31', '+02:00'],
    ['a month of 30 days', 'day', '2026-06-01', '2026-06-30', '+02:00'],
    ['a month of 28 days', 'day', '2026-02-01', '2026-02-28', '+01:00'],
    ['a month from the middle of another', 'day', '2026-02-10', '2026-03-09', '+01:00'],
    ['a month that ends in a shorter one', 'day', '2026-01-31', '2026-02-28', '+01:00'],
  ])('accepts %s', async (_case, granularity, start, end, offset) => {
    respondWith({ spot: { [`${start}T00:00:00.000${offset}`]: 50 } });

    const result = await getPrices({ period: { start, end }, granularity });

    expect(result.structuredContent).toMatchObject({
      points: [{ time: `${start}T00:00:00${offset}`, spot: 50 }],
    });
  });

  describe('by month and by year', () => {
    const cheapFebruary = wholeDays('2025-02-01', '2025-02-28', 50);

    const pricesOf2025 = {
      pvpc: {
        ...wholeDays('2025-01-01', '2025-12-31', 100),
        ...wholeDays('2025-02-10', '2025-02-10', 200),
        '2025-02-10T20:00:00.000+01:00': 300,
        '2025-04-13T14:00:00.000+02:00': 28,
      },
      spot: {
        ...wholeDays('2025-01-01', '2025-12-31', 60),
        ...wholeDays('2025-07-01', '2025-12-31', 80),
      },
    };

    test.each(['month', 'year'])(
      'gives the cheapest and the most expensive day and month, by %s',
      async (granularity) => {
        respondToEachRequest(pricesOf2025);

        const { structuredContent } = await getPrices({
          period: { start: '2025-01-01', end: '2025-12-31' },
          granularity,
        });

        expect(structuredContent).toHaveProperty('summary.pvpc', {
          average: 100.28,
          min: { time: '2025-04-13T14:00:00+02:00', price: 28 },
          max: { time: '2025-02-10T20:00:00+01:00', price: 300 },
          minDay: { time: '2025-04-13T00:00:00+02:00', price: 97 },
          maxDay: { time: '2025-02-10T00:00:00+01:00', price: 204.17 },
          minMonth: { time: '2025-04-01T00:00:00+02:00', price: 99.9 },
          maxMonth: { time: '2025-02-01T00:00:00+01:00', price: 103.72 },
        });
      },
    );

    test('does not take the month in progress as the most expensive one, but does its days', async () => {
      respondToEachRequest({
        pvpc: {
          ...wholeDays('2026-10-01', '2026-10-31', 150),
          ...wholeDays('2026-11-01', '2026-11-30', 210),
          ...wholeDays('2026-12-01', '2026-12-25', 220),
        },
      });

      const { structuredContent } = await getPrices({
        period: { start: '2026-10-01', end: '2026-12-31' },
        granularity: 'month',
      });

      expect(structuredContent).toMatchObject({
        summary: {
          pvpc: {
            maxDay: { time: '2026-12-01T00:00:00+01:00', price: 220 },
            minMonth: { time: '2026-10-01T00:00:00+02:00', price: 150 },
            maxMonth: { time: '2026-11-01T00:00:00+01:00', price: 210 },
          },
        },
      });
    });

    test('decides for each price on its own which months are whole', async () => {
      setSystemTime(new Date('2026-12-30T17:30:00+01:00'));
      respondToEachRequest({
        pvpc: {
          ...wholeDays('2026-11-01', '2026-11-30', 210),
          ...wholeDays('2026-12-01', '2026-12-30', 220),
        },
        spot: {
          ...wholeDays('2026-11-01', '2026-11-30', 130),
          ...wholeDays('2026-12-01', '2026-12-31', 140),
        },
      });

      const { structuredContent } = await getPrices({
        period: { start: '2026-11-01', end: '2026-12-31' },
        granularity: 'month',
      });

      expect(structuredContent).toMatchObject({
        summary: {
          pvpc: { maxMonth: { time: '2026-11-01T00:00:00+01:00', price: 210 } },
          spot: { maxMonth: { time: '2026-12-01T00:00:00+01:00', price: 140 } },
        },
      });
    });

    test('does not take a month that starts late as the cheapest one', async () => {
      respondToEachRequest({
        spot: {
          ...wholeDays('2025-01-01', '2025-01-31', 90),
          ...wholeDays('2025-02-02', '2025-02-28', 50),
        },
      });

      const { structuredContent } = await getPrices({
        period: { start: '2025-01-01', end: '2025-02-28' },
        granularity: 'month',
      });

      expect(structuredContent).toMatchObject({
        summary: { spot: { minMonth: { time: '2025-01-01T00:00:00+01:00', price: 90 } } },
      });
    });

    test.each([
      ['an hour', inQuarters(without(cheapFebruary, '2025-02-10T14:00:00.000+01:00'))],
      ['a quarter', without(inQuarters(cheapFebruary), '2025-02-10T14:15:00.000+01:00')],
    ])('does not take a month that lacks %s as the cheapest one', async (_case, february) => {
      respondToEachRequest({
        spotQuarters: {
          ...inQuarters(wholeDays('2025-01-01', '2025-01-31', 90)),
          ...february,
        },
      });

      const { structuredContent } = await getPrices({
        period: { start: '2025-01-01', end: '2025-02-28' },
        granularity: 'month',
      });

      expect(structuredContent).toMatchObject({
        summary: { spot: { minMonth: { time: '2025-01-01T00:00:00+01:00', price: 90 } } },
      });
    });

    test('does not take a day that lacks an hour or a quarter as the cheapest or the most expensive', async () => {
      const january = {
        ...wholeDays('2025-01-01', '2025-01-31', 90),
        ...wholeDays('2025-01-10', '2025-01-10', 50),
        ...wholeDays('2025-01-20', '2025-01-20', 150),
      };

      respondToEachRequest({
        spotQuarters: without(
          inQuarters(without(january, '2025-01-10T14:00:00.000+01:00')),
          '2025-01-20T14:15:00.000+01:00',
        ),
      });

      const { structuredContent } = await getPrices({
        period: { start: '2025-01-01', end: '2025-01-31' },
        granularity: 'month',
      });

      const first = { time: '2025-01-01T00:00:00+01:00', price: 90 };

      expect(structuredContent).toMatchObject({
        summary: { spot: { minDay: first, maxDay: first } },
      });
    });

    test('leaves out the extreme months when none is whole', async () => {
      respondToEachRequest({ pvpc: wholeDays('2026-12-01', '2026-12-25', 220) });

      const result = await getPrices({
        period: { start: '2026-12-01', end: '2026-12-25' },
        granularity: 'month',
      });

      const answer: unknown = JSON.parse(textOf(result));

      expect(answer).toHaveProperty('summary.pvpc.maxDay');
      expect(answer).not.toHaveProperty('summary.pvpc.minMonth');
      expect(answer).not.toHaveProperty('summary.pvpc.maxMonth');
    });

    test('gives the first day and the first month in a tie', async () => {
      respondToEachRequest({ spot: wholeDays('2025-01-01', '2025-03-31', 60) });

      const { structuredContent } = await getPrices({
        period: { start: '2025-01-01', end: '2025-03-31' },
        granularity: 'month',
      });

      const first = { time: '2025-01-01T00:00:00+01:00', price: 60 };

      expect(structuredContent).toMatchObject({
        summary: { spot: { minDay: first, maxDay: first, minMonth: first, maxMonth: first } },
      });
    });

    test('marks the summary of a price as partial when it misses hours of the period', async () => {
      respondToEachRequest({
        pvpc: wholeDays('2021-06-01', '2021-12-31', 217.67),
        spot: wholeDays('2021-01-01', '2021-12-31', 111.93),
      });

      const { structuredContent } = await getPrices({
        period: { start: '2021-01-01', end: '2021-12-31' },
        granularity: 'year',
      });

      expect(structuredContent).toHaveProperty('summary.pvpc.average', 217.67);
      expect(structuredContent).toHaveProperty('summary.pvpc.partial', true);
      expect(structuredContent).not.toHaveProperty('summary.spot.partial');
    });

    test('does not mark the summary as partial when only the year is cut', async () => {
      respondToEachRequest({ spot: wholeDays('2026-01-01', '2026-12-25', 97) });

      const { structuredContent } = await getPrices({
        period: { start: '2026-01-01', end: '2026-12-25' },
        granularity: 'year',
      });

      expect(structuredContent).toHaveProperty('points[0].partial', true);
      expect(structuredContent).not.toHaveProperty('summary.spot.partial');
    });

    test('returns the average prices of a whole year', async () => {
      respondToEachRequest(pricesOf2025);

      const { structuredContent } = await getPrices({
        period: { start: '2025-01-01', end: '2025-12-31' },
        granularity: 'year',
      });

      expect(structuredContent).toMatchObject({
        region: 'mainland',
        period: { start: '2025-01-01', end: '2025-12-31' },
        granularity: 'year',
        unit: '€/MWh',
        averageType: 'simple',
        summary: {
          pvpc: {
            average: 100.28,
            min: { time: '2025-04-13T14:00:00+02:00', price: 28 },
            max: { time: '2025-02-10T20:00:00+01:00', price: 300 },
          },
          spot: { average: 70.08 },
        },
        points: [{ time: '2025-01-01T00:00:00+01:00', pvpc: 100.28, spot: 70.08 }],
        missing: [],
      });
    });

    test.each([
      ['23 hours', '2026-03-01', '2026-03-31', '2026-03-29', 174.3, 102.3],
      ['25 hours', '2025-10-01', '2025-10-31', '2025-10-26', 174.5, 102.5],
    ])(
      'gives a month with a day of %s the same average by day as by month',
      async (_case, start, end, day, priceOfDay, average) => {
        respondToEachRequest({
          spot: { ...wholeDays(start, end, 100), ...wholeDays(day, day, priceOfDay) },
        });

        const byDay = await getPrices({ period: { start, end }, granularity: 'day' });
        const byMonth = await getPrices({ period: { start, end }, granularity: 'month' });

        expect(byDay.structuredContent).toHaveProperty('summary.spot.average', average);
        expect(byMonth.structuredContent).toHaveProperty('summary.spot.average', average);
        expect(byMonth.structuredContent).toHaveProperty('points[0].spot', average);
      },
    );

    test('marks the month in progress as partial, and says the last day it reaches', async () => {
      const published = {
        ...wholeDays('2026-11-01', '2026-11-30', 200),
        ...wholeDays('2026-12-01', '2026-12-25', 220),
      };

      respondToEachRequest({ pvpc: published, spot: published });

      const { structuredContent } = await getPrices({
        period: { start: '2026-11-01', end: '2026-12-31' },
        granularity: 'month',
      });

      const daysToCome = {
        firstHour: '2026-12-26T00:00:00+01:00',
        lastHour: '2026-12-31T23:00:00+01:00',
        reason: 'not_published_yet',
      };

      expect(structuredContent).toMatchObject({
        points: [
          { time: '2026-11-01T00:00:00+01:00', pvpc: 200, spot: 200 },
          {
            time: '2026-12-01T00:00:00+01:00',
            pvpc: 220,
            spot: 220,
            partial: true,
            lastDay: '2026-12-25',
          },
        ],
        missing: [
          { price: 'pvpc', ...daysToCome },
          { price: 'spot', ...daysToCome },
        ],
      });
      expect(structuredContent).not.toHaveProperty('points[0].partial');
      expect(structuredContent).not.toHaveProperty('points[0].lastDay');
    });

    test('gives the PVPC of 2021 by year since June, marked as partial', async () => {
      respondToEachRequest({
        pvpc: wholeDays('2021-06-01', '2021-12-31', 200),
        spot: wholeDays('2021-01-01', '2021-12-31', 110),
      });

      const { structuredContent } = await getPrices({
        period: { start: '2021-01-01', end: '2021-12-31' },
        granularity: 'year',
      });

      expect(structuredContent).toMatchObject({
        missing: [
          {
            price: 'pvpc',
            firstHour: '2021-01-01T00:00:00+01:00',
            lastHour: '2021-05-31T23:00:00+02:00',
            reason: 'no_data',
          },
        ],
      });
      expect(structuredContent).toHaveProperty('points', [
        {
          time: '2021-01-01T00:00:00+01:00',
          pvpc: 200,
          spot: 110,
          ...noHoursAtZeroOrBelow,
          partial: true,
          lastDay: '2021-12-31',
        },
      ]);
    });

    test('gives the PVPC of 2021 by month since June', async () => {
      respondToEachRequest({
        pvpc: wholeDays('2021-06-01', '2021-06-30', 200),
        spot: wholeDays('2021-05-01', '2021-06-30', 110),
      });

      const { structuredContent } = await getPrices({
        period: { start: '2021-05-01', end: '2021-06-30' },
        granularity: 'month',
      });

      expect(structuredContent).toHaveProperty('points', [
        { time: '2021-05-01T00:00:00+02:00', spot: 110, ...noHoursAtZeroOrBelow },
        { time: '2021-06-01T00:00:00+02:00', pvpc: 200, spot: 110, ...noHoursAtZeroOrBelow },
      ]);
    });

    test('gives a year from before the PVPC with the spot price alone', async () => {
      respondToEachRequest({ spot: wholeDays('2020-01-01', '2020-12-31', 34) });

      const { structuredContent } = await getPrices({
        period: { start: '2020-01-01', end: '2020-12-31' },
        granularity: 'year',
      });

      expect(structuredContent).toHaveProperty('points', [
        { time: '2020-01-01T00:00:00+01:00', spot: 34, ...noHoursAtZeroOrBelow },
      ]);
      expect(structuredContent).not.toHaveProperty('summary.pvpc.average');
    });

    test.each([
      ['at the start', '2025-02-01T00:00:00.000+01:00'],
      ['in the middle', '2025-02-10T14:00:00.000+01:00'],
      ['at the end', '2025-02-28T23:00:00.000+01:00'],
    ])('marks a month as partial when one price lacks an hour %s', async (_case, missingHour) => {
      respondToEachRequest({
        pvpc: wholeDays('2025-02-01', '2025-02-28', 160),
        spot: without(wholeDays('2025-02-01', '2025-02-28', 110), missingHour),
      });

      const { structuredContent } = await getPrices({
        period: { start: '2025-02-01', end: '2025-02-28' },
        granularity: 'month',
      });

      expect(structuredContent).toHaveProperty('points', [
        {
          time: '2025-02-01T00:00:00+01:00',
          pvpc: 160,
          spot: 110,
          ...noHoursAtZeroOrBelow,
          partial: true,
          lastDay: '2025-02-28',
        },
      ]);
    });

    test('gives a month in which the only price starts late, marked as partial', async () => {
      respondToEachRequest({
        spot: {
          ...wholeDays('2025-01-01', '2025-01-31', 90),
          ...wholeDays('2025-02-02', '2025-02-28', 110),
        },
      });

      const { structuredContent } = await getPrices({
        period: { start: '2025-01-01', end: '2025-02-28' },
        granularity: 'month',
      });

      expect(structuredContent).toHaveProperty('points', [
        { time: '2025-01-01T00:00:00+01:00', spot: 90, ...noHoursAtZeroOrBelow },
        {
          time: '2025-02-01T00:00:00+01:00',
          spot: 110,
          ...noHoursAtZeroOrBelow,
          partial: true,
          lastDay: '2025-02-28',
        },
      ]);
    });

    test('gives an average up to the last day of the period, marked as partial', async () => {
      respondToEachRequest({
        pvpc: {
          ...wholeDays('2025-01-01', '2025-12-25', 130),
          ...wholeDays('2025-12-26', '2025-12-31', 500),
        },
        spot: wholeDays('2025-01-01', '2025-12-31', 65),
      });

      const { structuredContent } = await getPrices({
        period: { start: '2025-01-01', end: '2025-12-25' },
        granularity: 'year',
      });

      expect(structuredContent).toMatchObject({
        points: [
          {
            time: '2025-01-01T00:00:00+01:00',
            pvpc: 130,
            spot: 65,
            partial: true,
            lastDay: '2025-12-25',
          },
        ],
        missing: [],
      });
    });

    test('reaches today when only the spot price of tomorrow is published', async () => {
      respondToEachRequest({
        pvpc: wholeDays('2026-12-01', '2026-12-24', 220),
        spot: wholeDays('2026-12-01', '2026-12-25', 100),
      });

      const { structuredContent } = await getPrices({
        period: { start: '2026-12-01', end: '2026-12-25' },
        granularity: 'month',
      });

      expect(structuredContent).toMatchObject({
        points: [{ pvpc: 220, spot: 100, partial: true, lastDay: '2026-12-24' }],
        missing: [
          {
            price: 'pvpc',
            firstHour: '2026-12-25T00:00:00+01:00',
            lastHour: '2026-12-25T23:00:00+01:00',
            reason: 'not_published_yet',
          },
        ],
      });
    });

    test.each([
      ['PVPC', { pvpc: '2025-02-26', spot: '2025-02-28' }],
      ['spot price', { pvpc: '2025-02-28', spot: '2025-02-26' }],
    ])('reaches the last day of the %s when it ends first', async (_case, lastDays) => {
      respondToEachRequest({
        pvpc: wholeDays('2025-02-01', lastDays.pvpc, 160),
        spot: wholeDays('2025-02-01', lastDays.spot, 110),
      });

      const { structuredContent } = await getPrices({
        period: { start: '2025-02-01', end: '2025-02-28' },
        granularity: 'month',
      });

      expect(structuredContent).toHaveProperty('points', [
        {
          time: '2025-02-01T00:00:00+01:00',
          pvpc: 160,
          spot: 110,
          ...noHoursAtZeroOrBelow,
          partial: true,
          lastDay: '2025-02-26',
        },
      ]);
    });

    test('gives the year as whole on its last day, once it is published', async () => {
      setSystemTime(new Date('2026-12-31T17:30:00+01:00'));

      const published = wholeDays('2026-01-01', '2026-12-31', 158);

      respondToEachRequest({ pvpc: published, spot: published });

      const { structuredContent } = await getPrices({
        period: { start: '2026-01-01', end: '2026-12-31' },
        granularity: 'year',
      });

      expect(structuredContent).toHaveProperty('points', [
        { time: '2026-01-01T00:00:00+01:00', pvpc: 158, spot: 158, ...noHoursAtZeroOrBelow },
      ]);
    });
  });

  test.each([
    ['24 months', 'month', '2024-01-01', '2025-12-31', 24],
    ['4 years', 'year', '2022-01-01', '2025-12-31', 4],
  ])('accepts %s', async (_case, granularity, start, end, count) => {
    respondToEachRequest({ spot: wholeDays(start, end, 80) });

    const { structuredContent } = await getPrices({ period: { start, end }, granularity });

    expect(structuredContent).toHaveProperty('points.length', count);
  });

  test('answers 5 years in two calls, and the first one says how long to wait', async () => {
    jest.useFakeTimers({ now: new Date('2026-12-24T17:30:00+01:00') });

    const query = { period: { start: '2021-01-01', end: '2025-12-31' }, granularity: 'year' };
    const fetch = respondToEachRequest({ spot: wholeDays('2021-01-01', '2025-12-31', 80) });

    const first = await getPrices(query);

    jest.advanceTimersByTime(60_000);

    const second = await getPrices(query);

    expect(first.isError).toBe(true);
    expect(textOf(first)).toBe(
      'This call needs more requests than the data source (REData) can take right now. The request is valid: wait 60 seconds and make the same call again. It will go on from the data it already has.',
    );
    expect(second.structuredContent).toHaveProperty('points.length', 5);
    expect(fetch).toHaveBeenCalledTimes(60);
  });

  test.each([
    ['hour', {}],
    ['day', noHoursAtZeroOrBelow],
  ])('does not add the fields of longer points by %s', async (granularity, countsOfPoint) => {
    respondWith({ spot: wholeDays('2026-12-01', '2026-12-01', 90) });

    const result = await getPrices({
      period: { start: '2026-12-01', end: '2026-12-01' },
      granularity,
    });

    const answer: unknown = JSON.parse(textOf(result));
    const first = { time: '2026-12-01T00:00:00+01:00', price: 90 };

    expect(answer).toHaveProperty('summary.spot', {
      average: 90,
      min: first,
      max: first,
      ...noHoursAtZeroOrBelow,
    });
    expect(answer).toHaveProperty('points[0]', { time: first.time, spot: 90, ...countsOfPoint });
  });

  test.each(['hour', 'day'])(
    'marks the summary of the price that lacks hours of the period as partial, by %s',
    async (granularity) => {
      const today = wholeDay('2026-12-24', '+01:00', 200);

      respondWith({ pvpc: today, spot: { ...today, ...wholeDay('2026-12-25', '+01:00', 60) } });

      const { structuredContent } = await getPrices({
        period: { start: '2026-12-24', end: '2026-12-25' },
        granularity,
      });

      expect(structuredContent).toHaveProperty('summary.pvpc.partial', true);
      expect(structuredContent).not.toHaveProperty('summary.spot.partial');
    },
  );

  test('says that it took too long when all the months together take 55 seconds', async () => {
    const deadline = new AbortController();
    const timeout = spyOn(AbortSignal, 'timeout').mockReturnValue(deadline.signal);

    let requests = 0;
    let abortedRequests = 0;

    const waitUntilAborted = async (signal: AbortSignal) => {
      const { promise, reject } = Promise.withResolvers<Response>();

      signal.addEventListener('abort', () => {
        abortedRequests += 1;
        reject(signal.reason);
      });

      return promise;
    };

    spyOn(globalThis, 'fetch').mockImplementation(
      Object.assign(
        async (_input: string | URL | Request, init?: RequestInit) => {
          requests += 1;

          if (requests <= 12 || !init?.signal) {
            return Response.json({ included: [] });
          }

          const answer = waitUntilAborted(init.signal);

          if (requests === 24) {
            deadline.abort(new DOMException('Timed out.', 'TimeoutError'));
          }

          return answer;
        },
        { preconnect: () => {} },
      ),
    );

    const result = await getPrices({
      period: { start: '2022-01-01', end: '2025-12-31' },
      granularity: 'year',
    });

    expect(result.isError).toBe(true);
    expect(textOf(result)).toBe(
      'The data source (REData) took too long to answer. The request is valid: try again, or use a shorter period.',
    );
    expect(timeout.mock.calls).toEqual([[55_000]]);
    expect(abortedRequests).toBe(12);
    expect(requests).toBe(24);
  });

  test('fails when one of the months of a year does', async () => {
    const fetch = respondToEachRequest({ spot: wholeDays('2025-01-01', '2025-12-31', 65) });

    fetch.mockResolvedValueOnce(new Response('<html>Error</html>', { status: 503 }));

    const result = await getPrices({
      period: { start: '2025-01-01', end: '2025-12-31' },
      granularity: 'year',
    });

    expect(result.isError).toBe(true);
    expect(textOf(result)).toBe(
      'The data source (REData) is not available right now, or is blocking the requests because it got too many. The request is valid: wait two minutes before trying again.',
    );
  });

  describe('when REData has no data', () => {
    test.each(['quarter_hour', 'hour'])(
      'says when the prices still to come are published, by %s',
      async (granularity) => {
        answerNoData();

        const result = await getPrices({
          period: { start: '2026-12-26', end: '2026-12-27' },
          granularity,
        });

        expect(result.isError).toBe(true);
        expect(textOf(result)).toBe(
          'The prices from 2026-12-26 to 2026-12-27 are not published yet. The prices of each day are published the day before, in Madrid time: the spot price in the afternoon and the PVPC around 20:45. Today is 2026-12-24. Use earlier dates, or try again later.',
        );
      },
    );

    test.each([
      ['in the past', '2024-01-01', '2024-01-02'],
      ['from today', '2026-12-24', '2026-12-25'],
    ])('says so for a period %s', async (_case, start, end) => {
      answerNoData();

      const result = await getPrices({ period: { start, end }, granularity: 'hour' });

      expect(result.isError).toBe(true);
      expect(textOf(result)).toBe(
        `There is no price data from ${start} to ${end}. Use other dates.`,
      );
    });
  });

  test('says that REData is not available when it fails', async () => {
    spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response('<html>Error</html>', { status: 503 }),
    );

    const result = await getPrices({
      period: { start: '2026-12-24', end: '2026-12-24' },
      granularity: 'hour',
    });

    expect(result.isError).toBe(true);
    expect(textOf(result)).toBe(
      'The data source (REData) is not available right now, or is blocking the requests because it got too many. The request is valid: wait two minutes before trying again.',
    );
  });

  describe('without calling REData', () => {
    test.each([
      ['month', '2027-01-01', '2027-02-28'],
      ['year', '2027-01-01', '2027-12-31'],
    ])(
      'says when the prices still to come are published, by %s',
      async (granularity, start, end) => {
        const fetch = respondToEachRequest({});

        const result = await getPrices({ period: { start, end }, granularity });

        expect(result.isError).toBe(true);
        expect(textOf(result)).toBe(
          `The prices from ${start} to ${end} are not published yet. The prices of each day are published the day before, in Madrid time: the spot price in the afternoon and the PVPC around 20:45. Today is 2026-12-24. Use earlier dates, or try again later.`,
        );
        expect(fetch).not.toHaveBeenCalled();
      },
    );

    test('rejects a period that starts before the first prices', async () => {
      const result = await getPrices({
        period: { start: '2013-12-31', end: '2014-01-02' },
        granularity: 'hour',
      });

      expect(result.isError).toBe(true);
      expect(textOf(result)).toBe(
        'Prices start on 2014-01-01, and the PVPC on 2021-06-01. Use one of those dates or a later one as "start".',
      );
    });

    test.each([
      [
        'day',
        'Prices start on 2014-01-01, and the PVPC on 2021-06-01. Use one of those dates or a later one as "start", and one month at most in each call.',
      ],
      [
        'month',
        'Prices start on 2014-01-01, and the PVPC on 2021-06-01. Use one of those dates, or the first day of a later month, as "start".',
      ],
      [
        'year',
        'Prices start on 2014-01-01, and the PVPC has whole years since 2022-01-01. Use one of those dates, or the first day of a later year, as "start".',
      ],
    ])(
      'offers dates that it accepts when the period starts before the first prices, by %s',
      async (granularity, message) => {
        const result = await getPrices({
          period: { start: '2013-06-15', end: '2014-12-31' },
          granularity,
        });

        expect(result.isError).toBe(true);
        expect(textOf(result)).toBe(message);
      },
    );

    test('gives no limit by day when what is left from the first prices fits in one month', async () => {
      const result = await getPrices({
        period: { start: '2013-12-15', end: '2014-01-10' },
        granularity: 'day',
      });

      expect(result.isError).toBe(true);
      expect(textOf(result)).toBe(
        'Prices start on 2014-01-01, and the PVPC on 2021-06-01. Use one of those dates or a later one as "start".',
      );
    });

    test.each([
      ['hour', '2014-01-08', 'or a later one as "start", and 7 days at most in each call.'],
      [
        'month',
        '2016-01-31',
        'or the first day of a later month, as "start", and 24 months at most in each call.',
      ],
      [
        'year',
        '2019-06-30',
        'or the first day of a later year, as "start", and 5 years at most in each call.',
      ],
    ])(
      'gives the limit by %s when the period is over it even from the first prices',
      async (granularity, end, advice) => {
        const result = await getPrices({ period: { start: '2013-01-01', end }, granularity });

        expect(result.isError).toBe(true);
        expect(textOf(result)).toStartWith('Prices start on 2014-01-01, and the PVPC ');
        expect(textOf(result)).toEndWith(advice);
      },
    );

    test.each([
      [
        'month, and offers the exact days of one month',
        'month',
        '2025-03-15',
        '2025-04-14',
        'use 2025-03-01 as "start", or granularity "day" for up to one month of exact days.',
      ],
      [
        'month, and does not offer the days of more than one',
        'month',
        '2025-03-15',
        '2025-04-15',
        'use 2025-03-01 as "start".',
      ],
      [
        'month, and gives the limit when the period touches more months',
        'month',
        '2023-01-15',
        '2025-01-14',
        'use 2023-01-01 as "start", and 24 months at most in each call.',
      ],
      [
        'year, and offers the exact days of one month',
        'year',
        '2025-03-01',
        '2025-03-31',
        'use 2025-01-01 as "start", or granularity "day" for up to one month of exact days.',
      ],
      [
        'year, and gives the limit when the period touches more years',
        'year',
        '2019-06-01',
        '2024-05-31',
        'use 2019-01-01 as "start", and 5 years at most in each call.',
      ],
    ])(
      'rejects a start in the middle of a %s',
      async (_behavior, granularity, start, end, advice) => {
        const result = await getPrices({ period: { start, end }, granularity });

        expect(result.isError).toBe(true);
        expect(textOf(result)).toBe(
          `The period starts in the middle of a ${granularity}. With granularity "${granularity}" it must start on the first day of one: ${advice}`,
        );
      },
    );

    test.each([
      ['25 months', 'month', '2024-01-01', '2026-01-31', 24],
      ['6 years', 'year', '2020-01-01', '2025-12-31', 5],
    ])('rejects %s', async (length, granularity, start, end, limit) => {
      const result = await getPrices({ period: { start, end }, granularity });

      expect(result.isError).toBe(true);
      expect(textOf(result)).toBe(
        `The period has ${length}, and the limit with granularity "${granularity}" is ${limit}. Use a shorter period, or split it into several calls.`,
      );
    });

    test.each([
      [
        'offers the hours',
        '2024-12-31',
        '2025-01-01',
        ', or granularity "hour", which starts on 2014-01-01.',
      ],
      [
        'gives the limit of 2 days',
        '2024-12-28',
        '2025-01-03',
        ', and 2 days at most in each call, or granularity "hour", which starts on 2014-01-01.',
      ],
      [
        'offers the hours with their limit for 8 days',
        '2024-12-24',
        '2024-12-31',
        ', or granularity "hour" for up to 7 days.',
      ],
      ['does not offer the hours before 2014', '2013-12-30', '2014-01-02', '.'],
    ])('says when the quarters of an hour start, and %s', async (_behavior, start, end, advice) => {
      const result = await getPrices({
        period: { start, end },
        granularity: 'quarter_hour',
      });

      expect(result.isError).toBe(true);
      expect(textOf(result)).toBe(
        `The spot price by quarter of an hour starts on 2025-01-01. Use that date or a later one as "start"${advice}`,
      );
    });

    test('rejects 3 days by quarter of an hour, and offers the hours', async () => {
      const result = await getPrices({
        period: { start: '2026-12-22', end: '2026-12-24' },
        granularity: 'quarter_hour',
      });

      expect(result.isError).toBe(true);
      expect(textOf(result)).toBe(
        'The period has 3 days, and the limit with granularity "quarter_hour" is 2. Use a shorter period, granularity "hour" for up to 7 days, or split it into several calls.',
      );
    });

    test('rejects 8 days by hour', async () => {
      const result = await getPrices({
        period: { start: '2026-12-17', end: '2026-12-24' },
        granularity: 'hour',
      });

      expect(result.isError).toBe(true);
      expect(textOf(result)).toBe(
        'The period has 8 days, and the limit with granularity "hour" is 7. Use a shorter period, granularity "day", or split it into several calls.',
      );
    });

    test('does not offer the days of more than one month to a period too long by hour', async () => {
      const result = await getPrices({
        period: { start: '2026-10-01', end: '2026-11-01' },
        granularity: 'hour',
      });

      expect(result.isError).toBe(true);
      expect(textOf(result)).toBe(
        'The period has 32 days, and the limit with granularity "hour" is 7. Use a shorter period, or split it into several calls.',
      );
    });

    test.each([
      ['2026-06-01', '2026-07-01', '2026-06-30'],
      ['2026-02-01', '2026-03-01', '2026-02-28'],
      ['2026-02-10', '2026-03-10', '2026-03-09'],
      ['2026-01-31', '2026-03-01', '2026-02-28'],
      ['2026-01-30', '2026-03-01', '2026-02-28'],
      ['2025-12-15', '2026-01-15', '2026-01-14'],
    ])('rejects a month and a day, from %s to %s', async (start, end, lastDay) => {
      const result = await getPrices({ period: { start, end }, granularity: 'day' });

      expect(result.isError).toBe(true);
      expect(textOf(result)).toBe(
        `The period is longer than one month, the limit with granularity "day". From ${start} it can end on ${lastDay} at the latest. Use a shorter period, or split it into several calls.`,
      );
    });
  });
});
