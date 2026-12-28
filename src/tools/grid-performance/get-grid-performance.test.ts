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

const outagesOf2026ByMonth = {
  '1614': {
    '2026-01-01T00:00:00.000+01:00': 2,
    '2026-02-01T00:00:00.000+01:00': 1,
    '2026-03-01T00:00:00.000+01:00': 3,
    '2026-04-01T00:00:00.000+02:00': 2,
    '2026-05-01T00:00:00.000+02:00': 3,
    '2026-06-01T00:00:00.000+02:00': 1,
    '2026-07-01T00:00:00.000+02:00': 2,
    '2026-08-01T00:00:00.000+02:00': 7,
    '2026-09-01T00:00:00.000+02:00': 1,
    '2026-10-01T00:00:00.000+02:00': 4,
    '2026-11-01T00:00:00.000+01:00': 3,
  },
};

const by2025And2026 = (in2025: number, in2026: number) => ({
  '2025-01-01T00:00:00.000+01:00': in2025,
  '2026-01-01T00:00:00.000+01:00': in2026,
});

const spainByYear = {
  'numero-cortes by month': outagesOf2026ByMonth,
  'numero-cortes by year': { '1614': by2025And2026(12, 29) },
  'energia-no-suministrada-ens by year': { '1613': by2025And2026(122.603, 103.75) },
  'tiempo-interrupcion-medio-tim by year': {
    '1759': { '2025-01-01T00:00': 0.25206, '2026-01-01T00:00': 0.20839 },
  },
  'indice-indisponibilidad by year': {
    '1767': by2025And2026(0.56, 0.67),
    '1768': by2025And2026(0.88, 1.51),
    '1769': by2025And2026(0.13, 0.18),
    '1770': by2025And2026(0.01, 0.01),
    '1771': by2025And2026(0.76, 0.74),
    '1772': by2025And2026(0, 0),
    '1773': by2025And2026(1.58, 2.37),
  },
};

describe('get_grid_performance', () => {
  const client = new Client({ name: 'test', version: '1.0.0' });

  const getGridPerformance = async (args: Readonly<Record<string, unknown>>) =>
    client.callTool({ name: 'get_grid_performance', arguments: args });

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

    return tools.find(({ name }) => name === 'get_grid_performance');
  };

  test('tells the LLM when to use it and how to fill it in', async () => {
    expect(await findTool()).toMatchObject({
      description:
        'How well the electricity transmission grid works in Spain, or in one part of it, by month or year: how many outages cut the supply, how much electricity was not supplied because of them, how long the average interruption was, and what percentage of the grid was unavailable and why. Use it for questions about outages, blackouts, power cuts or interruptions, whether the grid is reliable, or whether it is getting better or worse. It covers the high-voltage transmission grid, not the local distribution networks that reach homes. For a year, or to compare years, use granularity "year". "total" adds up the outages and the electricity not supplied. Do not add up or average the interruption times or the percentages of several points: ask for the year, which has its own figure. "unavailability" is the part of the grid that was out of service, such as for planned work, and it does not mean that anyone lost supply; the rest up to 100% was available. Its "causes" add up to its "total", except for rounding, and "causesOutsideTotal" are not counted in it. Only finished months are published, during the next one, so the current year covers the months so far and is marked as "partial": to compare it with another year, ask for the same months of both with granularity "month", with one call for each. To compare regions, call it once for each. It has data for all of Spain since 2015, the mainland since 2005, and the Canary and Balearic Islands since 2006. For the electricity lost in the transmission grid, use get_transmission_losses. For how many kilometers of lines there are, use get_grid_size. It does not cover Ceuta, Melilla, autonomous communities, days, or the place, the cause or the length of each outage.',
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
              'Range of days, in Madrid time: since 2015-01-01 for "spain", 2005-01-01 for "mainland", and 2006-01-01 for "canary_islands" and "balearic_islands". It must cover whole months or years, and the current one can end today. Limits: 24 months or 5 years.',
            required: ['start', 'end'],
          },
          granularity: {
            enum: ['month', 'year'],
            description:
              'Size of each point. "year" has the figures of the whole year, which cannot be worked out from those of its months, except the outages and the electricity not supplied.',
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

    expect(tool?.outputSchema).toMatchObject({
      properties: {
        region: { description: 'Part of Spain.' },
        period: { description: 'Range of days, in Madrid time.' },
        granularity: { description: 'Size of each point.' },
        energyUnit: { description: 'Unit of "energyNotSupplied".' },
        timeUnit: { description: 'Unit of "averageInterruptionTime": minutes.' },
        unavailabilityUnit: {
          description: 'Unit of the figures of "unavailability": percentage of the grid.',
        },
        total: {
          description:
            'Sum of the points. It has only the outages and the electricity not supplied, because the other figures cannot be added up or averaged.',
          properties: {
            outages: {
              description: 'Outages in all the points together. Absent when there is no figure.',
            },
            energyNotSupplied: {
              description:
                'Electricity not supplied in all the points together. Absent when there is no figure.',
            },
            partial: {
              description:
                'Present when the sums lack part of the period: what "missing" lists, or a point without its figure.',
            },
          },
        },
        points: {
          description:
            'Performance of the grid over time, in order. A point with no data is left out.',
          items: {
            properties: {
              time: { description: 'Start of the point, in ISO 8601 with the Madrid offset.' },
              outages: {
                description:
                  'Number of outages of the transmission grid that cut the supply. Absent when there is no figure, which is not a zero.',
              },
              energyNotSupplied: {
                description:
                  'Electricity that was not supplied because of the outages. Absent when there is no figure, which is not a zero.',
              },
              averageInterruptionTime: {
                description:
                  'Average interruption of the supply: the electricity not supplied divided by the average power of the system. It is not the length of an outage. Absent when there is no figure, which is not a zero.',
              },
              unavailability: {
                description:
                  'Part of the grid that was out of service, and why. It does not mean that anyone lost supply. Absent when there is no figure.',
                properties: {
                  total: {
                    description:
                      'Percentage of the grid that was unavailable. The rest up to 100% was available. Absent when it has no figure.',
                  },
                  causes: {
                    description:
                      'Part of "total" due to each cause, in the same percentage of the grid. "preventive_maintenance" (which includes predictive maintenance) and "other_scheduled_work" were scheduled. "corrective_maintenance" (repairs) and "unforeseen_circumstances" were not. "unclassified" has no cause assigned. A cause that is not listed has no figure.',
                  },
                  causesOutsideTotal: {
                    description:
                      'Percentage of the grid that was unavailable for reasons that "total" does not count: force majeure, or the actions of third parties. A cause that is not listed has no figure.',
                  },
                },
              },
              partial: {
                description:
                  'Present when the year has months that are not published yet, which are in "missing": its figures cover only the others.',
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

  test('gives how the grid worked by year, with the current one up to its last published month, also as text', async () => {
    respondWith(spainByYear);

    const result = await getGridPerformance({
      period: { start: '2025-01-01', end: '2026-12-31' },
      granularity: 'year',
    });

    expect(result.structuredContent).toEqual({
      region: 'spain',
      period: { start: '2025-01-01', end: '2026-12-31' },
      granularity: 'year',
      energyUnit: 'MWh',
      timeUnit: 'min',
      unavailabilityUnit: '%',
      total: { outages: 41, energyNotSupplied: 226.353, partial: true },
      points: [
        {
          time: '2025-01-01T00:00:00+01:00',
          outages: 12,
          energyNotSupplied: 122.603,
          averageInterruptionTime: 0.25206,
          unavailability: {
            total: 1.58,
            causes: {
              preventive_maintenance: 0.56,
              other_scheduled_work: 0.88,
              corrective_maintenance: 0.13,
              unforeseen_circumstances: 0.01,
              unclassified: 0,
            },
            causesOutsideTotal: { force_majeure_or_third_parties: 0.76 },
          },
        },
        {
          time: '2026-01-01T00:00:00+01:00',
          outages: 29,
          energyNotSupplied: 103.75,
          averageInterruptionTime: 0.20839,
          unavailability: {
            total: 2.37,
            causes: {
              preventive_maintenance: 0.67,
              other_scheduled_work: 1.51,
              corrective_maintenance: 0.18,
              unforeseen_circumstances: 0.01,
              unclassified: 0,
            },
            causesOutsideTotal: { force_majeure_or_third_parties: 0.74 },
          },
          partial: true,
        },
      ],
      missing: [{ start: '2026-12-01', end: '2026-12-31' }],
    });
    expect(JSON.parse(textOf(result))).toEqual(result.structuredContent);
  });

  test('gives how the grid worked by month, with the current one in missing', async () => {
    const october = '2026-10-01T00:00:00.000+02:00';
    const november = '2026-11-01T00:00:00.000+01:00';

    respondWith({
      'numero-cortes by month': outagesOf2026ByMonth,
      'energia-no-suministrada-ens by month': { '1613': { [october]: 11.25, [november]: 4.1 } },
      'tiempo-interrupcion-medio-tim by month': { '1758': { [october]: 0.3, [november]: 0.1 } },
      'indice-indisponibilidad by month': {
        '1760': { [october]: 1.1, [november]: 0.9 },
        '1761': { [october]: 2.2, [november]: 1.8 },
        '1762': { [october]: 0.3, [november]: 0.2 },
        '1763': { [october]: 0.04, [november]: 0.03 },
        '1764': { [october]: 0.5, [november]: 0.4 },
        '1765': { [october]: 0, [november]: 0 },
        '1766': { [october]: 3.64, [november]: 2.93 },
      },
    });

    const { structuredContent } = await getGridPerformance({
      region: 'spain',
      period: { start: '2026-10-01', end: '2026-12-27' },
      granularity: 'month',
    });

    expect(structuredContent).toEqual({
      region: 'spain',
      period: { start: '2026-10-01', end: '2026-12-27' },
      granularity: 'month',
      energyUnit: 'MWh',
      timeUnit: 'min',
      unavailabilityUnit: '%',
      total: { outages: 7, energyNotSupplied: 15.35, partial: true },
      points: [
        {
          time: '2026-10-01T00:00:00+02:00',
          outages: 4,
          energyNotSupplied: 11.25,
          averageInterruptionTime: 0.3,
          unavailability: {
            total: 3.64,
            causes: {
              preventive_maintenance: 1.1,
              other_scheduled_work: 2.2,
              corrective_maintenance: 0.3,
              unforeseen_circumstances: 0.04,
              unclassified: 0,
            },
            causesOutsideTotal: { force_majeure_or_third_parties: 0.5 },
          },
        },
        {
          time: '2026-11-01T00:00:00+01:00',
          outages: 3,
          energyNotSupplied: 4.1,
          averageInterruptionTime: 0.1,
          unavailability: {
            total: 2.93,
            causes: {
              preventive_maintenance: 0.9,
              other_scheduled_work: 1.8,
              corrective_maintenance: 0.2,
              unforeseen_circumstances: 0.03,
              unclassified: 0,
            },
            causesOutsideTotal: { force_majeure_or_third_parties: 0.4 },
          },
        },
      ],
      missing: [{ start: '2026-12-01', end: '2026-12-27' }],
    });
  });

  test.each([
    [
      'only has the current month',
      'month',
      { start: '2026-12-01', end: '2026-12-27' },
      { start: '2026-11-01', end: '2026-11-30' },
      3,
    ],
    [
      'has only months to come',
      'month',
      { start: '2027-01-01', end: '2027-03-31' },
      { start: '2026-11-01', end: '2026-11-30' },
      3,
    ],
    [
      'has only years to come',
      'year',
      { start: '2027-01-01', end: '2028-12-31' },
      { start: '2026-01-01', end: '2026-12-31' },
      29,
    ],
  ])(
    'says which is the last day with data when the period %s, and suggests a period that has it',
    async (_case, granularity, period, suggestion, outages) => {
      respondWith(spainByYear);

      const error = await getGridPerformance({ period, granularity });
      const answer = await getGridPerformance({ period: suggestion, granularity });

      expect(error.isError).toBe(true);
      expect(textOf(error)).toBe(
        `There is no data on the performance of the transmission grid of "spain" from ${period.start} to ${period.end} yet. Each month is published during the next one, and the last day with data is 2026-11-30. Use an earlier period, such as ${suggestion.start} to ${suggestion.end}.`,
      );
      expect(answer.structuredContent).toMatchObject({ period: suggestion, points: [{ outages }] });
    },
  );

  test('says that there is no data when REData gives none of an old period', async () => {
    respondWith({});

    const result = await getGridPerformance({
      region: 'mainland',
      period: { start: '2010-01-01', end: '2010-12-31' },
      granularity: 'year',
    });

    expect(result.isError).toBe(true);
    expect(textOf(result)).toBe(
      'There is no data on the performance of the transmission grid of "mainland" from 2010-01-01 to 2010-12-31. Use other dates.',
    );
  });

  test.each(['ceuta', 'melilla'])(
    'rejects %s, which has no data on its grid, and says which regions have it',
    async (region) => {
      const result = await getGridPerformance({
        region,
        period: { start: '2025-01-01', end: '2025-12-31' },
        granularity: 'year',
      });

      expect(result.isError).toBe(true);
      expect(textOf(result)).toEndWith(
        `There is no data on the transmission grid of "${region}". Use one of these regions: spain, mainland, canary_islands, balearic_islands.`,
      );
    },
  );

  test.each(['madrid', 'catalonia'])(
    'rejects %s, and proposes the mainland, which includes it',
    async (region) => {
      const result = await getGridPerformance({
        region,
        period: { start: '2025-01-01', end: '2025-12-31' },
        granularity: 'year',
      });

      expect(result.isError).toBe(true);
      expect(textOf(result)).toEndWith(
        `There is no data on the transmission grid of "${region}". Use one of these regions: spain, mainland, canary_islands, balearic_islands. "mainland" includes "${region}".`,
      );
    },
  );

  test('rejects a region that does not exist with the ones that do', async () => {
    const result = await getGridPerformance({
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
      'starts before the first year of Spain',
      'spain',
      'year',
      '2014-01-01',
      '2016-12-31',
      'The data on the performance of the transmission grid of "spain" with granularity "year" starts on 2015-01-01. Use that date or a later one as "start".',
    ],
    [
      'starts before the first month of the mainland',
      'mainland',
      'month',
      '2004-12-01',
      '2005-06-30',
      'The data on the performance of the transmission grid of "mainland" with granularity "month" starts on 2005-01-01. Use that date or a later one as "start".',
    ],
    [
      'starts before the first year of the Canary Islands',
      'canary_islands',
      'year',
      '2005-01-01',
      '2008-12-31',
      'The data on the performance of the transmission grid of "canary_islands" with granularity "year" starts on 2006-01-01. Use that date or a later one as "start".',
    ],
    [
      'starts before the first month of the Balearic Islands',
      'balearic_islands',
      'month',
      '2005-12-01',
      '2006-06-30',
      'The data on the performance of the transmission grid of "balearic_islands" with granularity "month" starts on 2006-01-01. Use that date or a later one as "start".',
    ],
    [
      'cuts a month',
      'spain',
      'month',
      '2026-09-15',
      '2026-10-31',
      'The period cuts a month. With granularity "month" it must cover whole months: use 2026-09-01 to 2026-10-31.',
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
    const result = await getGridPerformance({ region, period: { start, end }, granularity });

    expect(result.isError).toBe(true);
    expect(textOf(result)).toBe(message);
  });
});
