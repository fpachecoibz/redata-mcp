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
 * Figures of a point, by the code of their indicator.
 */
type Figures = Readonly<Record<string, number>>;

/**
 * Figures of a widget, by the time of their point as REData gives it.
 */
type Series = Readonly<Record<string, Figures>>;

const bodyWith = (series: Series) => ({
  included: [...new Set(Object.values(series).flatMap((figures) => Object.keys(figures)))].map(
    (id) => ({
      id,
      attributes: {
        values: Object.entries(series).flatMap(([datetime, { [id]: value }]) =>
          value === undefined ? [] : [{ value, datetime }],
        ),
      },
    }),
  ),
});

const respondWith = (widgets: Readonly<Record<string, Series>>) =>
  spyOn(globalThis, 'fetch').mockImplementation(
    Object.assign(
      async (input: string | URL | Request) => {
        const { pathname, searchParams } = new URL(input instanceof Request ? input.url : input);
        const start = searchParams.get('start_date') ?? '';
        const end = searchParams.get('end_date') ?? '';

        const found = Object.entries(
          widgets[pathname.replace('/es/datos/demanda/', '')] ?? {},
        ).filter(([datetime]) => datetime >= start && datetime <= end);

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

const november = '2026-11-01T00:00:00.000+01:00';

const last12MonthsUntilNovember = {
  'ire-general-movil': {
    [november]: { '1596': 99.51, '1599': 97.535, '1596-lpd': 4.149, '1599-lpd': 3.483 },
  },
  'ire-industria-movil': {
    [november]: {
      '1597': 94.44349999999999,
      '1600': 93.81625000000001,
      '1597-lpd': 4.18640482522709,
      '1600-lpd': 3.893581049903842,
    },
  },
  'ire-servicios-movil': {
    [november]: { '1598': 112.105, '1601': 108.594, '1598-lpd': 5.169, '1601-lpd': 3.93 },
  },
  'ire-otras-movil': {
    [november]: { '1602': 102.24, '1603': 97.824, '1602-lpd': 1.393, '1603-lpd': -0.279 },
  },
};

const last12Months = {
  period: { start: '2025-12-01', end: '2026-11-30' },
  all: { index: 99.51, change: 4.149, underlying: { index: 97.535, change: 3.483 } },
  industry: { index: 94.443, change: 4.186, underlying: { index: 93.816, change: 3.894 } },
  services: { index: 112.105, change: 5.169, underlying: { index: 108.594, change: 3.93 } },
  other: { index: 102.24, change: 1.393, underlying: { index: 97.824, change: -0.279 } },
};

describe('get_business_demand', () => {
  const client = new Client({ name: 'test', version: '1.0.0' });

  const getBusinessDemand = async (args: Readonly<Record<string, unknown>>) =>
    client.callTool({ name: 'get_business_demand', arguments: args });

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

    return tools.find(({ name }) => name === 'get_business_demand');
  };

  test('tells the LLM when to use it and how to fill it in', async () => {
    const tool = await findTool();

    expect(tool).toMatchObject({
      description:
        'Whether businesses consume more or less electricity in mainland Spain, and how industry compares with services, by month or year, with the Red Eléctrica Index (IRE). Use it for questions such as whether industry is consuming more this year, whether industry or services grow faster, or how much the consumption of companies fell in a year without the effect of the calendar and the temperature, which is "underlying". It covers the consumers with more than 450 kW of contracted power, not homes or small businesses. It gives an index and its change, not amounts of electricity: "index" has no unit, and "change" is in %, on the same months a year earlier. To compare sectors use "change", because a higher index does not mean that a sector consumes more than another. Every answer has "all" of these businesses together, "industry", "services" and "other" activities, so one call is enough to compare them. It also has "last12Months", the best single figure for whether their consumption is growing. For a year, or for this year so far, use granularity "year", with the current year in the period. It has data by month since January 2011 and by year since 2012, and each month is published around the 23rd of the next one. For the demand of all consumers and why it changes, use get_demand_change; for amounts of electricity, get_demand. It does not cover branches of industry, the islands, Ceuta, Melilla or autonomous communities.',
      inputSchema: {
        required: ['period', 'granularity'],
        properties: {
          period: {
            description:
              'Range of days, in Madrid time, since 2011-01-01 by month and since 2012-01-01 by year. It must cover whole months or years, and the current one can end today. Limits: 24 months or 5 years.',
            required: ['start', 'end'],
          },
          granularity: {
            enum: ['month', 'year'],
            description:
              'Size of each point: "month", each month on the same month a year earlier, or "year", each year on the one before. The year in progress is compared up to its last month with data.',
          },
        },
      },
    });
    expect(Object.keys(tool?.inputSchema.properties ?? {})).toEqual(['period', 'granularity']);
  });

  test('is read-only and depends on an outside service', async () => {
    const tool = await findTool();

    expect(tool?.annotations).toEqual({ readOnlyHint: true, openWorldHint: true });
  });

  test('describes every field of the answer', async () => {
    const tool = await findTool();

    const indexFields = {
      index: {
        description:
          'Electricity use as an index, relative to "indexBase". It has no unit: it is not an amount of electricity. For several months, it is their average. Absent when it has no figure.',
      },
      change: {
        description:
          'Change in electricity use on the same months a year earlier, in %. Negative when it fell. Absent when it has no figure.',
      },
    };

    const sectorFields = {
      ...indexFields,
      underlying: {
        description:
          'The index and its change without the effect of the calendar and the temperature, as Red Eléctrica publishes them.',
        properties: indexFields,
      },
    };

    const sectors = {
      all: {
        description: 'All the businesses with more than 450 kW of contracted power together.',
        properties: sectorFields,
      },
      industry: { description: 'Those in industry.', properties: sectorFields },
      services: { description: 'Those in services.', properties: sectorFields },
      other: {
        description: 'Those in other activities, neither industry nor services.',
        properties: sectorFields,
      },
    };

    expect(tool?.outputSchema).toMatchObject({
      properties: {
        region: {
          description: 'Part of Spain where the businesses are, which is always the mainland.',
        },
        period: { description: 'Range of days, in Madrid time.' },
        granularity: { description: 'Size of each point.' },
        indexBase: {
          description: 'What every "index" is relative to: the electricity use of 2021 is 100.',
        },
        changeUnit: { description: 'Unit of every "change".' },
        last12Months: {
          description:
            'Figures of the 12 months up to the last one with data of the period, with "change" on the 12 months before them. It is the best single figure for whether the consumption of businesses is growing. Absent when they have no figures, which start in January 2012.',
          properties: {
            period: { description: 'The 12 months that the figures cover.' },
            ...sectors,
          },
        },
        points: {
          description: 'Figures over time, in order. A point with no data is left out.',
          items: {
            properties: {
              time: { description: 'Start of the point, in ISO 8601 with the Madrid offset.' },
              ...sectors,
              partial: {
                description:
                  'Present when the year does not have all its months yet: the figures cover those up to "lastDay", and "change" compares them with the same ones a year earlier.',
              },
              lastDay: {
                description: 'Last day that the figures cover. Only with "partial".',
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

  test('gives the index and the change of each sector this year, up to its last month with data, also as text', async () => {
    respondWith({
      ...last12MonthsUntilNovember,
      'ire-general-anual': {
        [november]: { '1596': 100.488, '1599': 98.195, '1596-lpd': 4.064, '1599-lpd': 3.406 },
      },
      'ire-industria-anual': {
        '2026-10-01T00:00:00.000+02:00': {
          '1597': 95.60730000000001,
          '1600': 94.6,
          '1597-lpd': 4.3,
          '1600-lpd': 4.1,
        },
        [november]: {
          '1597': 95.53918181818182,
          '1600': 94.75245454545455,
          '1597-lpd': 4.101429779916533,
          '1600-lpd': 3.832616892723187,
        },
      },
      'ire-servicios-anual': {
        [november]: { '1598': 112.662, '1601': 108.659, '1598-lpd': 5, '1601-lpd': 3.759 },
      },
      'ire-otras-anual': {
        [november]: { '1602': 103.457, '1603': 97.935, '1602-lpd': 1.525, '1603-lpd': -0.256 },
      },
    });

    const result = await getBusinessDemand({
      period: { start: '2026-01-01', end: '2026-12-28' },
      granularity: 'year',
    });

    expect(result.structuredContent).toEqual({
      region: 'mainland',
      period: { start: '2026-01-01', end: '2026-12-28' },
      granularity: 'year',
      indexBase: '2021 = 100',
      changeUnit: '%',
      last12Months,
      points: [
        {
          time: '2026-01-01T00:00:00+01:00',
          all: { index: 100.488, change: 4.064, underlying: { index: 98.195, change: 3.406 } },
          industry: { index: 95.539, change: 4.101, underlying: { index: 94.752, change: 3.833 } },
          services: { index: 112.662, change: 5, underlying: { index: 108.659, change: 3.759 } },
          other: { index: 103.457, change: 1.525, underlying: { index: 97.935, change: -0.256 } },
          partial: true,
          lastDay: '2026-11-30',
        },
      ],
      missing: [{ start: '2026-12-01', end: '2026-12-28' }],
    });
    expect(JSON.parse(textOf(result))).toEqual(result.structuredContent);
  });

  test('gives the index and the change of each sector by month', async () => {
    respondWith({
      ...last12MonthsUntilNovember,
      'ire-general': {
        [november]: { '1596': 97.1, '1599': 98.2, '1596-lpd': 1.3, '1599-lpd': 1.4 },
      },
      'ire-industria': {
        [november]: {
          '1597': 94.858,
          '1600': 96.326,
          '1597-lpd': 1.7167612082739088,
          '1600-lpd': 1.376581279336539,
        },
      },
      'ire-servicios': {
        [november]: { '1598': 104.5, '1601': 107.6, '1598-lpd': 2.7, '1601-lpd': 2.8 },
      },
      'ire-otras': {
        [november]: { '1602': 97.507, '1603': 98.9, '1602-lpd': -3.1, '1603-lpd': -3.2 },
      },
    });

    const { structuredContent } = await getBusinessDemand({
      period: { start: '2026-11-01', end: '2026-11-30' },
      granularity: 'month',
    });

    expect(structuredContent).toEqual({
      region: 'mainland',
      period: { start: '2026-11-01', end: '2026-11-30' },
      granularity: 'month',
      indexBase: '2021 = 100',
      changeUnit: '%',
      last12Months,
      points: [
        {
          time: '2026-11-01T00:00:00+01:00',
          all: { index: 97.1, change: 1.3, underlying: { index: 98.2, change: 1.4 } },
          industry: { index: 94.858, change: 1.717, underlying: { index: 96.326, change: 1.377 } },
          services: { index: 104.5, change: 2.7, underlying: { index: 107.6, change: 2.8 } },
          other: { index: 97.507, change: -3.1, underlying: { index: 98.9, change: -3.2 } },
        },
      ],
      missing: [],
    });
  });

  test.each([
    [
      'the month in progress alone',
      'month',
      { start: '2026-12-01', end: '2026-12-31' },
      { start: '2026-11-01', end: '2026-11-30' },
      97.1,
    ],
    [
      'a month still to come',
      'month',
      { start: '2027-02-01', end: '2027-02-28' },
      { start: '2026-11-01', end: '2026-11-30' },
      97.1,
    ],
    [
      'a year still to come',
      'year',
      { start: '2028-01-01', end: '2028-12-31' },
      { start: '2026-01-01', end: '2026-12-31' },
      99.4,
    ],
  ])(
    'says when %s is published and the last day with data, and suggests a period that has it',
    async (_case, granularity, period, suggestion, index) => {
      respondWith({
        ...last12MonthsUntilNovember,
        'ire-general': { [november]: { '1596': 97.1 } },
        'ire-general-anual': { [november]: { '1596': 99.4 } },
      });

      const error = await getBusinessDemand({ period, granularity });
      const answer = await getBusinessDemand({ period: suggestion, granularity });

      expect(error.isError).toBe(true);
      expect(textOf(error)).toBe(
        `There is no data on the electricity demand of businesses from ${period.start} to ${period.end} yet. Each month is published around the 23rd of the next one, and the last day with data is 2026-11-30. Use an earlier period, such as ${suggestion.start} to ${suggestion.end}.`,
      );
      expect(answer.structuredContent).toMatchObject({
        period: suggestion,
        points: [{ all: { index } }],
      });
    },
  );

  test('says that there is no data when REData gives none of an old period', async () => {
    respondWith({});

    const result = await getBusinessDemand({
      period: { start: '2015-03-01', end: '2015-03-31' },
      granularity: 'month',
    });

    expect(result.isError).toBe(true);
    expect(textOf(result)).toBe(
      'There is no data on the electricity demand of businesses from 2015-03-01 to 2015-03-31. Use other dates.',
    );
  });

  test.each([
    [
      'starts before the first month',
      'month',
      '2010-12-01',
      '2011-06-30',
      'The data on the electricity demand of businesses with granularity "month" starts on 2011-01-01. Use that date or a later one as "start".',
    ],
    [
      'starts before the first year',
      'year',
      '2011-01-01',
      '2013-12-31',
      'The data on the electricity demand of businesses with granularity "year" starts on 2012-01-01. Use that date or a later one as "start".',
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
      '2024-06-01',
      '2025-12-31',
      'The period cuts a year. With granularity "year" it must cover whole years: use 2024-01-01 to 2025-12-31.',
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
    const result = await getBusinessDemand({ period: { start, end }, granularity });

    expect(result.isError).toBe(true);
    expect(textOf(result)).toBe(message);
  });
});
