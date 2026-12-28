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
 * Values of the link, by the start of the point.
 */
type Values = Readonly<Record<string, number>>;

const linkWith = (values: Values, lastUpdate?: string) => ({
  included: [
    {
      id: '1473',
      attributes: {
        'last-update': lastUpdate,
        values: Object.entries(values).map(([datetime, value]) => ({ value, datetime })),
      },
    },
  ],
});

const noData = {
  errors: [{ status: '502', description: 'No hay datos para los filtros seleccionados.' }],
};

/**
 * Bodies of the widget by the size of the points that it is asked for.
 */
type Bodies = Readonly<Partial<Record<'day' | 'month' | 'year', unknown>>>;

const respondWith = (bodies: Bodies) =>
  spyOn(globalThis, 'fetch').mockImplementation(
    Object.assign(
      async (input: string | URL | Request) => {
        const { href, pathname, searchParams } = new URL(
          input instanceof Request ? input.url : input,
        );
        const body = new Map(Object.entries(bodies)).get(searchParams.get('time_trunc') ?? '');

        if (pathname !== '/es/datos/intercambios/enlace-baleares' || body === undefined) {
          throw new Error(`Unexpected request to ${href}.`);
        }

        return Response.json(body, { status: body === noData ? 502 : 200 });
      },
      { preconnect: () => {} },
    ),
  );

const textOf = ({ content }: CallToolResult) =>
  content.map((block) => (block.type === 'text' ? block.text : '')).join('\n');

describe('get_balearic_link', () => {
  const client = new Client({ name: 'test', version: '1.0.0' });

  const getBalearicLink = async (args: Readonly<Record<string, unknown>>) =>
    client.callTool({ name: 'get_balearic_link', arguments: args });

  const findTool = async () => {
    const { tools } = await client.listTools();

    return tools.find(({ name }) => name === 'get_balearic_link');
  };

  beforeEach(async () => {
    setSystemTime(new Date('2026-12-28T12:00:00+01:00'));

    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();

    await createServer().connect(serverTransport);
    await client.connect(clientTransport);
  });

  afterEach(async () => {
    await client.close();
    mock.restore();
    setSystemTime();
  });

  test('returns what the mainland sent to the islands as a positive number, with the total', async () => {
    respondWith({
      month: linkWith({
        '2024-01-01T00:00:00.000+01:00': -120000.5,
        '2024-02-01T00:00:00.000+01:00': 300.25,
      }),
    });

    const result = await getBalearicLink({
      period: { start: '2024-01-01', end: '2024-02-29' },
      granularity: 'month',
    });

    expect(result.structuredContent).toEqual({
      period: { start: '2024-01-01', end: '2024-02-29' },
      granularity: 'month',
      unit: 'MWh',
      total: 119700.25,
      points: [
        { time: '2024-01-01T00:00:00+01:00', netToBalearicIslands: 120000.5 },
        { time: '2024-02-01T00:00:00+01:00', netToBalearicIslands: -300.25 },
      ],
      missing: [],
    });
  });

  test('returns a day with no exchange as a zero that is not negative', async () => {
    respondWith({ day: linkWith({ '2024-03-01T00:00:00.000+01:00': 0 }) });

    const result = await getBalearicLink({
      period: { start: '2024-03-01', end: '2024-03-01' },
      granularity: 'day',
    });

    expect(result.structuredContent).toMatchObject({
      total: 0,
      points: [{ netToBalearicIslands: 0 }],
    });
  });

  test('marks today as partial by day, and not the days that were over at the last update', async () => {
    respondWith({
      day: linkWith(
        {
          '2026-12-26T00:00:00.000+01:00': -2500,
          '2026-12-27T00:00:00.000+01:00': -2782,
          '2026-12-28T00:00:00.000+01:00': -3306,
        },
        '2026-12-28T09:02:31.000+01:00',
      ),
    });

    const result = await getBalearicLink({
      period: { start: '2026-12-26', end: '2026-12-28' },
      granularity: 'day',
    });

    expect(result.structuredContent).toHaveProperty('points', [
      { time: '2026-12-26T00:00:00+01:00', netToBalearicIslands: 2500 },
      { time: '2026-12-27T00:00:00+01:00', netToBalearicIslands: 2782 },
      { time: '2026-12-28T00:00:00+01:00', netToBalearicIslands: 3306, partial: true },
    ]);
    expect(result.structuredContent).toHaveProperty('missing', []);
  });

  test('marks yesterday as partial when the last update came before it was over, and lists today as missing', async () => {
    respondWith({
      day: linkWith(
        { '2026-12-26T00:00:00.000+01:00': -2500, '2026-12-27T00:00:00.000+01:00': -2782 },
        '2026-12-27T21:02:31.000+01:00',
      ),
    });

    const result = await getBalearicLink({
      period: { start: '2026-12-26', end: '2026-12-28' },
      granularity: 'day',
    });

    expect(result.structuredContent).toHaveProperty('points', [
      { time: '2026-12-26T00:00:00+01:00', netToBalearicIslands: 2500 },
      { time: '2026-12-27T00:00:00+01:00', netToBalearicIslands: 2782, partial: true },
    ]);
    expect(result.structuredContent).toHaveProperty('missing', [
      { start: '2026-12-28', end: '2026-12-28' },
    ]);
  });

  test('marks the current year as partial, and not the ones before', async () => {
    respondWith({
      year: linkWith({
        '2025-01-01T00:00:00.000+01:00': -1535837.573,
        '2026-01-01T00:00:00.000+01:00': -1497818.414,
      }),
      day: linkWith(
        { '2026-12-27T00:00:00.000+01:00': -2782, '2026-12-28T00:00:00.000+01:00': -3306 },
        '2026-12-28T09:02:31.000+01:00',
      ),
    });

    const result = await getBalearicLink({
      period: { start: '2025-01-01', end: '2026-12-28' },
      granularity: 'year',
    });

    expect(result.structuredContent).toEqual({
      period: { start: '2025-01-01', end: '2026-12-28' },
      granularity: 'year',
      unit: 'MWh',
      total: 3033655.987,
      points: [
        { time: '2025-01-01T00:00:00+01:00', netToBalearicIslands: 1535837.573 },
        { time: '2026-01-01T00:00:00+01:00', netToBalearicIslands: 1497818.414, partial: true },
      ],
      missing: [],
    });
  });

  test('lists as missing the days before the first one with data', async () => {
    respondWith({
      day: linkWith({
        '2011-11-17T00:00:00.000+01:00': -10,
        '2011-11-18T00:00:00.000+01:00': -20,
      }),
    });

    const result = await getBalearicLink({
      period: { start: '2011-11-01', end: '2011-11-18' },
      granularity: 'day',
    });

    expect(result.structuredContent).toHaveProperty('missing', [
      { start: '2011-11-01', end: '2011-11-16' },
    ]);
  });

  test('gives the same answer as text, without the fields that are absent', async () => {
    respondWith({ day: linkWith({ '2024-03-01T00:00:00.000+01:00': -4000 }) });

    const result = await getBalearicLink({
      period: { start: '2024-03-01', end: '2024-03-01' },
      granularity: 'day',
    });

    expect(JSON.parse(textOf(result))).toStrictEqual({
      period: { start: '2024-03-01', end: '2024-03-01' },
      granularity: 'day',
      unit: 'MWh',
      total: 4000,
      points: [{ time: '2024-03-01T00:00:00+01:00', netToBalearicIslands: 4000 }],
      missing: [],
    });
  });

  test('says which is the last day with data for dates still to come, and suggests a period that has it', async () => {
    const day = linkWith(
      { '2026-12-27T00:00:00.000+01:00': -2782, '2026-12-28T00:00:00.000+01:00': -3306 },
      '2026-12-28T09:02:31.000+01:00',
    );

    respondWith({ month: noData, day });

    const error = await getBalearicLink({
      period: { start: '2027-01-01', end: '2027-01-31' },
      granularity: 'month',
    });

    respondWith({ month: linkWith({ '2026-12-01T00:00:00.000+01:00': -90000 }), day });

    const answer = await getBalearicLink({
      period: { start: '2026-12-01', end: '2026-12-31' },
      granularity: 'month',
    });

    expect(error.isError).toBe(true);
    expect(textOf(error)).toBe(
      'There is no data on the link with the Balearic Islands from 2027-01-01 to 2027-01-31 yet. It is published up to today, and the last day with data is 2026-12-28. Use an earlier period, such as 2026-12-01 to 2026-12-31.',
    );
    expect(answer.structuredContent).toMatchObject({ total: 90000 });
  });

  test('asks for other dates when a period in the past has no data', async () => {
    respondWith({ day: noData });

    const result = await getBalearicLink({
      period: { start: '2011-11-01', end: '2011-11-10' },
      granularity: 'day',
    });

    expect(result.isError).toBe(true);
    expect(textOf(result)).toBe(
      'There is no data on the link with the Balearic Islands from 2011-11-01 to 2011-11-10. Use other dates.',
    );
  });

  test.each([
    [
      'starts before the data by day',
      { period: { start: '2011-10-31', end: '2011-12-31' }, granularity: 'day' },
      'Data on the link with the Balearic Islands with granularity "day" starts on 2011-11-01. Use that date or a later one as "start".',
    ],
    [
      'starts before the data by month',
      { period: { start: '2011-10-01', end: '2011-12-31' }, granularity: 'month' },
      'Data on the link with the Balearic Islands with granularity "month" starts on 2011-11-01. Use that date or a later one as "start".',
    ],
    [
      'starts before the data by year',
      { period: { start: '2010-01-01', end: '2011-12-31' }, granularity: 'year' },
      'Data on the link with the Balearic Islands with granularity "year" starts on 2011-01-01. Use that date or a later one as "start".',
    ],
    [
      'cuts a year',
      { period: { start: '2024-01-15', end: '2024-12-31' }, granularity: 'year' },
      'The period cuts a year. With granularity "year" it must cover whole years: use 2024-01-01 to 2024-12-31, or granularity "day" for the exact days.',
    ],
    [
      'cuts a year and starts before the data by day',
      { period: { start: '2011-10-15', end: '2011-12-31' }, granularity: 'year' },
      'The period cuts a year. With granularity "year" it must cover whole years: use 2011-01-01 to 2011-12-31.',
    ],
    [
      'cuts a month before the data',
      { period: { start: '2011-10-15', end: '2011-12-31' }, granularity: 'month' },
      'The period cuts a month. With granularity "month" it must cover whole months: use 2011-11-01 to 2011-12-31.',
    ],
    [
      'is too long',
      { period: { start: '2019-01-01', end: '2024-12-31' }, granularity: 'year' },
      'The period has 6 years, and the limit with granularity "year" is 5. Use a shorter period, or split it into several calls.',
    ],
  ])('explains what to change when the period %s', async (_case, args, message) => {
    const fetch = respondWith({});

    const result = await getBalearicLink(args);

    expect(result.isError).toBe(true);
    expect(textOf(result)).toBe(message);
    expect(fetch).not.toHaveBeenCalled();
  });

  test('tells the LLM when to use it and how to fill it in', async () => {
    expect(await findTool()).toMatchObject({
      description:
        'How much electricity the mainland sends to the Balearic Islands through the link between them, minus what it receives, over a period: the total and the evolution by day, month or year. Use it for questions about the link or the submarine cable between the mainland and the islands, how much electricity the islands get from the mainland, or how it has changed. Data starts in November 2011 and reaches today, whose figure can still change. It is one net figure: it does not tell what went in each direction. For what the islands consume, use get_demand; for what they generate, get_generation; for the exchanges with other countries, get_exchanges. It does not cover hourly data, the capacity of the link or the links between islands.',
      inputSchema: {
        required: ['period', 'granularity'],
        properties: {
          period: {
            description:
              'Range of days, in Madrid time. With granularity "month" or "year" it must cover whole months or years, and the current one can end today. Limits: 366 days, 24 months or 5 years. Data starts in November 2011: the first day is 2011-11-01 by day and month, and 2011-01-01 by year.',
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

  test('describes every field of the answer', async () => {
    const tool = await findTool();

    expect(tool?.outputSchema).toMatchObject({
      properties: {
        period: { description: 'Range of days, in Madrid time.' },
        granularity: { description: 'Size of each point.' },
        unit: { description: 'Unit of "total" and "netToBalearicIslands".' },
        total: {
          description:
            'Sum of "netToBalearicIslands" in all the points. It does not include what is in "missing".',
        },
        points: {
          description: 'Electricity sent over time, in order. A point with no data is left out.',
          items: {
            properties: {
              time: { description: 'Start of the point, in ISO 8601 with the Madrid offset.' },
              netToBalearicIslands: {
                description:
                  'Electricity that the mainland sent to the Balearic Islands minus the electricity it received from them. Positive: it sent more. Negative: it received more.',
              },
              partial: {
                description:
                  'Present when the point does not have all its data yet, such as today or the current month. Its figure, and the total, only cover the data there is.',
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

  test('is read-only and depends on an outside service', async () => {
    const tool = await findTool();

    expect(tool?.annotations).toEqual({ readOnlyHint: true, openWorldHint: true });
  });
});
