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
 * Losses and demand of a point, in MWh, by the time of the point as REData gives it.
 */
type Series = Readonly<Record<string, readonly [losses: number | undefined, demand: number]>>;

const nationalScope = 'national';

const respondWith = (published: Readonly<Record<string, Series>>) =>
  spyOn(globalThis, 'fetch').mockImplementation(
    Object.assign(
      async (input: string | URL | Request) => {
        const { searchParams } = new URL(input instanceof Request ? input.url : input);
        const scope = searchParams.get('geo_limit') ?? nationalScope;
        const start = searchParams.get('start_date') ?? '';
        const end = searchParams.get('end_date') ?? '';

        const points = Object.entries(
          published[`${scope} by ${searchParams.get('time_trunc')}`] ?? {},
        ).filter(([datetime]) => datetime >= start && datetime <= end);

        const losses = points.flatMap(([datetime, [value]]) =>
          value === undefined ? [] : [{ value, datetime }],
        );
        const demand = points.map(([datetime, [, value]]) => ({ value, datetime }));

        return points.length > 0
          ? Response.json({
              included: [
                ...(losses.length > 0 ? [{ id: '1579', attributes: { values: losses } }] : []),
                { id: '10297', attributes: { values: demand } },
              ],
            })
          : Response.json(
              { errors: [{ description: 'No hay datos para los filtros seleccionados.' }] },
              { status: 502 },
            );
      },
      { preconnect: () => {} },
    ),
  );

const textOf = ({ content }: CallToolResult) =>
  content.map((block) => (block.type === 'text' ? block.text : '')).join('\n');

const monthsOf2025 = [
  '2025-01-01T00:00:00.000+01:00',
  '2025-02-01T00:00:00.000+01:00',
  '2025-03-01T00:00:00.000+01:00',
  '2025-04-01T00:00:00.000+02:00',
  '2025-05-01T00:00:00.000+02:00',
  '2025-06-01T00:00:00.000+02:00',
  '2025-07-01T00:00:00.000+02:00',
  '2025-08-01T00:00:00.000+02:00',
  '2025-09-01T00:00:00.000+02:00',
  '2025-10-01T00:00:00.000+02:00',
  '2025-11-01T00:00:00.000+01:00',
];

const december2025 = '2025-12-01T00:00:00.000+01:00';

const everyMonthOf2025 = (losses: number, demand: number): Series =>
  Object.fromEntries(
    [...monthsOf2025, december2025].map((month) => [month, [losses, demand] as const]),
  );

const spain2025 = {
  'national by month': {
    ...everyMonthOf2025(450_000, 21_000_000),
    [december2025]: [460_518.671, 26_170_665.082],
  },
  'canarias by month': everyMonthOf2025(10_000, 750_000),
  'baleares by month': everyMonthOf2025(8000, 500_000),
} as const;

describe('get_transmission_losses', () => {
  const client = new Client({ name: 'test', version: '1.0.0' });

  const getTransmissionLosses = async (args: Readonly<Record<string, unknown>>) =>
    client.callTool({ name: 'get_transmission_losses', arguments: args });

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

  const findTool = async () => {
    const { tools } = await client.listTools();

    return tools.find(({ name }) => name === 'get_transmission_losses');
  };

  test('tells the LLM when to use it and how to fill it in', async () => {
    expect(await findTool()).toMatchObject({
      description:
        'How much electricity is lost in the transmission grid of Spain, or of one part of it, on its way to consumers: the MWh, what percentage of the demand they are, and how they change by day, month or year. Use it for questions about grid losses or electricity lost in transport, whether more or less is lost than in other years, or in which month or on which day most was lost: "max" is the point with the most MWh lost, so for the month ask by month, and for the day ask by day. To compare years, use "percentage", because the MWh also depend on how much was consumed. To compare regions, such as the mainland, the Canary Islands and the Balearic Islands, call it once for each. It has data since 2006 by month and year, and since 2014 by day, but the islands have none on some of the older dates. Losses are published about two weeks late, and those of the Canary Islands about two months late, so the latest figures of Spain do not include them. Those figures are marked as "partial", "missing" says which part of Spain and which days they lack, and "percentage" compares only the losses and the demand of the days and the parts that have both. It covers the high-voltage transmission grid, not the local distribution networks that reach homes, nor what the losses cost in euros, nor Ceuta, Melilla or the autonomous communities. For how much electricity was consumed, use get_demand. For outages and the electricity not supplied because of them, use get_grid_performance.',
      inputSchema: {
        required: ['period', 'granularity'],
        properties: {
          region: {
            default: 'spain',
            enum: ['spain', 'mainland', 'canary_islands', 'balearic_islands'],
            description:
              'Part of Spain. "spain", the default, is the whole country. Ceuta, Melilla and the autonomous communities have no data on their transmission grid.',
          },
          period: {
            description:
              'Range of days, in Madrid time. With granularity "month" or "year" it must cover whole months or years, and the current one can end today. First day: 2014-01-01 by day, and 2006-01-01 by month and year. Limits: 366 days, 24 months or 5 years.',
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
    const time = { description: 'Start of the point, in ISO 8601 with the Madrid offset.' };
    const losses = { description: 'Electricity lost in the point.' };
    const percentage = {
      description:
        'Losses as a percentage of the demand, so 2.1 is 2.1%. It compares only the days and the parts of the region that have both figures. Absent when there is no demand to compare with.',
    };

    expect(tool?.outputSchema).toMatchObject({
      properties: {
        region: { description: 'Part of Spain.' },
        period: { description: 'Range of days, in Madrid time.' },
        granularity: { description: 'Size of each point.' },
        unit: { description: 'Unit of every "losses".' },
        total: {
          description: 'Losses of the period: the sum of the points.',
          properties: {
            losses: { description: 'Electricity lost in all the points together.' },
            percentage,
            partial: {
              description:
                'Present when the sum lacks part of the period: what "missing" lists, or the rest of a point in progress.',
            },
          },
        },
        max: {
          description:
            'Point with the most electricity lost, in MWh, without those that are partial. The first one if several tie. Absent when all are partial.',
          properties: { time, losses, percentage },
        },
        points: {
          description: 'Losses over time, in order. A point with no losses published is left out.',
          items: {
            properties: {
              time,
              losses,
              percentage,
              partial: {
                description:
                  'Present when the point does not have all its data: it is in progress, or "missing" lists some of its days. Its losses only cover the data there is, so do not compare them with those of a whole point.',
              },
            },
          },
        },
        missing: {
          description:
            'Days with no losses published, such as future dates or those not published yet, by region and in order. The figures do not include them. Empty when nothing is missing.',
          items: {
            properties: {
              region: {
                description:
                  'Part of the region with no losses published on those days. For "spain", each part that lacks them has its own entry.',
              },
              start: { description: 'First day, as YYYY-MM-DD.' },
              end: { description: 'Last day, included, as YYYY-MM-DD.' },
            },
          },
        },
      },
    });
  });

  test('gives the losses of a whole year in Spain, also as text', async () => {
    respondWith(spain2025);

    const result = await getTransmissionLosses({
      period: { start: '2025-01-01', end: '2025-12-31' },
      granularity: 'year',
    });

    expect(result.structuredContent).toEqual({
      region: 'spain',
      period: { start: '2025-01-01', end: '2025-12-31' },
      granularity: 'year',
      unit: 'MWh',
      total: { losses: 5_410_518.671, percentage: 2.1 },
      max: { time: '2025-01-01T00:00:00+01:00', losses: 5_410_518.671, percentage: 2.1 },
      points: [{ time: '2025-01-01T00:00:00+01:00', losses: 5_410_518.671, percentage: 2.1 }],
      missing: [],
    });
    expect(JSON.parse(textOf(result))).toEqual(result.structuredContent);
  });

  test('gives the last days with the ones not published yet in missing', async () => {
    respondWith({
      'peninsular by day': {
        '2026-12-12T00:00:00.000+01:00': [12_000, 600_000],
        '2026-12-13T00:00:00.000+01:00': [15_000, 600_000],
        '2026-12-14T00:00:00.000+01:00': [undefined, 600_000],
      },
    });

    const { structuredContent } = await getTransmissionLosses({
      region: 'mainland',
      period: { start: '2026-12-12', end: '2026-12-14' },
      granularity: 'day',
    });

    expect(structuredContent).toEqual({
      region: 'mainland',
      period: { start: '2026-12-12', end: '2026-12-14' },
      granularity: 'day',
      unit: 'MWh',
      total: { losses: 27_000, percentage: 2.25, partial: true },
      max: { time: '2026-12-13T00:00:00+01:00', losses: 15_000, percentage: 2.5 },
      points: [
        { time: '2026-12-12T00:00:00+01:00', losses: 12_000, percentage: 2 },
        { time: '2026-12-13T00:00:00+01:00', losses: 15_000, percentage: 2.5 },
      ],
      missing: [{ region: 'mainland', start: '2026-12-14', end: '2026-12-14' }],
    });
  });

  test.each([
    ['day', { start: '2026-12-14', end: '2026-12-28' }, { start: '2026-12-13', end: '2026-12-13' }],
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
    'says which is the last day with data when a period by %s has no losses yet, and suggests a period that has it',
    async (granularity, period, suggestion) => {
      respondWith({
        'national by day': {
          '2026-12-13T00:00:00.000+01:00': [15_000, 600_000],
          '2026-12-14T00:00:00.000+01:00': [undefined, 600_000],
        },
      });

      const error = await getTransmissionLosses({ period, granularity });
      const answer = await getTransmissionLosses({ period: suggestion, granularity });

      expect(error.isError).toBe(true);
      expect(textOf(error)).toBe(
        `There is no data on transmission losses for "spain" from ${period.start} to ${period.end} yet. Losses are published about two weeks late, and those of the Canary Islands about two months late, and the last day with data is 2026-12-13. Use an earlier period, such as ${suggestion.start} to ${suggestion.end}.`,
      );
      expect(answer.structuredContent).toMatchObject({
        period: suggestion,
        total: { losses: 15_000 },
      });
    },
  );

  test('says that there are no losses when REData gives none of an old period', async () => {
    respondWith({ 'baleares by month': { '2012-03-01T00:00:00.000+01:00': [undefined, 450_000] } });

    const result = await getTransmissionLosses({
      region: 'balearic_islands',
      period: { start: '2012-03-01', end: '2012-03-31' },
      granularity: 'month',
    });

    expect(result.isError).toBe(true);
    expect(textOf(result)).toBe(
      'There is no data on transmission losses for "balearic_islands" from 2012-03-01 to 2012-03-31. Use other dates.',
    );
  });

  test.each([
    [
      'ceuta',
      'There is no data on the transmission grid of "ceuta". Use one of these regions: spain, mainland, canary_islands, balearic_islands.',
    ],
    [
      'madrid',
      'There is no data on the transmission grid of "madrid". Use one of these regions: spain, mainland, canary_islands, balearic_islands. "mainland" includes "madrid".',
    ],
  ])('rejects %s, and says which regions have data', async (region, message) => {
    const result = await getTransmissionLosses({
      region,
      period: { start: '2025-01-01', end: '2025-12-31' },
      granularity: 'year',
    });

    expect(result.isError).toBe(true);
    expect(textOf(result)).toEndWith(message);
  });

  test.each([
    [
      'starts before the first year',
      'spain',
      'year',
      '2005-01-01',
      '2008-12-31',
      'The data on transmission losses for "spain" with granularity "year" starts on 2006-01-01. Use that date or a later one as "start".',
    ],
    [
      'starts before the first month',
      'mainland',
      'month',
      '2005-12-01',
      '2006-06-30',
      'The data on transmission losses for "mainland" with granularity "month" starts on 2006-01-01. Use that date or a later one as "start".',
    ],
    [
      'starts before the first day',
      'canary_islands',
      'day',
      '2013-12-31',
      '2014-01-31',
      'The data on transmission losses for "canary_islands" with granularity "day" starts on 2014-01-01. Use that date or a later one as "start".',
    ],
    [
      'cuts a month that has data by day',
      'spain',
      'month',
      '2026-09-15',
      '2026-10-31',
      'The period cuts a month. With granularity "month" it must cover whole months: use 2026-09-01 to 2026-10-31, or granularity "day" for the exact days.',
    ],
    [
      'cuts a year that has no data by day',
      'spain',
      'year',
      '2013-03-01',
      '2013-12-31',
      'The period cuts a year. With granularity "year" it must cover whole years: use 2013-01-01 to 2013-12-31.',
    ],
    [
      'has 367 days',
      'spain',
      'day',
      '2025-01-01',
      '2026-01-02',
      'The period has 367 days, and the limit with granularity "day" is 366. Use a shorter period, or split it into several calls.',
    ],
    [
      'has 25 months',
      'spain',
      'month',
      '2024-01-01',
      '2026-01-31',
      'The period has 25 months, and the limit with granularity "month" is 24. Use a shorter period, or split it into several calls.',
    ],
    [
      'has 6 years',
      'spain',
      'year',
      '2020-01-01',
      '2025-12-31',
      'The period has 6 years, and the limit with granularity "year" is 5. Use a shorter period, or split it into several calls.',
    ],
  ])('rejects a period that %s', async (_case, region, granularity, start, end, message) => {
    const result = await getTransmissionLosses({ region, period: { start, end }, granularity });

    expect(result.isError).toBe(true);
    expect(textOf(result)).toBe(message);
  });
});
