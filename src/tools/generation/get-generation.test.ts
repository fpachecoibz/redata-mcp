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

import { generationSchema } from '../../redata/index.ts';
import { createServer } from '../../server.ts';

const bodyWith = (
  indicators: Readonly<Record<string, Readonly<Record<string, number>>>>,
  lastUpdate?: string,
) => ({
  included: Object.entries(indicators).map(([id, values]) => ({
    id,
    attributes: {
      'last-update': lastUpdate,
      values: Object.entries(values).map(([datetime, value]) => ({ value, datetime })),
    },
  })),
});

const dayInMilliseconds = 86_400_000;

const eachWinterDay = (firstDay: string, lastDay: string, value: number) => {
  const first = Date.parse(firstDay);
  const length = (Date.parse(lastDay) - first) / dayInMilliseconds + 1;

  return Object.fromEntries(
    Array.from({ length }, (_, index) => {
      const day = new Date(first + index * dayInMilliseconds).toISOString().slice(0, 10);

      return [`${day}T00:00:00.000+01:00`, value];
    }),
  );
};

const eachHour = (day: string, offset: string, value: number, first = 0, last = 23) =>
  Object.fromEntries(
    Array.from({ length: last - first + 1 }, (_, index) => [
      `${day}T${String(first + index).padStart(2, '0')}:00:00.000${offset}`,
      value,
    ]),
  );

const respondWith = (...bodies: readonly unknown[]) => {
  const fetch = spyOn(globalThis, 'fetch');

  for (const body of bodies) {
    fetch.mockResolvedValueOnce(Response.json(body));
  }

  return fetch;
};

const respondToEveryRequestWith = (body: unknown) =>
  spyOn(globalThis, 'fetch').mockImplementation(
    Object.assign(async () => Response.json(body), { preconnect: () => {} }),
  );

const errorWith = (status: number, description: string) =>
  Response.json({ errors: [{ status: String(status), description }] }, { status });

const noData = 'No hay datos para los filtros seleccionados.';

const respondByStart = (bodies: Readonly<Record<string, unknown>>) =>
  spyOn(globalThis, 'fetch').mockImplementation(
    Object.assign(
      async (input: string | URL | Request) => {
        const { searchParams } = new URL(input instanceof Request ? input.url : input);
        const body = bodies[searchParams.get('start_date')?.slice(0, 10) ?? ''];

        return body === undefined ? errorWith(502, noData) : Response.json(body);
      },
      { preconnect: () => {} },
    ),
  );

const textOf = ({ content }: CallToolResult) =>
  content.map((block) => (block.type === 'text' ? block.text : '')).join('\n');

describe('get_generation', () => {
  const client = new Client({ name: 'test', version: '1.0.0' });

  const getGeneration = async (args: Readonly<Record<string, unknown>>) =>
    client.callTool({ name: 'get_generation', arguments: args });

  const findTool = async () => {
    const { tools } = await client.listTools();

    return tools.find(({ name }) => name === 'get_generation');
  };

  beforeEach(async () => {
    setSystemTime(new Date('2026-12-23T12:00:00+01:00'));

    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();

    await createServer().connect(serverTransport);
    await client.connect(clientTransport);
  });

  afterEach(async () => {
    await client.close();
    mock.restore();
    setSystemTime();
  });

  test('returns the generation of Spain by month, with its technologies and its renewable and emission-free parts', async () => {
    respondWith(
      bodyWith({
        '10288': {
          '2026-10-01T00:00:00.000+02:00': 1657216.412,
          '2026-11-01T00:00:00.000+01:00': 2238289.282,
        },
        '10291': {
          '2026-10-01T00:00:00.000+02:00': 4010482.282,
          '2026-11-01T00:00:00.000+01:00': 6772233.936,
        },
        '1446': {
          '2026-10-01T00:00:00.000+02:00': 5000000.5,
          '2026-11-01T00:00:00.000+01:00': 4257151.413,
        },
        '10296': {
          '2026-10-01T00:00:00.000+02:00': 10667699.194,
          '2026-11-01T00:00:00.000+01:00': 13267674.631,
        },
      }),
    );

    const result = await getGeneration({
      period: { start: '2026-10-01', end: '2026-11-30' },
      granularity: 'month',
    });

    expect(result.structuredContent).toEqual({
      region: 'spain',
      period: { start: '2026-10-01', end: '2026-11-30' },
      granularity: 'month',
      unit: 'MWh',
      total: 23935373.825,
      renewable: 14678221.912,
      renewablePercentage: 61.3,
      emissionFree: 23935373.825,
      emissionFreePercentage: 100,
      technologies: { hydro: 3895505.694, wind: 10782716.218, nuclear: 9257151.913 },
      points: [
        {
          time: '2026-10-01T00:00:00+02:00',
          total: 10667699.194,
          renewable: 5667698.694,
          renewablePercentage: 53.1,
          emissionFree: 10667699.194,
          emissionFreePercentage: 100,
          technologies: { hydro: 1657216.412, wind: 4010482.282, nuclear: 5000000.5 },
        },
        {
          time: '2026-11-01T00:00:00+01:00',
          total: 13267674.631,
          renewable: 9010523.218,
          renewablePercentage: 67.9,
          emissionFree: 13267674.631,
          emissionFreePercentage: 100,
          technologies: { hydro: 2238289.282, wind: 6772233.936, nuclear: 4257151.413 },
        },
      ],
      missing: [],
    });
  });

  test('gives the same answer as text', async () => {
    respondWith(
      bodyWith({
        '10291': { '2026-11-01T00:00:00.000+01:00': 6772233.936 },
        '10296': { '2026-11-01T00:00:00.000+01:00': 13267674.631 },
      }),
    );

    const result = await getGeneration({
      period: { start: '2026-11-01', end: '2026-11-30' },
      granularity: 'month',
    });

    expect(JSON.parse(textOf(result))).toEqual({
      region: 'spain',
      period: { start: '2026-11-01', end: '2026-11-30' },
      granularity: 'month',
      unit: 'MWh',
      total: 13267674.631,
      renewable: 6772233.936,
      renewablePercentage: 51,
      emissionFree: 6772233.936,
      emissionFreePercentage: 51,
      technologies: { wind: 6772233.936 },
      points: [
        {
          time: '2026-11-01T00:00:00+01:00',
          total: 13267674.631,
          renewable: 6772233.936,
          renewablePercentage: 51,
          emissionFree: 6772233.936,
          emissionFreePercentage: 51,
          technologies: { wind: 6772233.936 },
        },
      ],
      missing: [],
    });
  });

  describe('by hour', () => {
    test('returns the total and the emission-free part of each hour, without technologies or the renewable part', async () => {
      respondWith(
        bodyWith({
          '1': {
            '2024-03-12T00:00:00.000+01:00': 15000.123,
            '2024-03-12T01:00:00.000+01:00': 14000.25,
          },
          '2': {
            '2024-03-12T00:00:00.000+01:00': 5889.165,
            '2024-03-12T01:00:00.000+01:00': 5666.053,
          },
        }),
      );

      const result = await getGeneration({
        period: { start: '2024-03-12', end: '2024-03-12' },
        granularity: 'hour',
      });

      expect(result.structuredContent).toEqual({
        region: 'spain',
        period: { start: '2024-03-12', end: '2024-03-12' },
        granularity: 'hour',
        unit: 'MWh',
        total: 40555.591,
        emissionFree: 29000.373,
        emissionFreePercentage: 71.5,
        points: [
          {
            time: '2024-03-12T00:00:00+01:00',
            total: 20889.288,
            emissionFree: 15000.123,
            emissionFreePercentage: 71.8,
          },
          {
            time: '2024-03-12T01:00:00+01:00',
            total: 19666.303,
            emissionFree: 14000.25,
            emissionFreePercentage: 71.2,
          },
        ],
        missing: [],
        missingHours: [
          { firstHour: '2024-03-12T02:00:00+01:00', lastHour: '2024-03-12T23:00:00+01:00' },
        ],
      });
    });

    test('gives the 24 hours of today, also those still to come, all of them partial', async () => {
      respondWith(
        bodyWith(
          {
            '1': {
              ...eachHour('2026-12-22', '+01:00', 20000),
              ...eachHour('2026-12-23', '+01:00', 21000),
            },
            '2': {
              ...eachHour('2026-12-22', '+01:00', 5000),
              ...eachHour('2026-12-23', '+01:00', 6000),
            },
          },
          '2026-12-23T11:38:05.000+01:00',
        ),
      );

      const result = await getGeneration({
        period: { start: '2026-12-22', end: '2026-12-23' },
        granularity: 'hour',
      });

      const { total, points, missing, missingHours } = generationSchema.parse(
        result.structuredContent,
      );

      expect(points.filter(({ partial }) => partial).map(({ time }) => time)).toEqual(
        Object.keys(eachHour('2026-12-23', '+01:00', 21000)).map((time) =>
          time.replace('.000', ''),
        ),
      );
      expect(points).toHaveLength(48);
      expect(total).toBe(1248000);
      expect({ missing, missingHours }).toEqual({ missing: [], missingHours: [] });
    });

    test('lists a whole day with no data as missing, apart from the hours of the days around it', async () => {
      const values = {
        ...eachHour('2026-12-20', '+01:00', 20000, 0, 21),
        ...eachHour('2026-12-22', '+01:00', 20000, 1, 23),
      };

      respondWith(bodyWith({ '1': values, '2': values }));

      const result = await getGeneration({
        period: { start: '2026-12-20', end: '2026-12-24' },
        granularity: 'hour',
      });

      expect(result.structuredContent).toMatchObject({
        missing: [
          { start: '2026-12-21', end: '2026-12-21' },
          { start: '2026-12-23', end: '2026-12-24' },
        ],
        missingHours: [
          { firstHour: '2026-12-20T22:00:00+01:00', lastHour: '2026-12-20T23:00:00+01:00' },
          { firstHour: '2026-12-22T00:00:00+01:00', lastHour: '2026-12-22T00:00:00+01:00' },
        ],
      });
    });

    test('marks an hour with only one of its two parts as partial, and gives what there is', async () => {
      respondWith(
        bodyWith({
          '1': {
            '2026-12-09T00:00:00.000+01:00': 20000.5,
            '2026-12-09T01:00:00.000+01:00': 21000.5,
          },
          '2': {
            '2026-12-09T00:00:00.000+01:00': 5000.25,
            '2026-12-09T02:00:00.000+01:00': 6000.25,
          },
        }),
      );

      const result = await getGeneration({
        period: { start: '2026-12-09', end: '2026-12-09' },
        granularity: 'hour',
      });

      expect(result.structuredContent).toHaveProperty('points', [
        {
          time: '2026-12-09T00:00:00+01:00',
          total: 25000.75,
          emissionFree: 20000.5,
          emissionFreePercentage: 80,
        },
        {
          time: '2026-12-09T01:00:00+01:00',
          total: 21000.5,
          emissionFree: 21000.5,
          emissionFreePercentage: 100,
          partial: true,
        },
        {
          time: '2026-12-09T02:00:00+01:00',
          total: 6000.25,
          emissionFree: 0,
          emissionFreePercentage: 0,
          partial: true,
        },
      ]);
    });

    test('gives a figure far from those around it as it is published', async () => {
      respondWith(
        bodyWith({
          '1': {
            '2026-07-15T01:00:00.000+02:00': 13500.5,
            '2026-07-15T02:00:00.000+02:00': 39640,
            '2026-07-15T03:00:00.000+02:00': 13400.25,
          },
          '2': eachHour('2026-07-15', '+02:00', 9000, 1, 3),
        }),
      );

      const result = await getGeneration({
        period: { start: '2026-07-15', end: '2026-07-15' },
        granularity: 'hour',
      });

      expect(result.structuredContent).toMatchObject({
        total: 93540.75,
        emissionFree: 66540.75,
        points: [
          { emissionFree: 13500.5 },
          { time: '2026-07-15T02:00:00+02:00', total: 48640, emissionFree: 39640 },
          { emissionFree: 13400.25 },
        ],
      });
      expect(result.structuredContent).not.toHaveProperty('points[1].partial');
    });

    test('accepts 7 days, from the first one with data', async () => {
      respondWith(
        bodyWith({
          '1': { '2014-01-01T00:00:00.000+01:00': 20000.5 },
          '2': { '2014-01-01T00:00:00.000+01:00': 5000.25 },
        }),
      );

      const result = await getGeneration({
        region: 'mainland',
        period: { start: '2014-01-01', end: '2014-01-07' },
        granularity: 'hour',
      });

      expect(result.structuredContent).toMatchObject({ region: 'mainland', total: 25000.75 });
    });

    test('says that there is no data when REData has none for the day', async () => {
      const fetch = spyOn(globalThis, 'fetch').mockResolvedValueOnce(errorWith(502, noData));

      const result = await getGeneration({
        period: { start: '2026-12-22', end: '2026-12-22' },
        granularity: 'hour',
      });

      expect(fetch).toHaveBeenCalledTimes(1);
      expect(result.isError).toBe(true);
      expect(textOf(result)).toBe(
        'There is no generation data for "spain" from 2026-12-22 to 2026-12-22. Use earlier dates.',
      );
    });

    describe('without calling REData', () => {
      test('says that there is no data for a day still to come', async () => {
        const fetch = spyOn(globalThis, 'fetch');

        const result = await getGeneration({
          period: { start: '2026-12-24', end: '2026-12-24' },
          granularity: 'hour',
        });

        expect(fetch).not.toHaveBeenCalled();
        expect(result.isError).toBe(true);
        expect(textOf(result)).toBe(
          'There is no generation data for "spain" from 2026-12-24 to 2026-12-24. Use earlier dates.',
        );
      });

      test.each(['canary_islands', 'balearic_islands', 'ceuta', 'melilla'])(
        'rejects %s, and says which regions have hourly data',
        async (region) => {
          const result = await getGeneration({
            region,
            period: { start: '2026-12-22', end: '2026-12-22' },
            granularity: 'hour',
          });

          expect(result.isError).toBe(true);
          expect(textOf(result)).toBe(
            `There is no hourly generation for "${region}". Use granularity "day", "month" or "year", or one of these regions: spain, mainland.`,
          );
        },
      );

      test('rejects a community, and says which regions have hourly data', async () => {
        const result = await getGeneration({
          region: 'madrid',
          period: { start: '2026-12-22', end: '2026-12-22' },
          granularity: 'hour',
        });

        expect(result.isError).toBe(true);
        expect(textOf(result)).toBe(
          'There is no hourly generation for autonomous communities such as "madrid". Use granularity "month" or "year", or one of these regions: spain, mainland.',
        );
      });

      test.each(['spain', 'mainland'])('rejects %s before its first data', async (region) => {
        const result = await getGeneration({
          region,
          period: { start: '2013-12-31', end: '2014-01-01' },
          granularity: 'hour',
        });

        expect(result.isError).toBe(true);
        expect(textOf(result)).toBe(
          `Generation for "${region}" with granularity "hour" starts on 2014-01-01. Use that date or a later one as "start".`,
        );
      });

      test('rejects 8 days', async () => {
        const result = await getGeneration({
          period: { start: '2026-12-15', end: '2026-12-22' },
          granularity: 'hour',
        });

        expect(result.isError).toBe(true);
        expect(textOf(result)).toBe(
          'The period has 8 days, and the limit with granularity "hour" is 7. Use a shorter period, granularity "day", or split it into several calls.',
        );
      });
    });
  });

  test('tells the LLM when to use it and how to fill it in', async () => {
    expect(await findTool()).toMatchObject({
      description:
        'How much electricity was generated in Spain, or in one part of it, over a period: the total, how much of it was renewable, how much was generated without emitting CO2, and how much came from each technology, such as wind, solar or nuclear. It also gives the evolution by hour, day, month or year. Use it for questions about electricity generation or production, the generation mix, or the share of renewables or of emission-free generation, which is the renewable one and nuclear, including the current month or year so far. By hour, it has the total and the emission-free part, but not the renewable part or the technologies, and only for "spain" and "mainland", since 2014 and up to 7 days per call. The hours of today still to come already have a figure, which will change. The figures of Spain and its electricity systems reach today or a couple of days ago, and "partial" marks the points that are not complete yet. Each point has its own technologies when there are 31 points or fewer; for longer periods by day, use granularity "month" or shorter periods to get them. To compare autonomous communities or rank regions, use get_region_comparison, which has them all in one call. To compare regions over time, or with "spain" or "mainland", call this tool once for each. For the electricity consumed, use get_demand: a region can generate more or less than it consumes. "hydro" leaves out pumped storage. For pumped storage and batteries, which are not new generation, or for why generation does not match demand, use get_storage. For the electricity imported from or exported to other countries, use get_exchanges. For the CO2 emitted by generating it, use get_emissions. For the day with the most renewable or emission-free generation, or its all-time record, use get_peaks. It does not cover technologies or renewables by hour, records by technology or installed capacity.',
      inputSchema: {
        required: ['period', 'granularity'],
        properties: {
          region: {
            default: 'spain',
            description:
              'Part of Spain. "spain", the default, is the whole country. "spain" and "mainland" have data by hour, day, month and year. "canary_islands", "balearic_islands", "ceuta" and "melilla" have it by day, month and year. The rest are autonomous communities: data by month and year only, published a few months late.',
          },
          period: {
            description:
              'Range of days, in Madrid time. With granularity "month" or "year" it must cover whole months or years, and the current one can end today. The first day by hour is 2014-01-01. Limits: 7 days with granularity "hour", 366 days, 24 months or 5 years.',
            required: ['start', 'end'],
          },
          granularity: {
            enum: ['hour', 'day', 'month', 'year'],
            description: 'Size of each point: "hour", "day", "month" or "year".',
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
        unit: { description: 'Unit of "total", "renewable", "emissionFree" and "technologies".' },
        total: {
          description:
            'Electricity generated in all the points together. It does not include what is in "missing" or "missingHours".',
        },
        renewable: {
          description:
            'Part of "total" that is renewable: hydro, wind, solar_photovoltaic, solar_thermal, hydro_wind, biofuels, other_renewables and renewable_waste. Not available with granularity "hour".',
        },
        renewablePercentage: {
          description:
            'Share of "total" that is renewable, from 0 to 100. Not available with granularity "hour".',
        },
        emissionFree: {
          description:
            'Part of "total" generated without emitting CO2: the renewable one and nuclear. The rest of "total" emits it.',
        },
        emissionFreePercentage: {
          description: 'Share of "total" generated without emitting CO2, from 0 to 100.',
        },
        technologies: {
          description:
            'Electricity generated by each technology in all the points together. "hydro" leaves out pumped storage, "hydro_wind" is the plant on El Hierro and "biofuels" are biogas and biomass. A technology that is not listed generated nothing, or its data has not arrived yet: the smallest ones can take a few weeks. Not available with granularity "hour".',
        },
        points: {
          description: 'Generation over time, in order.',
          items: {
            properties: {
              time: { description: 'Start of the point, in ISO 8601 with the Madrid offset.' },
              total: { description: 'Electricity generated in the point.' },
              renewable: {
                description:
                  'Part of the total of the point that is renewable. Not available with granularity "hour".',
              },
              renewablePercentage: {
                description:
                  'Share of the total of the point that is renewable, from 0 to 100. Not available with granularity "hour".',
              },
              emissionFree: {
                description: 'Part of the total of the point generated without emitting CO2.',
              },
              emissionFreePercentage: {
                description:
                  'Share of the total of the point generated without emitting CO2, from 0 to 100.',
              },
              technologies: {
                description:
                  'Electricity generated by each technology in the point. Present when the period has 31 points or fewer. Not available with granularity "hour".',
              },
              partial: {
                description:
                  'Present when the point does not have all its data yet, such as the current month: it has days still to come, not published yet or not over at the last update. By hour, it marks every hour of a day that was not over at the last update, even those still to come, which already have a figure, and an hour that has only the part that emits CO2 or only the one that does not. Its figures, and those of the whole period, will change.',
              },
            },
          },
        },
        missing: {
          description:
            'Parts of the period with no data, such as future dates or months not published yet. Empty when nothing is missing.',
        },
        missingHours: {
          description:
            'Runs of hours with no data. The days with no data at all are in "missing" instead. Only with granularity "hour", and empty when nothing is missing.',
          items: {
            properties: {
              firstHour: {
                description:
                  'Start of the first hour with no data, in ISO 8601 with the Madrid offset.',
              },
              lastHour: {
                description:
                  'Start of the last hour with no data, included, in ISO 8601 with the Madrid offset.',
              },
            },
          },
        },
      },
    });
  });

  test('leaves out of a point the technology with no data, and adds up the points that have it', async () => {
    respondWith(
      bodyWith({
        '10291': {
          '2026-12-09T00:00:00.000+01:00': 4000.5,
          '2026-12-10T00:00:00.000+01:00': 5000.25,
          '2026-12-11T00:00:00.000+01:00': 6000.5,
        },
        '1455': {
          '2026-12-09T00:00:00.000+01:00': 35.25,
          '2026-12-10T00:00:00.000+01:00': 40.5,
        },
        '10296': {
          '2026-12-09T00:00:00.000+01:00': 4035.75,
          '2026-12-10T00:00:00.000+01:00': 5040.75,
          '2026-12-11T00:00:00.000+01:00': 6000.5,
        },
      }),
    );

    const result = await getGeneration({
      region: 'canary_islands',
      period: { start: '2026-12-09', end: '2026-12-11' },
      granularity: 'day',
    });

    expect(result.structuredContent).toMatchObject({
      technologies: { wind: 15001.25, hydro_wind: 75.75 },
      points: [
        { technologies: { wind: 4000.5, hydro_wind: 35.25 } },
        { technologies: { wind: 5000.25, hydro_wind: 40.5 } },
        { technologies: { wind: 6000.5 } },
      ],
    });
    expect(result.structuredContent).not.toHaveProperty('points[2].technologies.hydro_wind');
  });

  test('keeps the zeros and the negative values', async () => {
    respondWith(
      bodyWith({
        '1446': { '2012-03-01T00:00:00.000+01:00': 150000.25 },
        '10289': { '2012-03-01T00:00:00.000+01:00': 0 },
        '10290': { '2012-03-01T00:00:00.000+01:00': -41.79 },
        '10296': { '2012-03-01T00:00:00.000+01:00': 149958.46 },
      }),
    );

    const result = await getGeneration({
      period: { start: '2012-03-01', end: '2012-03-01' },
      granularity: 'day',
    });

    const technologies = { nuclear: 150000.25, coal: 0, fuel_and_gas: -41.79 };

    expect(result.structuredContent).toHaveProperty('technologies', technologies);
    expect(result.structuredContent).toHaveProperty('points[0].technologies', technologies);
  });

  test('gives a renewable percentage of 0 when nothing was generated', async () => {
    respondWith(bodyWith({ '10296': { '2026-12-23T00:00:00.000+01:00': 0 } }));

    const result = await getGeneration({
      region: 'ceuta',
      period: { start: '2026-12-23', end: '2026-12-23' },
      granularity: 'day',
    });

    const figures = { total: 0, renewable: 0, renewablePercentage: 0 };

    expect(result.structuredContent).toMatchObject({ ...figures, points: [figures] });
  });

  test('rounds the figures to three decimals', async () => {
    respondByStart({
      '2025-01-01': bodyWith({
        '10291': { '2025-01-01T00:00:00.000+01:00': 100000000.1230004 },
        '10295': { '2025-01-01T00:00:00.000+01:00': 54270.3992 },
        '1446': { '2025-01-01T00:00:00.000+01:00': 157307590.6638003 },
        '10296': { '2025-01-01T00:00:00.000+01:00': 257361861.1860007 },
      }),
    });

    const result = await getGeneration({
      period: { start: '2025-01-01', end: '2025-12-31' },
      granularity: 'year',
    });

    const figures = {
      total: 257361861.186,
      renewable: 100054270.522,
      technologies: { wind: 100000000.123, renewable_waste: 54270.399, nuclear: 157307590.664 },
    };

    expect(result.structuredContent).toMatchObject({ ...figures, points: [figures] });
  });

  test('gives the technologies of each point in a period of 31 points', async () => {
    respondWith(
      bodyWith({
        '10291': { '2024-03-01T00:00:00.000+01:00': 200000.5 },
        '10296': { '2024-03-01T00:00:00.000+01:00': 700000.5 },
      }),
    );

    const result = await getGeneration({
      period: { start: '2024-03-01', end: '2024-03-31' },
      granularity: 'day',
    });

    expect(result.structuredContent).toMatchObject({
      technologies: { wind: 200000.5 },
      points: [{ technologies: { wind: 200000.5 } }],
    });
  });

  test('gives only the technologies of the whole period in one of 32 points', async () => {
    respondToEveryRequestWith(
      bodyWith({
        '10291': { '2024-03-01T00:00:00.000+01:00': 200000.5 },
        '10296': { '2024-03-01T00:00:00.000+01:00': 700000.5 },
      }),
    );

    const result = await getGeneration({
      period: { start: '2024-03-01', end: '2024-04-01' },
      granularity: 'day',
    });

    expect(result.structuredContent).toMatchObject({ technologies: { wind: 200000.5 } });
    expect(result.structuredContent).toHaveProperty('points', [
      {
        time: '2024-03-01T00:00:00+01:00',
        total: 700000.5,
        renewable: 200000.5,
        renewablePercentage: 28.6,
        emissionFree: 200000.5,
        emissionFreePercentage: 28.6,
      },
    ]);
  });

  test.each([
    ['day', '2026-12-22', '2026-12-23'],
    ['month', '2026-11-01', '2026-12-01'],
    ['year', '2025-01-01', '2026-01-01'],
  ])(
    'marks the current %s as partial, and not the finished one',
    async (granularity, finished, current) => {
      respondToEveryRequestWith(
        bodyWith({
          '10296': {
            [`${finished}T00:00:00.000+01:00`]: 700000.5,
            [`${current}T00:00:00.000+01:00`]: 300000.5,
          },
        }),
      );

      const result = await getGeneration({
        period: { start: finished, end: '2026-12-23' },
        granularity,
      });

      expect(result.structuredContent).toMatchObject({
        points: [
          { time: `${finished}T00:00:00+01:00` },
          { time: `${current}T00:00:00+01:00`, partial: true },
        ],
      });
      expect(result.structuredContent).not.toHaveProperty('points[0].partial');
    },
  );

  test('marks a day that was not over at the last update as partial', async () => {
    setSystemTime(new Date('2026-12-25T12:00:00+01:00'));
    respondWith(
      bodyWith(
        {
          '10296': {
            '2026-12-22T00:00:00.000+01:00': 903407.151,
            '2026-12-23T00:00:00.000+01:00': 822876.795,
          },
        },
        '2026-12-23T11:38:05.000+01:00',
      ),
    );

    const result = await getGeneration({
      period: { start: '2026-12-22', end: '2026-12-25' },
      granularity: 'day',
    });

    expect(result.structuredContent).toMatchObject({
      points: [{ total: 903407.151 }, { total: 822876.795, partial: true }],
    });
    expect(result.structuredContent).not.toHaveProperty('points[0].partial');
  });

  test('marks the days by the update of their own month, and not by that of the first one', async () => {
    const days = {
      '2026-10-31T00:00:00.000+01:00': 616914.026,
      '2026-12-21T00:00:00.000+01:00': 789792.006,
      '2026-12-22T00:00:00.000+01:00': 771858.351,
    };

    respondByStart({
      '2026-10-15': bodyWith({ '10296': days }, '2026-12-11T16:41:08.000+01:00'),
      '2026-12-01': bodyWith({ '10296': days }, '2026-12-22T11:38:05.000+01:00'),
    });

    const result = await getGeneration({
      region: 'mainland',
      period: { start: '2026-10-15', end: '2026-12-23' },
      granularity: 'day',
    });

    expect(result.structuredContent).toMatchObject({
      points: [
        { time: '2026-10-31T00:00:00+01:00', total: 616914.026 },
        { time: '2026-12-21T00:00:00+01:00', total: 789792.006 },
        { time: '2026-12-22T00:00:00+01:00', total: 771858.351, partial: true },
      ],
    });
    expect(result.structuredContent).not.toHaveProperty('points[1].partial');
  });

  test.each([
    ['lacks its last day', '2026-11-29', '2026-12-01T11:38:05.000+01:00', true],
    ['was last updated on its last day', '2026-11-30', '2026-11-30T11:38:05.000+01:00', true],
    ['has all its days', '2026-11-30', '2026-12-01T11:38:05.000+01:00', false],
  ])(
    'tells whether the month just finished is partial when it %s',
    async (_case, lastDay, lastUpdate, isPartial) => {
      setSystemTime(new Date('2026-12-02T12:00:00+01:00'));
      respondByStart({
        '2026-10-01': bodyWith({
          '10296': {
            '2026-10-01T00:00:00.000+02:00': 22898194.9,
            '2026-11-01T00:00:00.000+01:00': 23209123.338,
          },
        }),
        '2026-11-22': bodyWith(
          { '10296': eachWinterDay('2026-11-22', lastDay, 800000.5) },
          lastUpdate,
        ),
      });

      const result = await getGeneration({
        period: { start: '2026-10-01', end: '2026-11-30' },
        granularity: 'month',
      });

      const { points } = generationSchema.parse(result.structuredContent);

      expect(points.map(({ partial }) => partial ?? false)).toEqual([false, isPartial]);
    },
  );

  test('marks the year just finished as partial while its last day is not whole', async () => {
    setSystemTime(new Date('2027-01-02T12:00:00+01:00'));
    respondByStart({
      '2026-01-01': bodyWith({ '10296': { '2026-01-01T00:00:00.000+01:00': 270000000.5 } }),
      '2026-12-23': bodyWith(
        { '10296': eachWinterDay('2026-12-23', '2026-12-31', 800000.5) },
        '2026-12-31T18:29:30.000+01:00',
      ),
    });

    const result = await getGeneration({
      region: 'canary_islands',
      period: { start: '2026-01-01', end: '2026-12-31' },
      granularity: 'year',
    });

    expect(result.structuredContent).toHaveProperty('points[0].partial', true);
  });

  test('does not mark as partial a finished day whose smallest technologies are late', async () => {
    respondWith(
      bodyWith({
        '1455': { '2026-12-10T00:00:00.000+01:00': 35.25 },
        '10296': {
          '2026-12-10T00:00:00.000+01:00': 4035.75,
          '2026-12-11T00:00:00.000+01:00': 6000.5,
        },
      }),
    );

    const result = await getGeneration({
      region: 'canary_islands',
      period: { start: '2026-12-10', end: '2026-12-11' },
      granularity: 'day',
    });

    expect(result.structuredContent).toHaveProperty('points[1].total', 6000.5);
    expect(result.structuredContent).not.toHaveProperty('points[1].partial');
  });

  test('lists the months not published yet as one missing period', async () => {
    respondWith(
      bodyWith({
        '1707': {
          '2026-07-01T00:00:00.000+02:00': 40000.5,
          '2026-08-01T00:00:00.000+02:00': 38000.25,
        },
        '10338': {
          '2026-07-01T00:00:00.000+02:00': 120000.5,
          '2026-08-01T00:00:00.000+02:00': 110000.25,
        },
      }),
    );

    const result = await getGeneration({
      region: 'madrid',
      period: { start: '2026-07-01', end: '2026-12-31' },
      granularity: 'month',
    });

    expect(result.structuredContent).toMatchObject({
      total: 230000.75,
      technologies: { solar_photovoltaic: 78000.75 },
      missing: [{ start: '2026-09-01', end: '2026-12-31' }],
    });
  });

  describe('for periods of several years', () => {
    const currentYear = bodyWith({ '10296': { '2026-01-01T00:00:00.000+01:00': 250000.5 } });

    test('lists a year with no data yet as missing, and gives the rest', async () => {
      respondByStart({ '2026-01-01': currentYear });

      const result = await getGeneration({
        period: { start: '2026-01-01', end: '2027-12-31' },
        granularity: 'year',
      });

      expect(result.structuredContent).toMatchObject({
        total: 250000.5,
        points: [{ time: '2026-01-01T00:00:00+01:00', total: 250000.5, partial: true }],
        missing: [{ start: '2027-01-01', end: '2027-12-31' }],
      });
    });

    test('says that there is no data when no year has any', async () => {
      respondByStart({});

      const result = await getGeneration({
        period: { start: '2024-01-01', end: '2025-12-31' },
        granularity: 'year',
      });

      expect(result.isError).toBe(true);
      expect(textOf(result)).toBe(
        'There is no generation data for "spain" from 2024-01-01 to 2025-12-31. Use earlier dates.',
      );
    });

    test('fails, instead of leaving a year out, when one of the requests fails', async () => {
      spyOn(globalThis, 'fetch')
        .mockResolvedValueOnce(new Response('<html>Error</html>', { status: 503 }))
        .mockResolvedValueOnce(Response.json(currentYear));

      const result = await getGeneration({
        period: { start: '2025-01-01', end: '2026-12-31' },
        granularity: 'year',
      });

      expect(result.isError).toBe(true);
      expect(textOf(result)).toBe(
        'The data source (REData) is not available right now, or is blocking the requests because it got too many. The request is valid: wait two minutes before trying again.',
      );
    });
  });

  describe('for the last year of a community', () => {
    const years = [
      bodyWith({ '10338': { '2024-01-01T00:00:00.000+01:00': 1500000.5 } }),
      bodyWith({ '10338': { '2025-01-01T00:00:00.000+01:00': 1300000.5 } }),
    ];

    const months = {
      '2025-01-01T00:00:00.000+01:00': 110000.5,
      '2025-02-01T00:00:00.000+01:00': 120000.5,
      '2025-03-01T00:00:00.000+01:00': 130000.5,
      '2025-04-01T00:00:00.000+02:00': 110000.5,
      '2025-05-01T00:00:00.000+02:00': 120000.5,
      '2025-06-01T00:00:00.000+02:00': 130000.5,
      '2025-07-01T00:00:00.000+02:00': 110000.5,
      '2025-08-01T00:00:00.000+02:00': 120000.5,
      '2025-09-01T00:00:00.000+02:00': 130000.5,
      '2025-10-01T00:00:00.000+02:00': 110000.5,
      '2025-11-01T00:00:00.000+01:00': 110000.5,
    };

    const query = {
      region: 'madrid',
      period: { start: '2024-01-01', end: '2025-12-31' },
      granularity: 'year',
    };

    beforeEach(() => {
      setSystemTime(new Date('2026-02-10T12:00:00+01:00'));
    });

    test('marks it as partial when it has months not published yet', async () => {
      respondWith(...years, bodyWith({ '10338': months }));

      const result = await getGeneration(query);

      expect(result.structuredContent).toHaveProperty('points[1].partial', true);
      expect(result.structuredContent).not.toHaveProperty('points[0].partial');
    });

    test('does not mark it when its 12 months are published', async () => {
      respondWith(
        ...years,
        bodyWith({ '10338': { ...months, '2025-12-01T00:00:00.000+01:00': 120000.5 } }),
      );

      const result = await getGeneration(query);

      expect(result.structuredContent).toHaveProperty('points[1].total', 1300000.5);
      expect(result.structuredContent).not.toHaveProperty('points[1].partial');
    });
  });

  test.each([
    ['month', { start: '2013-01-01', end: '2013-01-31' }],
    ['year', { start: '2011-01-01', end: '2011-12-31' }],
  ])('accepts a community by %s from its first day of data', async (granularity, period) => {
    respondWith(bodyWith({ '10338': { [`${period.start}T00:00:00.000+01:00`]: 120000.5 } }));

    const result = await getGeneration({ region: 'madrid', granularity, period });

    expect(result.structuredContent).toMatchObject({ total: 120000.5 });
  });

  describe('without calling REData', () => {
    test.each([
      ['madrid', 'month', { start: '2012-12-01', end: '2013-03-31' }, '2013-01-01'],
      ['madrid', 'year', { start: '2010-01-01', end: '2011-12-31' }, '2011-01-01'],
      ['canary_islands', 'month', { start: '2005-12-01', end: '2006-03-31' }, '2006-01-01'],
    ])('rejects %s by %s before its first data', async (region, granularity, period, firstDay) => {
      const result = await getGeneration({ region, granularity, period });

      expect(result.isError).toBe(true);
      expect(textOf(result)).toBe(
        `Generation for "${region}" with granularity "${granularity}" starts on ${firstDay}. Use that date or a later one as "start".`,
      );
    });

    test('rejects a community by day, and says which regions have daily data', async () => {
      const result = await getGeneration({
        region: 'catalonia',
        period: { start: '2024-03-01', end: '2024-03-07' },
        granularity: 'day',
      });

      expect(result.isError).toBe(true);
      expect(textOf(result)).toBe(
        'There is no daily data for autonomous communities such as "catalonia". Use granularity "month" or "year", or one of these regions: spain, mainland, canary_islands, balearic_islands, ceuta, melilla.',
      );
    });

    test('rejects a period that cuts a month, with the whole months', async () => {
      const result = await getGeneration({
        period: { start: '2024-01-15', end: '2024-03-31' },
        granularity: 'month',
      });

      expect(result.isError).toBe(true);
      expect(textOf(result)).toBe(
        'The period cuts a month. With granularity "month" it must cover whole months: use 2024-01-01 to 2024-03-31, or granularity "day" for the exact days.',
      );
    });

    test('offers the whole years from the first data when the period cuts one before it', async () => {
      const result = await getGeneration({
        period: { start: '2006-06-01', end: '2008-12-31' },
        granularity: 'year',
      });

      expect(result.isError).toBe(true);
      expect(textOf(result)).toBe(
        'The period cuts a year. With granularity "year" it must cover whole years: use 2007-01-01 to 2008-12-31.',
      );
    });

    test('says when the data starts when the period cuts a year and is all before it', async () => {
      const result = await getGeneration({
        period: { start: '2005-06-01', end: '2006-06-30' },
        granularity: 'year',
      });

      expect(result.isError).toBe(true);
      expect(textOf(result)).toBe(
        'Generation for "spain" with granularity "year" starts on 2007-01-01. Use that date or a later one as "start".',
      );
    });

    test.each([
      ['year', '2019-06-01', '2024-06-30', '2019-01-01 to 2024-12-31', '5 years'],
      ['month', '2022-01-15', '2024-01-14', '2022-01-01 to 2024-01-31', '24 months'],
    ])(
      'says how to split the whole periods by %s when they are over the limit',
      async (granularity, start, end, wholePeriod, limit) => {
        const result = await getGeneration({ period: { start, end }, granularity });

        expect(result.isError).toBe(true);
        expect(textOf(result)).toBe(
          `The period cuts a ${granularity}. With granularity "${granularity}" it must cover whole ${granularity}s: split ${wholePeriod} into several calls of ${limit} at most.`,
        );
      },
    );

    test.each([
      ['year', '2006-01-01', '2012-12-31', '2007-01-01', '5 years'],
      ['day', '2010-06-01', '2012-06-30', '2011-01-01', '366 days'],
      ['hour', '2013-12-01', '2014-01-31', '2014-01-01', '7 days'],
    ])(
      'gives the limit by %s when the period is over it even from the first data',
      async (granularity, start, end, firstDay, limit) => {
        const result = await getGeneration({ period: { start, end }, granularity });

        expect(result.isError).toBe(true);
        expect(textOf(result)).toBe(
          `Generation for "spain" with granularity "${granularity}" starts on ${firstDay}. Use that date or a later one as "start", and ${limit} at most in each call.`,
        );
      },
    );

    test('rejects a period over the limit', async () => {
      const result = await getGeneration({
        period: { start: '2024-01-01', end: '2025-01-01' },
        granularity: 'day',
      });

      expect(result.isError).toBe(true);
      expect(textOf(result)).toBe(
        'The period has 367 days, and the limit with granularity "day" is 366. Use a shorter period, or split it into several calls.',
      );
    });
  });

  test.each([
    [
      'says that there is no data for Spain',
      { period: { start: '2024-01-01', end: '2024-01-31' } },
      'There is no generation data for "spain" from 2024-01-01 to 2024-01-31. Use earlier dates.',
    ],
    [
      'warns that communities are published late when there is no data for one',
      { region: 'madrid', period: { start: '2026-10-01', end: '2026-11-30' } },
      'There is no generation data for "madrid" from 2026-10-01 to 2026-11-30. It may not be published yet: autonomous communities are published a few months late. Use earlier dates.',
    ],
  ])('%s', async (_behavior, args, message) => {
    spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      Response.json(
        {
          errors: [{ status: '502', description: 'No hay datos para los filtros seleccionados.' }],
        },
        { status: 502 },
      ),
    );

    const result = await getGeneration({ ...args, granularity: 'month' });

    expect(result.isError).toBe(true);
    expect(textOf(result)).toBe(message);
  });
});
