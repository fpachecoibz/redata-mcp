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
 * Figures of a widget by the code of their indicator, and by the time of their point as REData gives
 * it.
 */
type Series = Readonly<Record<string, Readonly<Record<string, number>>>>;

const groupedWidget = 'numero-cortes';

const bodyWith = (widget: string, series: Series) => {
  const indicators = Object.entries(series).map(([id, values]) => ({
    id,
    attributes: {
      values: Object.entries(values).map(([datetime, value]) => ({ value, datetime })),
    },
  }));

  return {
    included:
      widget === groupedWidget ? [{ id: '1614', attributes: { content: indicators } }] : indicators,
  };
};

const takeRange = (series: Series, start: string, end: string): Series =>
  Object.fromEntries(
    Object.entries(series)
      .map(
        ([id, values]) =>
          [
            id,
            Object.fromEntries(
              Object.entries(values).filter(([datetime]) => datetime >= start && datetime <= end),
            ),
          ] as const,
      )
      .filter(([, values]) => Object.keys(values).length > 0),
  );

const respondWith = (widgets: Readonly<Record<string, Series>>) =>
  spyOn(globalThis, 'fetch').mockImplementation(
    Object.assign(
      async (input: string | URL | Request) => {
        const { pathname, searchParams } = new URL(input instanceof Request ? input.url : input);
        const widget = pathname.replace('/es/datos/transporte/', '');

        const found = takeRange(
          widgets[`${widget} by ${searchParams.get('time_trunc')}`] ?? {},
          searchParams.get('start_date') ?? '',
          searchParams.get('end_date') ?? '',
        );

        return Object.keys(found).length > 0
          ? Response.json(bodyWith(widget, found))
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

const publishedUntilNovember = {
  '1614': { '2026-10-01T00:00:00.000+02:00': 4, '2026-11-01T00:00:00.000+01:00': 3 },
};

describe('get_grid_size', () => {
  const client = new Client({ name: 'test', version: '1.0.0' });

  const getGridSize = async (args: Readonly<Record<string, unknown>>) =>
    client.callTool({ name: 'get_grid_size', arguments: args });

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

  const findTool = async () => {
    const { tools } = await client.listTools();

    return tools.find(({ name }) => name === 'get_grid_size');
  };

  test('tells the LLM when to use it and how to fill it in', async () => {
    const tool = await findTool();

    expect(tool).toMatchObject({
      description:
        'How many kilometers of lines the electricity transmission grid has in Spain, or in one part of it, by voltage, and how much it has grown. Use it for questions about the size or the length of the grid, its high-voltage lines, or how many kilometers have been added over the years. There is one figure per year, with no monthly detail: the length at the end of the year, or the latest one published for the current year, which is marked as "partial". "growth" is the difference between the first and the last year of the period. The figures are kilometers of circuit: a line that carries two circuits counts twice. One call can cover every year since 2005. To compare regions, call it once for each. It covers all of Spain, the mainland, the Canary Islands and the Balearic Islands, but not Ceuta, Melilla, autonomous communities, individual lines, substations, planned lines or the local distribution networks that reach homes. For outages and how reliable the grid is, use get_grid_performance.',
      inputSchema: {
        required: ['period'],
        properties: {
          region: {
            default: 'spain',
            enum: ['spain', 'mainland', 'canary_islands', 'balearic_islands'],
            description:
              'Part of Spain. "spain", the default, is the whole country. Ceuta, Melilla and the autonomous communities have no data on their transmission grid.',
          },
          period: {
            description:
              'Range of days, in Madrid time, since 2005-01-01. It must cover whole years, and the current one can end today. It has no maximum length.',
            required: ['start', 'end'],
          },
        },
      },
    });
    expect(Object.keys(tool?.inputSchema.properties ?? {})).toEqual(['region', 'period']);
  });

  test('is read-only and depends on an outside service', async () => {
    const tool = await findTool();

    expect(tool?.annotations).toEqual({ readOnlyHint: true, openWorldHint: true });
  });

  test('describes every field of the answer', async () => {
    const tool = await findTool();

    expect(tool?.outputSchema).toMatchObject({
      properties: {
        region: { description: 'Part of Spain.' },
        period: { description: 'Range of days, in Madrid time.' },
        granularity: {
          description:
            'Size of each point: there is only one figure per year, with no monthly detail.',
        },
        unit: { description: 'Unit of all the lengths: kilometers of circuit.' },
        growth: {
          description:
            'Difference between the first and the last year of the period with data. Absent when there is only one.',
          properties: {
            length: {
              description:
                'Kilometers that the grid grew, negative when it shrank. Absent when either year has no figure of some voltage.',
            },
            percentage: {
              description:
                'The same growth, in % of the length in the first year. Absent when "length" is.',
            },
            voltages: {
              description:
                'Kilometers that the lines of each voltage grew, negative when they shrank. A voltage that is not listed has no figure in one of the two years.',
            },
          },
        },
        points: {
          description: 'Length of the grid over time, in order. A year with no data is left out.',
          items: {
            properties: {
              time: { description: 'Start of the point, in ISO 8601 with the Madrid offset.' },
              length: {
                description:
                  'Length of all the lines at the end of the year, or the latest one published when it is "partial". Absent when some voltage has no figure.',
              },
              voltages: {
                description:
                  'Length of the lines of each voltage: 400 kV, 220 kV, and 132 kV or less. They add up to "length". A voltage that is not listed has no figure, which is not a zero.',
              },
              partial: {
                description:
                  'Present when the year has months that are not published yet, such as the current one: its length is the latest one published, and it can change.',
              },
            },
          },
        },
        missing: {
          description:
            'Years of the period with no figure, such as those still to come. Empty when nothing is missing.',
        },
      },
    });
  });

  test('gives the kilometers of lines by voltage and how much they grew, with the current year as partial, also as text', async () => {
    respondWith({
      'numero-cortes by month': publishedUntilNovember,
      'kilometros-lineas by year': {
        '1610': { '2025-01-01T00:00': 22316.415, '2026-01-01T00:00': 22316.675 },
        '1611': { '2025-01-01T00:00': 20488.039, '2026-01-01T00:00': 20539.377 },
        '1612': { '2025-01-01T00:00': 3350.746, '2026-01-01T00:00': 3349.575 },
      },
    });

    const result = await getGridSize({ period: { start: '2025-01-01', end: '2026-12-31' } });

    expect(result.structuredContent).toEqual({
      region: 'spain',
      period: { start: '2025-01-01', end: '2026-12-31' },
      granularity: 'year',
      unit: 'km',
      growth: {
        length: 50.427,
        percentage: 0.1,
        voltages: { '400_kv': 0.26, '220_kv': 51.338, up_to_132_kv: -1.171 },
      },
      points: [
        {
          time: '2025-01-01T00:00:00+01:00',
          length: 46155.2,
          voltages: { '400_kv': 22316.415, '220_kv': 20488.039, up_to_132_kv: 3350.746 },
        },
        {
          time: '2026-01-01T00:00:00+01:00',
          length: 46205.627,
          voltages: { '400_kv': 22316.675, '220_kv': 20539.377, up_to_132_kv: 3349.575 },
          partial: true,
        },
      ],
      missing: [],
    });
    expect(JSON.parse(textOf(result))).toEqual(result.structuredContent);
  });

  test('says which is the last day with data when the period is still to come, and suggests a period that has it', async () => {
    respondWith({
      'numero-cortes by month': publishedUntilNovember,
      'kilometros-lineas by year': { '1610': { '2026-01-01T00:00': 22316.675 } },
    });

    const error = await getGridSize({ period: { start: '2027-01-01', end: '2027-12-31' } });
    const answer = await getGridSize({ period: { start: '2026-01-01', end: '2026-12-31' } });

    expect(error.isError).toBe(true);
    expect(textOf(error)).toBe(
      'There is no data on the size of the transmission grid of "spain" from 2027-01-01 to 2027-12-31 yet. Each month is published during the next one, and the last day with data is 2026-11-30. Use an earlier period, such as 2026-01-01 to 2026-12-31.',
    );
    expect(answer.structuredContent).toMatchObject({
      points: [{ time: '2026-01-01T00:00:00+01:00', voltages: { '400_kv': 22316.675 } }],
    });
  });

  test('says that there is no data when REData gives none of an old period', async () => {
    respondWith({});

    const result = await getGridSize({
      region: 'balearic_islands',
      period: { start: '2010-01-01', end: '2010-12-31' },
    });

    expect(result.isError).toBe(true);
    expect(textOf(result)).toBe(
      'There is no data on the size of the transmission grid of "balearic_islands" from 2010-01-01 to 2010-12-31. Use other dates.',
    );
  });

  test.each([
    ['ceuta', '.'],
    ['galicia', '. "mainland" includes "galicia".'],
  ])('rejects %s, which has no data on its grid', async (region, ending) => {
    const result = await getGridSize({
      region,
      period: { start: '2025-01-01', end: '2025-12-31' },
    });

    expect(result.isError).toBe(true);
    expect(textOf(result)).toEndWith(
      `There is no data on the transmission grid of "${region}". Use one of these regions: spain, mainland, canary_islands, balearic_islands${ending}`,
    );
  });

  test.each([
    [
      'starts in the middle of a year',
      '2020-06-01',
      '2025-12-31',
      'The period cuts a year. It must cover whole years, except the current one, which can end today: use 2020-01-01 to 2025-12-31.',
    ],
    [
      'ends in the middle of a finished year',
      '2020-01-01',
      '2025-06-30',
      'The period cuts a year. It must cover whole years, except the current one, which can end today: use 2020-01-01 to 2025-12-31.',
    ],
    [
      'only has a month',
      '2026-11-01',
      '2026-11-30',
      'The period cuts a year. It must cover whole years, except the current one, which can end today: use 2026-01-01 to 2026-12-31.',
    ],
    [
      'starts in the middle of a year before the first one, however long it is',
      '2003-06-01',
      '2025-12-31',
      'The period cuts a year. It must cover whole years, except the current one, which can end today: use 2005-01-01 to 2025-12-31.',
    ],
    [
      'starts before the first year',
      '2004-01-01',
      '2025-12-31',
      'The data on the size of the transmission grid of "spain" starts on 2005-01-01. Use that date or a later one as "start".',
    ],
  ])('rejects a period that %s', async (_case, start, end, message) => {
    const result = await getGridSize({ period: { start, end } });

    expect(result.isError).toBe(true);
    expect(textOf(result)).toBe(message);
  });
});
