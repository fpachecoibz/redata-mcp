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
 * Figures of a month, by the code of their indicator.
 */
type Figures = Readonly<Record<string, number>>;

/**
 * Figures of a widget, by month as YYYY-MM.
 */
type Months = Readonly<Record<string, Figures>>;

const bodyWith = (months: Months) => ({
  included: [...new Set(Object.values(months).flatMap((figures) => Object.keys(figures)))].map(
    (id) => ({
      id,
      attributes: {
        values: Object.entries(months).flatMap(([month, { [id]: value }]) =>
          value === undefined ? [] : [{ value, datetime: `${month}-01T00:00` }],
        ),
      },
    }),
  ),
});

const respondWith = (widgets: Readonly<Record<string, Months>>) =>
  spyOn(globalThis, 'fetch').mockImplementation(
    Object.assign(
      async (input: string | URL | Request) => {
        const { pathname, searchParams } = new URL(input instanceof Request ? input.url : input);
        const firstMonth = searchParams.get('start_date')?.slice(0, 7) ?? '';
        const lastMonth = searchParams.get('end_date')?.slice(0, 7) ?? '';

        const found = Object.entries(
          widgets[pathname.replace('/es/datos/demanda/', '')] ?? {},
        ).filter(([month]) => month >= firstMonth && month <= lastMonth);

        return found.length > 0
          ? Response.json(bodyWith(Object.fromEntries(found)))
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

describe('get_demand_change', () => {
  const client = new Client({ name: 'test', version: '1.0.0' });

  const getDemandChange = async (args: Readonly<Record<string, unknown>>) =>
    client.callTool({ name: 'get_demand_change', arguments: args });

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

  const findTool = async () => {
    const { tools } = await client.listTools();

    return tools.find(({ name }) => name === 'get_demand_change');
  };

  test('tells the LLM when to use it and how to fill it in', async () => {
    expect(await findTool()).toMatchObject({
      description:
        'Why electricity demand, or consumption, went up or down in Spain or in one part of it, by month or year: how much of the change is due to the calendar, how much to the temperature, and how much is underlying. Use it for questions such as why more electricity was consumed in a month, whether consumption is growing or it is just the heat, or how much it has grown this year without the effect of the weather, which is "underlying". Every change is on the same dates a year earlier, in %. For whether demand is growing, "last12Months" is the best single figure, and every answer has it. For a month, use granularity "month". For a year, or for this year so far, use "year", with the current year in the period. It does not have the month in progress: for it, for today and for amounts of electricity, use get_demand. For the months and regions covered here, take percentages from here and amounts from get_demand, and never work one out from the other, because they do not match in some years. In February of a leap year and of the year after, the extra day can be in any component, so do not read them one by one. It does not cover forecasts, sectors of the economy, autonomous communities, Ceuta or Melilla.',
      inputSchema: {
        required: ['period', 'granularity'],
        properties: {
          region: {
            default: 'spain',
            enum: ['spain', 'mainland', 'canary_islands', 'balearic_islands'],
            description:
              'Part of Spain. "spain", the default, is the whole country. Ceuta, Melilla and the autonomous communities have no data on why their demand changes.',
          },
          period: {
            description:
              'Range of days, in Madrid time, since 2012-01-01 with granularity "month" and since 2011-01-01 with "year". It must cover whole months or years, and the current one can end today, but only the months already published have data: each one is published a few days after it ends. Limits: 24 months or 5 years.',
            required: ['start', 'end'],
          },
          granularity: {
            enum: ['month', 'year'],
            description:
              'Size of each point: "month", each month on the same month a year earlier, or "year", each year on the one before. The year in progress is compared up to its last month published.',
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

    const changeFields = {
      change: {
        description:
          'Change in demand on the same dates a year earlier, in %. Negative when it fell.',
      },
      components: {
        description:
          'Causes of the change, in percentage points. They add up to "change", except for a difference of up to about 0.02 in a few months.',
        properties: {
          calendar: {
            description:
              'Part due to the calendar: more or fewer working days and holidays than a year earlier.',
          },
          temperature: {
            description:
              'Part due to the temperature: hotter or colder than a year earlier, not than normal.',
          },
          underlying: {
            description:
              'Underlying change: what is left once the calendar and the temperature are removed. It is a change, not an amount of energy. It has everything else together: economic activity, electrification, efficiency and self-consumption, which takes demand off the grid. The source does not split it.',
          },
        },
      },
      provisional: {
        description:
          'Present while the last month in the figures is still to be revised, which can move them by up to about one point.',
      },
    };

    expect(tool?.outputSchema).toMatchObject({
      properties: {
        region: { description: 'Part of Spain.' },
        period: { description: 'Range of days, in Madrid time.' },
        granularity: { description: 'Size of each point.' },
        unit: {
          description: 'Unit of "change". Its components are percentage points of the same change.',
        },
        last12Months: {
          description:
            'Change over the 12 months up to the last one published of the period, on the 12 months before them. It is the best single figure for whether demand is growing.',
          properties: {
            period: { description: 'The 12 months that the change covers.' },
            ...changeFields,
          },
        },
        points: {
          description:
            'Change over time, in order: each month on the same month a year earlier, or each year on the one before. A point with no data is left out.',
          items: {
            properties: {
              time: { description: 'Start of the point, in ISO 8601 with the Madrid offset.' },
              ...changeFields,
              partial: {
                description:
                  'Present when the year is not published whole: the figures compare its first months, up to "lastDay", with the same months a year earlier. Only with granularity "year".',
              },
              lastDay: { description: 'Last day that the figures cover. Only with "partial".' },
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

  test('gives why demand changed by year, up to the last month published, also as text', async () => {
    respondWith({
      'variacion-componentes-anual': {
        '2025-12': { '1732': 0.041, '1733': 1.214, '1734': 1.693, '1': 2.948 },
        '2026-11': { '1732': 0.002, '1733': 0.931, '1734': 1.833, '1': 2.766 },
      },
      'variacion-componentes-movil': {
        '2026-11': { '1735': 0.077, '1736': 0.967, '1737': 1.936, '1': 2.9800000000000004 },
      },
    });

    const result = await getDemandChange({
      period: { start: '2025-01-01', end: '2026-12-25' },
      granularity: 'year',
    });

    expect(result.structuredContent).toEqual({
      region: 'spain',
      period: { start: '2025-01-01', end: '2026-12-25' },
      granularity: 'year',
      unit: '%',
      last12Months: {
        period: { start: '2025-12-01', end: '2026-11-30' },
        change: 2.98,
        components: { calendar: 0.077, temperature: 0.967, underlying: 1.936 },
        provisional: true,
      },
      points: [
        {
          time: '2025-01-01T00:00:00+01:00',
          change: 2.948,
          components: { calendar: 0.041, temperature: 1.214, underlying: 1.693 },
        },
        {
          time: '2026-01-01T00:00:00+01:00',
          change: 2.766,
          components: { calendar: 0.002, temperature: 0.931, underlying: 1.833 },
          partial: true,
          lastDay: '2026-11-30',
          provisional: true,
        },
      ],
      missing: [{ start: '2026-12-01', end: '2026-12-25' }],
    });
    expect(JSON.parse(textOf(result))).toEqual(result.structuredContent);
  });

  test('gives why demand changed by month, without the month in progress', async () => {
    respondWith({
      'variacion-componentes': {
        '2026-09': { '1729': 0.194, '1730': 3.711, '1731': 2.268, '1': 6.173 },
        '2026-10': { '1729': -1.371, '1730': -0.307, '1731': 2.772, '1': 1.0939999999999999 },
        '2026-11': { '1729': 0.265, '1730': -1.274, '1731': 0.174, '1': -0.835 },
        '2026-12': { '1729': 0.01, '1730': 0.64, '1731': 0.17, '1': 0.82 },
      },
      'variacion-componentes-movil': {
        '2026-11': { '1735': 0.077, '1736': 0.967, '1737': 1.936, '1': 2.9800000000000004 },
        '2026-12': { '1735': 0.07, '1736': 0.94, '1737': 1.7, '1': 2.71 },
      },
    });

    const { structuredContent } = await getDemandChange({
      region: 'spain',
      period: { start: '2026-09-01', end: '2026-12-25' },
      granularity: 'month',
    });

    expect(structuredContent).toEqual({
      region: 'spain',
      period: { start: '2026-09-01', end: '2026-12-25' },
      granularity: 'month',
      unit: '%',
      last12Months: {
        period: { start: '2025-12-01', end: '2026-11-30' },
        change: 2.98,
        components: { calendar: 0.077, temperature: 0.967, underlying: 1.936 },
        provisional: true,
      },
      points: [
        {
          time: '2026-09-01T00:00:00+02:00',
          change: 6.173,
          components: { calendar: 0.194, temperature: 3.711, underlying: 2.268 },
        },
        {
          time: '2026-10-01T00:00:00+02:00',
          change: 1.094,
          components: { calendar: -1.371, temperature: -0.307, underlying: 2.772 },
        },
        {
          time: '2026-11-01T00:00:00+01:00',
          change: -0.835,
          components: { calendar: 0.265, temperature: -1.274, underlying: 0.174 },
          provisional: true,
        },
      ],
      missing: [{ start: '2026-12-01', end: '2026-12-25' }],
    });
  });

  describe('when nothing is published yet', () => {
    test.each([
      ['2026-12-25', 'month', '2026-12-01', '2026-12-31', '2026-11', '2026-12', '2026-11-30'],
      ['2026-12-25', 'month', '2027-03-01', '2027-04-30', '2026-11', '2026-12', '2026-11-30'],
      ['2026-12-25', 'year', '2028-01-01', '2028-12-31', '2026-11', '2026-12', '2026-12-31'],
      ['2027-01-20', 'year', '2027-01-01', '2027-01-20', '2026-12', '2027-01', '2026-12-31'],
    ])(
      'says on %s which month is the last one, without calling REData, by %s from %s to %s',
      async (today, granularity, start, end, lastMonth, nextMonth, lastDay) => {
        setSystemTime(new Date(`${today}T12:00:00+01:00`));

        const fetch = respondWith({});

        const result = await getDemandChange({ period: { start, end }, granularity });

        expect(result.isError).toBe(true);
        expect(textOf(result)).toBe(
          `There is no data on the change in demand of "spain" from ${start} to ${end} yet. The last month available is ${lastMonth}, and the next one, ${nextMonth}, comes a few days after its last day, ${nextMonth}-31. Use an earlier period, which can end on ${lastDay} at the latest.`,
        );
        expect(fetch).not.toHaveBeenCalled();
      },
    );

    test.each([
      ['2026-12-05', 'month', '2026-12-01', '2026-12-05', '2026-10', '2026-11-30', '2026-10-31'],
      ['2026-12-02', 'month', '2026-11-01', '2026-11-30', '2026-10', '2026-11-30', '2026-10-31'],
      ['2026-12-14', 'month', '2026-11-01', '2026-12-31', '2026-10', '2026-11-30', '2026-10-31'],
      ['2027-02-02', 'year', '2027-01-01', '2027-12-31', '2026-12', '2027-01-31', '2026-12-31'],
    ])(
      'says on %s which month is the last one, if the month just finished is not out, by %s from %s to %s',
      async (today, granularity, start, end, lastMonth, endOfNextMonth, lastDay) => {
        setSystemTime(new Date(`${today}T12:00:00+01:00`));
        respondWith({});

        const result = await getDemandChange({ period: { start, end }, granularity });

        expect(result.isError).toBe(true);
        expect(textOf(result)).toBe(
          `There is no data on the change in demand of "spain" from ${start} to ${end} yet. The last month available is ${lastMonth}, and the next one, ${endOfNextMonth.slice(0, 7)}, comes a few days after its last day, ${endOfNextMonth}. Use an earlier period, which can end on ${lastDay} at the latest.`,
        );
      },
    );
  });

  test('says that there is no data for months that should be published', async () => {
    respondWith({});

    const result = await getDemandChange({
      region: 'canary_islands',
      period: { start: '2024-01-01', end: '2024-03-31' },
      granularity: 'month',
    });

    expect(result.isError).toBe(true);
    expect(textOf(result)).toBe(
      'There is no data on the change in demand of "canary_islands" from 2024-01-01 to 2024-03-31. Use other dates.',
    );
  });

  test.each(['ceuta', 'melilla', 'madrid', 'catalonia'])(
    'rejects %s, which has no data on the causes, and says which regions have it',
    async (region) => {
      const result = await getDemandChange({
        region,
        period: { start: '2025-01-01', end: '2025-12-31' },
        granularity: 'year',
      });

      expect(result.isError).toBe(true);
      expect(textOf(result)).toContain(
        `There is no data on why demand changed in "${region}". Use one of these regions: spain, mainland, canary_islands, balearic_islands. get_demand has the consumption of "${region}", but not the causes of its changes.`,
      );
    },
  );

  test('rejects a region that does not exist with the ones that do', async () => {
    const result = await getDemandChange({
      region: 'atlantis',
      period: { start: '2025-01-01', end: '2025-12-31' },
      granularity: 'year',
    });

    expect(result.isError).toBe(true);
    expect(textOf(result)).toContain(
      'expected one of "spain"|"mainland"|"canary_islands"|"balearic_islands"',
    );
  });

  test.each([
    [
      'has months of 2011, whose figures are only right for the whole year',
      'month',
      '2011-06-01',
      '2012-06-30',
      'The change in demand with granularity "month" starts on 2012-01-01. Use that date or a later one as "start", or granularity "year", which starts on 2011-01-01.',
    ],
    [
      'starts before 2011',
      'year',
      '2010-01-01',
      '2012-12-31',
      'The change in demand with granularity "year" starts on 2011-01-01. Use that date or a later one as "start".',
    ],
    [
      'cuts a month',
      'month',
      '2026-09-15',
      '2026-10-31',
      'The period cuts a month. With granularity "month" it must cover whole months: use 2026-09-01 to 2026-10-31.',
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
    const result = await getDemandChange({ period: { start, end }, granularity });

    expect(result.isError).toBe(true);
    expect(textOf(result)).toBe(message);
  });
});
