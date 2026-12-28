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

import { regionComparisonSchema } from '../../redata/index.ts';
import { createServer } from '../../server.ts';

/**
 * Figures of a region by the code of their indicator, and by the first day of their month.
 */
type Months = Readonly<Record<string, Readonly<Record<string, number>>>>;

const madridTime = new Intl.DateTimeFormat('en', {
  timeZone: 'Europe/Madrid',
  timeZoneName: 'longOffset',
});

const startOf = (day: string) =>
  `${day}T00:00:00.000${madridTime.format(new Date(day)).split('GMT')[1]}`;

const bodyWith = (months: Months) => {
  const codes = new Set(Object.values(months).flatMap((figures) => Object.keys(figures)));

  const content = [...codes].map((id) => ({
    id,
    attributes: {
      values: Object.entries(months).flatMap(([day, figures]) => {
        const value = figures[id];

        return value === undefined ? [] : [{ value, datetime: startOf(day) }];
      }),
    },
  }));

  return { included: [{ id: 'Total', attributes: { content } }] };
};

const systemIds = new Set(['8742', '8743', '8744', '8745']);

const respondWith = (
  monthsByRegionId: Readonly<Record<string, Months>>,
  rest: Readonly<Record<'communities' | 'systems', Months>> = { communities: {}, systems: {} },
) =>
  spyOn(globalThis, 'fetch').mockImplementation(
    Object.assign(
      async (input: string | URL | Request) => {
        const { searchParams } = new URL(input instanceof Request ? input.url : input);
        const id = searchParams.get('geo_ids') ?? '';
        const months =
          monthsByRegionId[id] ?? (systemIds.has(id) ? rest.systems : rest.communities);

        return Object.keys(months).length > 0
          ? Response.json(bodyWith(months))
          : Response.json(
              { errors: [{ description: 'No hay datos para los filtros seleccionados.' }] },
              { status: 502 },
            );
      },
      { preconnect: () => {} },
    ),
  );

const smallCommunity = { '10338': 100, '10339': 200, '1722': 100 };

const smallSystem = { '10296': 100, '1473': 0, '10297': 100 };

const textOf = ({ content }: CallToolResult) =>
  content.map((block) => (block.type === 'text' ? block.text : '')).join('\n');

describe('get_region_comparison', () => {
  const client = new Client({ name: 'test', version: '1.0.0' });

  const compareRegions = async (start: string, end: string) =>
    client.callTool({ name: 'get_region_comparison', arguments: { period: { start, end } } });

  const findTool = async () => {
    const { tools } = await client.listTools();

    return tools.find(({ name }) => name === 'get_region_comparison');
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

  test('adds up the months of each region, from the highest demand to the lowest', async () => {
    respondWith(
      {
        '4': {
          '2025-01-01': {
            '10333': 700.5,
            '1707': 500.25,
            '1703': 799.25,
            '10343': 1200.75,
            '10338': 2000,
            '1722': 600,
            '10339': 2600,
          },
          '2025-02-01': {
            '10333': 300.25,
            '1703': 699.75,
            '10343': 300.25,
            '10338': 1000,
            '1722': 400,
            '10339': 1400,
          },
        },
        '9': {
          '2025-01-01': {
            '1695': 3000,
            '10333': 1000,
            '10343': 1000,
            '10338': 4000,
            '1722': -1000,
            '10339': 3000,
          },
          '2025-02-01': { '1695': 3000, '10338': 3000, '1722': -1000, '10339': 2000 },
        },
        '8742': {
          '2025-01-01': {
            '10291': 100,
            '10344': 300,
            '10299': 100,
            '10296': 400,
            '10297': 400,
          },
          '2025-02-01': { '10344': 400, '10296': 400, '10297': 400 },
        },
      },
      {
        communities: { '2025-01-01': smallCommunity, '2025-02-01': smallCommunity },
        systems: { '2025-01-01': smallSystem, '2025-02-01': smallSystem },
      },
    );

    const { structuredContent } = await compareRegions('2025-01-01', '2025-02-28');

    expect(structuredContent).toEqual({
      period: { start: '2025-01-01', end: '2025-02-28' },
      unit: 'MWh',
      completeUntil: '2025-02-28',
      regions: expect.any(Array),
      missingRegions: [],
    });
    expect(regionComparisonSchema.parse(structuredContent).regions).toHaveLength(19);
    expect(structuredContent).toHaveProperty('regions.0', {
      region: 'catalonia',
      demand: 5000,
      generation: 7000,
      generationPercentageOfDemand: 140,
      renewable: 1000,
      renewablePercentage: 14.3,
      technologies: { wind: 1000, nuclear: 6000 },
      netImports: -2000,
      missing: [],
      partialPeriods: [],
    });
    expect(structuredContent).toHaveProperty('regions.1', {
      region: 'andalusia',
      demand: 4000,
      generation: 3000,
      generationPercentageOfDemand: 75,
      renewable: 1501,
      renewablePercentage: 50,
      technologies: { wind: 1000.75, solar_photovoltaic: 500.25, combined_cycle: 1499 },
      netImports: 1000,
      missing: [],
      partialPeriods: [],
    });
    expect(structuredContent).toHaveProperty('regions.2', {
      region: 'canary_islands',
      demand: 800,
      generation: 800,
      generationPercentageOfDemand: 100,
      renewable: 100,
      renewablePercentage: 12.5,
      technologies: { wind: 100, internal_combustion: 700 },
      missing: [],
      partialPeriods: [],
    });
  });

  test('says which months of a region have no data, and marks it as partial', async () => {
    respondWith(
      {
        '4': {
          '2025-01-01': { '10338': 2000, '1722': 600, '10339': 2600 },
          '2025-04-01': { '10338': 1000, '1722': 400, '10339': 1400 },
        },
      },
      {
        communities: { '2025-01-01': smallCommunity },
        systems: { '2025-01-01': smallSystem },
      },
    );

    const { structuredContent } = await compareRegions('2025-01-01', '2025-05-31');

    expect(structuredContent).toHaveProperty('regions.0', {
      region: 'andalusia',
      demand: 4000,
      generation: 3000,
      generationPercentageOfDemand: 75,
      renewable: 0,
      renewablePercentage: 0,
      technologies: {},
      netImports: 1000,
      partial: true,
      missing: [
        { start: '2025-02-01', end: '2025-03-31' },
        { start: '2025-05-01', end: '2025-05-31' },
      ],
      partialPeriods: [],
    });
  });

  test('says which months of an autonomous community have no exchanges yet, and gives no percentage of a demand that lacks them', async () => {
    respondWith(
      {
        '9': {
          '2026-05-01': { '10338': 3000, '1722': 500, '10339': 3500 },
          '2026-06-01': { '10338': 3000, '1722': 500, '10339': 3500 },
          '2026-07-01': { '10338': 3700, '10339': 3690 },
          '2026-08-01': { '10338': 3550, '10339': 3540 },
        },
      },
      {
        communities: { '2026-05-01': smallCommunity },
        systems: { '2026-05-01': smallSystem },
      },
    );

    const { structuredContent } = await compareRegions('2026-05-01', '2026-09-30');

    expect(structuredContent).toHaveProperty('regions.0', {
      region: 'catalonia',
      demand: 14230,
      generation: 13250,
      renewable: 0,
      renewablePercentage: 0,
      technologies: {},
      netImports: 1000,
      partial: true,
      missing: [{ start: '2026-09-01', end: '2026-09-30' }],
      partialPeriods: [{ start: '2026-07-01', end: '2026-08-31' }],
    });
  });

  test('marks the current month as partial in the islands, Ceuta and Melilla, and still compares its generation with its demand', async () => {
    respondWith({
      '8743': {
        '2026-11-01': { '10296': 300, '1473': 100, '10297': 400 },
        '2026-12-01': { '10296': 200, '1473': 100, '10297': 300 },
      },
    });

    const { structuredContent } = await compareRegions('2026-11-01', '2026-12-28');

    expect(structuredContent).toHaveProperty('regions.0', {
      region: 'balearic_islands',
      demand: 700,
      generation: 500,
      generationPercentageOfDemand: 71.4,
      renewable: 0,
      renewablePercentage: 0,
      technologies: {},
      netImports: 200,
      partial: true,
      missing: [],
      partialPeriods: [{ start: '2026-12-01', end: '2026-12-28' }],
    });
  });

  test.each([
    ['2027-01-10', [{ start: '2026-12-01', end: '2026-12-31' }]],
    ['2027-01-11', []],
  ])(
    'on %s, tells whether December can still lack its last days in the islands',
    async (today, partialPeriods) => {
      setSystemTime(new Date(`${today}T12:00:00+01:00`));
      respondWith({ '8742': { '2026-12-01': smallSystem } });

      const { structuredContent } = await compareRegions('2026-12-01', '2026-12-31');

      expect(structuredContent).toHaveProperty('regions.0.partialPeriods', partialPeriods);
    },
  );

  test('gives the last day up to which every region has all its data', async () => {
    const withExchanges = { '10338': 100, '1722': 100, '10339': 200 };
    const withoutExchanges = { '10338': 100, '10339': 100 };

    respondWith(
      {
        '13': {
          '2026-04-01': withExchanges,
          '2026-05-01': withExchanges,
          '2026-06-01': withoutExchanges,
        },
        '8744': { '2026-04-01': smallSystem, '2026-05-01': smallSystem },
      },
      {
        communities: {
          '2026-04-01': withExchanges,
          '2026-05-01': withExchanges,
          '2026-06-01': withExchanges,
          '2026-07-01': withoutExchanges,
        },
        systems: {
          '2026-04-01': smallSystem,
          '2026-05-01': smallSystem,
          '2026-06-01': smallSystem,
          '2026-07-01': smallSystem,
        },
      },
    );

    const { structuredContent } = await compareRegions('2026-04-01', '2026-07-31');

    expect(structuredContent).toHaveProperty('completeUntil', '2026-05-31');
  });

  test('gives no such day when some region already lacks data in the first month', async () => {
    respondWith(
      { '20': { '2025-01-01': { '10338': 100, '10339': 100 }, '2025-02-01': smallCommunity } },
      {
        communities: { '2025-01-01': smallCommunity, '2025-02-01': smallCommunity },
        systems: { '2025-01-01': smallSystem, '2025-02-01': smallSystem },
      },
    );

    const { structuredContent } = await compareRegions('2025-01-01', '2025-02-28');

    expect(regionComparisonSchema.parse(structuredContent).completeUntil).toBeUndefined();
  });

  test('says so when an autonomous community has no exchanges in an old month', async () => {
    respondWith({
      '20': {
        '2015-01-01': { '10338': 100, '10339': 100 },
        '2015-02-01': { '10338': 100, '1722': 50, '10339': 150 },
      },
    });

    const { structuredContent } = await compareRegions('2015-01-01', '2015-02-28');

    expect(structuredContent).toHaveProperty('regions.0.partialPeriods', [
      { start: '2015-01-01', end: '2015-01-31' },
    ]);
  });

  test('marks a month of the Balearic Islands without the figure of their link as partial, and does not count it as whole', async () => {
    respondWith(
      {
        '8743': {
          '2025-01-01': { '10296': 300, '1473': 100, '10297': 400 },
          '2025-02-01': { '10296': 300, '10297': 400 },
        },
      },
      {
        communities: { '2025-01-01': smallCommunity, '2025-02-01': smallCommunity },
        systems: { '2025-01-01': smallSystem, '2025-02-01': smallSystem },
      },
    );

    const { structuredContent } = await compareRegions('2025-01-01', '2025-02-28');
    const { completeUntil, regions } = regionComparisonSchema.parse(structuredContent);

    expect(completeUntil).toBe('2025-01-31');
    expect(regions.find(({ region }) => region === 'balearic_islands')).toEqual({
      region: 'balearic_islands',
      demand: 800,
      generation: 600,
      renewable: 0,
      renewablePercentage: 0,
      technologies: {},
      netImports: 100,
      partial: true,
      missing: [],
      partialPeriods: [{ start: '2025-02-01', end: '2025-02-28' }],
    });
  });

  test('expects no link of the Balearic Islands before November 2011, when it started', async () => {
    const withoutLink = { '10296': 400, '10297': 400 };

    respondWith({
      '8743': { '2011-09-01': withoutLink, '2011-10-01': withoutLink, '2011-11-01': withoutLink },
    });

    const { structuredContent } = await compareRegions('2011-09-01', '2011-11-30');

    expect(structuredContent).toHaveProperty('regions.0.partialPeriods', [
      { start: '2011-11-01', end: '2011-11-30' },
    ]);
  });

  test('marks a month without demand as partial, gives no percentage of the demand and leaves a region without any for the end', async () => {
    respondWith({
      '8742': {
        '2025-01-01': { '10296': 900, '10297': 900 },
        '2025-02-01': { '10296': 900 },
      },
      '8743': { '2025-01-01': { '10296': 500 } },
      '8744': { '2025-01-01': smallSystem, '2025-02-01': smallSystem },
    });

    const { structuredContent } = await compareRegions('2025-01-01', '2025-02-28');
    const { regions } = regionComparisonSchema.parse(structuredContent);

    expect(
      regions.map(({ region, demand, generationPercentageOfDemand, partialPeriods }) => ({
        region,
        demand,
        generationPercentageOfDemand,
        partialPeriods,
      })),
    ).toEqual([
      {
        region: 'canary_islands',
        demand: 900,
        generationPercentageOfDemand: undefined,
        partialPeriods: [{ start: '2025-02-01', end: '2025-02-28' }],
      },
      {
        region: 'ceuta',
        demand: 200,
        generationPercentageOfDemand: 100,
        partialPeriods: [],
      },
      {
        region: 'balearic_islands',
        demand: undefined,
        generationPercentageOfDemand: undefined,
        partialPeriods: [{ start: '2025-01-01', end: '2025-01-31' }],
      },
    ]);
  });

  test('explains how late the data is when no region has any', async () => {
    respondWith({});

    const result = await compareRegions('2027-01-01', '2027-02-28');

    expect(result.isError).toBe(true);
    expect(textOf(result)).toBe(
      'There is no data of any region from 2027-01-01 to 2027-02-28. The islands, Ceuta and Melilla are published a couple of days late, and autonomous communities about four months late, or about six for their exchanges. Use earlier dates.',
    );
  });

  test.each([
    [
      'cuts a month',
      { start: '2025-01-15', end: '2025-03-10' },
      'The period cuts a month. It must cover whole months, except the current one, which can end today: use 2025-01-01 to 2025-03-31.',
    ],
    [
      'starts before the data',
      { start: '2010-12-01', end: '2011-03-31' },
      'The comparison of regions starts on 2011-01-01. Use that date or a later one as "start".',
    ],
    [
      'cuts a month and starts before the data',
      { start: '2010-11-15', end: '2011-03-31' },
      'The period cuts a month. It must cover whole months, except the current one, which can end today: use 2011-01-01 to 2011-03-31.',
    ],
    [
      'cuts a month and is all before the data',
      { start: '2010-03-15', end: '2010-06-30' },
      'The comparison of regions starts on 2011-01-01. Use that date or a later one as "start".',
    ],
    [
      'cuts a month and touches more than 12',
      { start: '2024-01-15', end: '2025-01-14' },
      'The period cuts a month. It must cover whole months, except the current one, which can end today: split 2024-01-01 to 2025-01-31 into several calls of 12 months at most.',
    ],
    [
      'has more than 12 months even from the first data',
      { start: '2010-12-01', end: '2012-01-31' },
      'The comparison of regions starts on 2011-01-01. Use that date or a later one as "start", and 12 months at most in each call.',
    ],
    [
      'has more than 12 months',
      { start: '2024-01-01', end: '2025-01-31' },
      'The period has 13 months, and the limit is 12. Use a shorter period, or split it into several calls.',
    ],
  ])('explains what to change when the period %s', async (_, { start, end }, message) => {
    const fetch = respondWith({});
    const result = await compareRegions(start, end);

    expect(result.isError).toBe(true);
    expect(textOf(result)).toBe(message);
    expect(fetch).not.toHaveBeenCalled();
  });

  test('tells the LLM when to use it and how to fill it in', async () => {
    expect(await findTool()).toMatchObject({
      title: 'Comparison of regions',
      description:
        'How the regions of Spain compare over a period: how much electricity each autonomous community, the Canary Islands, the Balearic Islands, Ceuta and Melilla consumed and generated, how much of it was renewable, how much came from each technology, such as wind, solar or nuclear, how much entered the region minus how much left it, and the generation as a percentage of the demand. Use it to rank regions or to compare autonomous communities: which one consumes the most, which one is the most renewable, which one generates the most wind power, or which ones generate less than they consume. One call has all the regions, instead of one call to get_demand or get_generation for each. Each region has one figure for the whole period, of up to 12 months: for a single region, for "spain" or "mainland", or for the evolution over time, use get_demand, get_generation or get_storage. Data starts in 2011, and the amounts are in MWh. The figures of a region say where the electricity is generated or consumed: a region with little generation gets the rest from others. Autonomous communities are published late, about four months for the demand and the generation and about six for the exchanges, while the islands, Ceuta and Melilla reach today or a couple of days ago. So in a recent period each region can cover different months: "partial" marks those that lack something, and "completeUntil" is the last day up to which all of them are whole. To rank them, call it again with that day as "end" when it is before the end of the period. It does not cover days, the evolution over time, storage, CO2 emissions, the mainland as a whole or the consumption per inhabitant.',
      inputSchema: {
        required: ['period'],
        properties: {
          period: {
            description:
              'Range of days, in Madrid time, since 2011-01-01. It must cover whole months, 12 at most, and the current one can end today. For figures of every region that can be compared, end it about six months ago or earlier.',
            required: ['start', 'end'],
          },
        },
      },
      annotations: { readOnlyHint: true, openWorldHint: true },
    });
  });

  test('describes every field of the answer', async () => {
    const tool = await findTool();

    const periods = {
      items: {
        properties: {
          start: { description: 'First day, as YYYY-MM-DD.' },
          end: { description: 'Last day, included, as YYYY-MM-DD.' },
        },
      },
    };

    expect(tool?.outputSchema).toMatchObject({
      required: ['period', 'unit', 'regions', 'missingRegions'],
      properties: {
        period: { description: 'Range of days, in Madrid time.' },
        unit: { description: 'Unit of all the figures, except the percentages.' },
        completeUntil: {
          description:
            'Last day, as YYYY-MM-DD, up to which every region has all its data since the start of the period. When it is before the end of the period, the regions can cover different months: to compare them all, call again with it as "end". Absent when some region already lacks data in the first month: to compare them all, use an earlier period.',
        },
        regions: {
          description:
            'Figures of each region over the whole period, from the highest demand to the lowest. A region with no data is in "missingRegions" instead.',
          items: {
            required: [
              'region',
              'generation',
              'renewable',
              'renewablePercentage',
              'technologies',
              'missing',
              'partialPeriods',
            ],
            properties: {
              region: { description: 'Part of Spain.' },
              demand: {
                description:
                  'Electricity consumed in the region. It does not include what storage took from the grid. Absent when there is no figure, which is not a zero.',
              },
              generation: {
                description:
                  'Electricity generated in the region. It does not include what storage delivered.',
              },
              generationPercentageOfDemand: {
                description:
                  '"generation" as a percentage of "demand". Below 100: the region generates less than it consumes. Above 100: it generates more. Absent when the demand of some month is not whole, such as in an autonomous community without its exchanges yet: do not work it out, ask for a period up to "completeUntil".',
              },
              renewable: {
                description:
                  'Part of "generation" that is renewable: hydro, wind, solar_photovoltaic, solar_thermal, hydro_wind, biofuels, other_renewables and renewable_waste.',
              },
              renewablePercentage: {
                description: 'Share of "generation" that is renewable, from 0 to 100.',
              },
              technologies: {
                description:
                  'Electricity generated by each technology. "hydro" leaves out pumped storage, "hydro_wind" is the plant on El Hierro and "biofuels" are biogas and biomass. A technology that is not listed generated nothing, or its data has not arrived yet.',
              },
              netImports: {
                description:
                  'Electricity that entered the region minus the electricity that left it: with the rest of Spain and abroad for autonomous communities, and through the link with the mainland for "balearic_islands". Positive: more entered than left. Absent when there is no figure, which is not a zero, such as in "canary_islands", "ceuta" and "melilla", which have no links.',
              },
              partial: {
                description:
                  'Present when the region lacks some data of the period: "missing" and "partialPeriods" say which months. Its figures only cover the data there is, so do not rank it against regions that cover other months.',
              },
              missing: {
                description:
                  'Months with no data, which no figure of the region includes. Those in a row are together. Empty when nothing is missing.',
                ...periods,
              },
              partialPeriods: {
                description:
                  'Months that the figures include, but that are not whole: the current one or one that ended in the last 10 days, which can lack some days, those with no demand, and those of an autonomous community without exchanges yet, or of "balearic_islands" without the figure of its link, which started in November 2011: "netImports" lacks them and "demand" does not count them. Those in a row are together. Empty when there are none.',
                ...periods,
              },
            },
          },
        },
        missingRegions: {
          description:
            'Regions with no data in the whole period, left out of "regions". Empty when all of them have some.',
        },
      },
    });
  });

  test('answers with the regions that have data, lists the others apart, and gives no day up to which all have it', async () => {
    respondWith({
      '8742': { '2026-10-01': { '10296': 800, '10297': 800 } },
      '8745': { '2026-10-01': { '10296': 20, '10297': 20 } },
    });

    const { structuredContent } = await compareRegions('2026-10-01', '2026-10-31');
    const { completeUntil, regions, missingRegions } =
      regionComparisonSchema.parse(structuredContent);

    expect(completeUntil).toBeUndefined();
    expect(regions.map(({ region }) => region)).toEqual(['canary_islands', 'melilla']);
    expect(missingRegions.toSorted()).toEqual([
      'andalusia',
      'aragon',
      'asturias',
      'balearic_islands',
      'basque_country',
      'cantabria',
      'castile_and_leon',
      'castilla_la_mancha',
      'catalonia',
      'ceuta',
      'extremadura',
      'galicia',
      'la_rioja',
      'madrid',
      'murcia',
      'navarre',
      'valencian_community',
    ]);
  });
});
