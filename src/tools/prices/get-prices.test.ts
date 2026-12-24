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

type Values = Readonly<Record<string, number>>;

const indicatorWith = (id: string, values: Values) => ({
  id,
  attributes: {
    values: Object.entries(values).map(([datetime, value]) => ({ value, datetime })),
  },
});

const respondWith = ({ pvpc, spot }: Readonly<{ pvpc?: Values; spot?: Values }>) =>
  spyOn(globalThis, 'fetch').mockResolvedValueOnce(
    Response.json({
      included: [
        ...(pvpc ? [indicatorWith('1001', pvpc)] : []),
        ...(spot ? [indicatorWith('600', spot)] : []),
      ],
    }),
  );

const answerNoData = () => {
  const description = 'No hay datos para los filtros seleccionados.';

  spyOn(globalThis, 'fetch').mockResolvedValueOnce(
    Response.json({ errors: [{ status: '502', description }] }, { status: 502 }),
  );
};

const wholeDay = (day: string, offset: string, price: number): Values =>
  Object.fromEntries(
    Array.from({ length: 24 }, (_, hour) => [
      `${day}T${String(hour).padStart(2, '0')}:00:00.000${offset}`,
      price,
    ]),
  );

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
        },
      },
      points: [
        { time: '2026-12-23T00:00:00+01:00', pvpc: 150, spot: 87.5 },
        { time: '2026-12-24T00:00:00+01:00', pvpc: 205, spot: 110 },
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
        },
      },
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

  test('tells the LLM when to use it and how to fill it in', async () => {
    const tool = await findTool();

    expect(tool).toMatchObject({
      description:
        'How much electricity costs in Spain: the PVPC, which is the regulated tariff that households can choose, and the spot market price, by hour or as daily averages. It gives the price right now, the average, and the cheapest and most expensive hour of the period. Use it for questions about electricity prices today, tomorrow or on past days. For the price now or the cheapest hours, ask for the day with granularity "hour"; for how prices have moved over a week or a month, use "day". To compare periods, call it once for each. Prices are in €/MWh: divide by 1000 for €/kWh. The PVPC includes tolls and charges, but not taxes or the fixed charge for contracted power. It does not cover monthly or yearly averages, the tariffs of the free market or the breakdown of the price.',
      inputSchema: {
        required: ['period', 'granularity'],
        properties: {
          period: {
            description:
              'Range of days, in Madrid time. It can end tomorrow, whose prices are published today. Limits: 7 days with granularity "hour", one month with "day".',
            required: ['start', 'end'],
            properties: {
              start: { description: 'First day, as YYYY-MM-DD.' },
              end: { description: 'Last day, included, as YYYY-MM-DD.' },
            },
          },
          granularity: {
            enum: ['hour', 'day'],
            description: 'Size of each point: "hour", or "day" for the average of its hours.',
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

    const summaryFields = {
      average: {
        description:
          'Average of all the hours of the period that have a price. It does not count those in "missing".',
      },
      min: {
        description:
          'Cheapest hour of the period, also when the points are days. The first one if several tie.',
        properties: { time: { description: hour }, price: { description: 'Price in that hour.' } },
      },
      max: {
        description:
          'Most expensive hour of the period, also when the points are days. The first one if several tie.',
        properties: { time: { description: hour }, price: { description: 'Price in that hour.' } },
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
            'Kind of average that "average" and the points by day are. "simple": every hour counts the same, however much electricity was consumed in it.',
        },
        current: {
          description:
            'Prices right now: those of the hour in progress. Absent when the period does not include it or it has no price.',
          properties: {
            time: { description: hour },
            pvpc: { description: 'PVPC in this hour. Absent when it is missing.' },
            spot: { description: 'Spot market price in this hour. Absent when it is missing.' },
          },
        },
        summary: {
          description:
            'Average, cheapest hour and most expensive hour of each price over the whole period.',
          properties: {
            pvpc: {
              description:
                'Summary of the PVPC, the regulated tariff. Absent when no hour of the period has it.',
              properties: summaryFields,
            },
            spot: {
              description:
                'Summary of the spot market price. Absent when no hour of the period has it.',
              properties: summaryFields,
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
                  'PVPC in the point: the price of the hour, or the average of the hours of the day. Absent when it is missing.',
              },
              spot: {
                description:
                  'Spot market price in the point: the price of the hour, or the average of the hours of the day. Absent when it is missing.',
              },
            },
          },
        },
        missing: {
          description:
            'Runs of hours of the period with no price, for each price. Empty when nothing is missing.',
          items: {
            properties: {
              price: { description: 'Price that is missing.' },
              firstHour: {
                description:
                  'Start of the first hour without it, in ISO 8601 with the Madrid offset.',
              },
              lastHour: {
                description:
                  'Start of the last hour without it, included, in ISO 8601 with the Madrid offset.',
              },
              reason: {
                description:
                  'Why it is missing. "not_published_yet": the day is still to come, and its prices are published the day before. "no_data": there is no price for those hours, such as the PVPC before 2021-06-01.',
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
      { time: '2026-12-23T00:00:00+01:00', pvpc: 150, spot: 150 },
      { time: '2026-12-24T00:00:00+01:00', pvpc: 200, spot: 200 },
      { time: '2026-12-25T00:00:00+01:00', pvpc: 100, spot: 100 },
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
      spot: {
        '2026-12-23T01:00:00.000+01:00': 50,
        '2026-12-23T01:15:00.000+01:00': 50,
        '2026-12-23T01:30:00.000+01:00': 50,
        '2026-12-23T01:45:00.000+01:00': 50.01,
        '2026-12-23T02:00:00.000+01:00': 50,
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

    expect(result.structuredContent).toHaveProperty('points', [
      { time: `${start}T00:00:00${offset}`, spot: 50 },
    ]);
  });

  describe('when REData has no data', () => {
    test('says when the prices still to come are published', async () => {
      answerNoData();

      const result = await getPrices({
        period: { start: '2026-12-26', end: '2026-12-27' },
        granularity: 'hour',
      });

      expect(result.isError).toBe(true);
      expect(textOf(result)).toBe(
        'The prices from 2026-12-26 to 2026-12-27 are not published yet. The prices of each day are published the day before, in Madrid time: the spot price in the afternoon and the PVPC around 20:45. Today is 2026-12-24. Use earlier dates, or try again later.',
      );
    });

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
      'The data source (REData) is not available right now. The request is valid: try again in a few seconds.',
    );
  });

  describe('without calling REData', () => {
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
