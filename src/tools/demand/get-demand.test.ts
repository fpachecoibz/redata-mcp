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

const bodyWith = (id: string, values: Readonly<Record<string, number>>) => ({
  included: [
    {
      id,
      attributes: {
        values: Object.entries(values).map(([datetime, value]) => ({ value, datetime })),
      },
    },
  ],
});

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

const textOf = ({ content }: CallToolResult) =>
  content.map((block) => (block.type === 'text' ? block.text : '')).join('\n');

describe('get_demand', () => {
  const client = new Client({ name: 'test', version: '1.0.0' });

  const getDemand = async (args: Readonly<Record<string, unknown>>) =>
    client.callTool({ name: 'get_demand', arguments: args });

  const findTool = async () => {
    const { tools } = await client.listTools();

    return tools.find(({ name }) => name === 'get_demand');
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

  test('returns the demand of Spain by month, with its total', async () => {
    respondWith(
      bodyWith('10297', {
        '2026-10-01T00:00:00.000+02:00': 20812654.476,
        '2026-11-01T00:00:00.000+01:00': 21034971.344,
      }),
    );

    const result = await getDemand({
      period: { start: '2026-10-01', end: '2026-11-30' },
      granularity: 'month',
    });

    expect(result.structuredContent).toEqual({
      region: 'spain',
      period: { start: '2026-10-01', end: '2026-11-30' },
      granularity: 'month',
      unit: 'MWh',
      total: 41847625.82,
      points: [
        { time: '2026-10-01T00:00:00+02:00', demand: 20812654.476 },
        { time: '2026-11-01T00:00:00+01:00', demand: 21034971.344 },
      ],
      missing: [],
    });
  });

  test('gives the same answer as text', async () => {
    respondWith(bodyWith('10297', { '2026-11-01T00:00:00.000+01:00': 21034971.344 }));

    const result = await getDemand({
      period: { start: '2026-11-01', end: '2026-11-30' },
      granularity: 'month',
    });

    expect(JSON.parse(textOf(result))).toEqual({
      region: 'spain',
      period: { start: '2026-11-01', end: '2026-11-30' },
      granularity: 'month',
      unit: 'MWh',
      total: 21034971.344,
      points: [{ time: '2026-11-01T00:00:00+01:00', demand: 21034971.344 }],
      missing: [],
    });
  });

  test('tells the LLM when to use it and how to fill it in', async () => {
    expect(await findTool()).toMatchObject({
      description:
        'How much electricity was consumed in Spain, or in one part of it, over a period: the total, and its evolution by day, month or year. Use it for questions about electricity demand or consumption, including the current month or year so far. To compare regions, call it once for each. For how much was generated and with which technologies, use get_generation. For the electricity imported from or exported to other countries, use get_exchanges. It does not cover hourly demand, demand peaks or the demand at this moment.',
      inputSchema: {
        required: ['period', 'granularity'],
        properties: {
          region: {
            default: 'spain',
            description:
              'Part of Spain. "spain", the default, is the whole country. "mainland", "canary_islands", "balearic_islands", "ceuta" and "melilla" have data by day, month and year. The rest are autonomous communities: data by month and year only, published a few months late.',
          },
          period: {
            description:
              'Range of days, in Madrid time. With granularity "month" or "year" it must cover whole months or years, and the current one can end today. Limits: 366 days, 24 months or 5 years.',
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
        unit: { description: 'Unit of "total" and "demand".' },
        total: {
          description:
            'Electricity consumed in all the points together. It does not include what is in "missing".',
        },
        points: {
          description: 'Demand over time, in order.',
          items: {
            properties: {
              time: { description: 'Start of the point, in ISO 8601 with the Madrid offset.' },
              demand: { description: 'Electricity consumed in the point.' },
              partial: {
                description:
                  'Present when the point does not have all its data yet, such as the current month. Its demand, and the total, will grow.',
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

  test('marks the current month as partial, and not the finished ones', async () => {
    respondWith(
      bodyWith('10297', {
        '2026-11-01T00:00:00.000+01:00': 21034971.344,
        '2026-12-01T00:00:00.000+01:00': 17532234.323,
      }),
    );

    const result = await getDemand({
      period: { start: '2026-11-01', end: '2026-12-31' },
      granularity: 'month',
    });

    expect(result.structuredContent).toMatchObject({
      total: 38567205.667,
      points: [
        { time: '2026-11-01T00:00:00+01:00', demand: 21034971.344 },
        { time: '2026-12-01T00:00:00+01:00', demand: 17532234.323, partial: true },
      ],
      missing: [],
    });
    expect(result.structuredContent).not.toHaveProperty('points[0].partial');
  });

  test('marks the current day as partial', async () => {
    respondWith(
      bodyWith('10297', {
        '2026-12-22T00:00:00.000+01:00': 745000.5,
        '2026-12-23T00:00:00.000+01:00': 310000.5,
      }),
    );

    const result = await getDemand({
      period: { start: '2026-12-22', end: '2026-12-23' },
      granularity: 'day',
    });

    expect(result.structuredContent).toHaveProperty('points', [
      { time: '2026-12-22T00:00:00+01:00', demand: 745000.5 },
      { time: '2026-12-23T00:00:00+01:00', demand: 310000.5, partial: true },
    ]);
  });

  test('takes the current day from Madrid when it is still the day before in UTC', async () => {
    setSystemTime(new Date('2026-12-23T00:30:00+01:00'));
    respondWith(
      bodyWith('10297', {
        '2026-12-22T00:00:00.000+01:00': 745000.5,
        '2026-12-23T00:00:00.000+01:00': 12000.5,
      }),
    );

    const result = await getDemand({
      period: { start: '2026-12-22', end: '2026-12-23' },
      granularity: 'day',
    });

    expect(result.structuredContent).toHaveProperty('points', [
      { time: '2026-12-22T00:00:00+01:00', demand: 745000.5 },
      { time: '2026-12-23T00:00:00+01:00', demand: 12000.5, partial: true },
    ]);
  });

  test('marks the current year as partial', async () => {
    respondWith(
      bodyWith('10297', { '2025-01-01T00:00:00.000+01:00': 256000000.5 }),
      bodyWith('10297', { '2026-01-01T00:00:00.000+01:00': 251000000.5 }),
    );

    const result = await getDemand({
      period: { start: '2025-01-01', end: '2026-12-31' },
      granularity: 'year',
    });

    expect(result.structuredContent).toHaveProperty('points', [
      { time: '2025-01-01T00:00:00+01:00', demand: 256000000.5 },
      { time: '2026-01-01T00:00:00+01:00', demand: 251000000.5, partial: true },
    ]);
  });

  test('lists the months not published yet as one missing period', async () => {
    respondWith(
      bodyWith('10339', {
        '2026-06-01T00:00:00.000+02:00': 2497962.5,
        '2026-07-01T00:00:00.000+02:00': 2600000.5,
        '2026-08-01T00:00:00.000+02:00': 2300000.5,
      }),
    );

    const result = await getDemand({
      region: 'madrid',
      period: { start: '2026-06-01', end: '2026-12-31' },
      granularity: 'month',
    });

    expect(result.structuredContent).toMatchObject({
      total: 7397963.5,
      missing: [{ start: '2026-09-01', end: '2026-12-31' }],
    });
  });

  test('lists a gap in the middle apart from the days still to come', async () => {
    respondWith(
      bodyWith('10297', {
        '2026-12-19T00:00:00.000+01:00': 650000.5,
        '2026-12-22T00:00:00.000+01:00': 745000.5,
        '2026-12-23T00:00:00.000+01:00': 310000.5,
      }),
    );

    const result = await getDemand({
      period: { start: '2026-12-19', end: '2026-12-26' },
      granularity: 'day',
    });

    expect(result.structuredContent).toHaveProperty('missing', [
      { start: '2026-12-20', end: '2026-12-21' },
      { start: '2026-12-24', end: '2026-12-26' },
    ]);
  });

  test.each([
    ['month', '2026-12-01'],
    ['year', '2026-01-01'],
  ])('accepts the current %s until today', async (granularity, start) => {
    respondWith(bodyWith('10297', { [`${start}T00:00:00.000+01:00`]: 17532234.323 }));

    const result = await getDemand({ period: { start, end: '2026-12-23' }, granularity });

    expect(result.structuredContent).toMatchObject({
      period: { start, end: '2026-12-23' },
      points: [{ time: `${start}T00:00:00+01:00`, demand: 17532234.323, partial: true }],
      missing: [],
    });
  });

  test.each([
    ['spain', 'day', { start: '2011-01-01', end: '2011-01-31' }],
    ['mainland', 'month', { start: '1990-01-01', end: '1990-01-31' }],
    ['canary_islands', 'month', { start: '2006-01-01', end: '2006-01-31' }],
    ['ceuta', 'year', { start: '2007-01-01', end: '2007-12-31' }],
  ])('accepts %s by %s from its first day of data', async (region, granularity, period) => {
    respondWith(bodyWith('10297', { [`${period.start}T00:00:00.000+01:00`]: 16823.5 }));

    const result = await getDemand({ region, granularity, period });

    expect(result.structuredContent).toMatchObject({ total: 16823.5 });
  });

  test.each([
    ['366 days', 'day', { start: '2024-01-01', end: '2024-12-31' }],
    ['24 months', 'month', { start: '2023-01-01', end: '2024-12-31' }],
    ['5 years', 'year', { start: '2020-01-01', end: '2024-12-31' }],
  ])('accepts a period of %s', async (_length, granularity, period) => {
    respondToEveryRequestWith(
      bodyWith('10297', { [`${period.start}T00:00:00.000+01:00`]: 16823.5 }),
    );

    const result = await getDemand({ granularity, period });

    expect(result.structuredContent).toMatchObject({ total: 16823.5 });
  });

  describe('for periods of several years', () => {
    const currentYear = bodyWith('10297', { '2026-01-01T00:00:00.000+01:00': 251000.5 });

    test('lists a year with no data yet as missing, and gives the rest', async () => {
      spyOn(globalThis, 'fetch')
        .mockResolvedValueOnce(Response.json(currentYear))
        .mockResolvedValueOnce(errorWith(502, noData));

      const result = await getDemand({
        period: { start: '2026-01-01', end: '2027-12-31' },
        granularity: 'year',
      });

      expect(result.structuredContent).toMatchObject({
        total: 251000.5,
        points: [{ time: '2026-01-01T00:00:00+01:00', demand: 251000.5, partial: true }],
        missing: [{ start: '2027-01-01', end: '2027-12-31' }],
      });
    });

    test('says that there is no data when no year has any', async () => {
      spyOn(globalThis, 'fetch')
        .mockResolvedValueOnce(errorWith(502, noData))
        .mockResolvedValueOnce(errorWith(502, noData));

      const result = await getDemand({
        period: { start: '2027-01-01', end: '2028-12-31' },
        granularity: 'year',
      });

      expect(result.isError).toBe(true);
      expect(textOf(result)).toBe(
        'There is no demand data for "spain" from 2027-01-01 to 2028-12-31. Use earlier dates.',
      );
    });

    test('fails, instead of leaving a year out, when one of the requests fails', async () => {
      spyOn(globalThis, 'fetch')
        .mockResolvedValueOnce(new Response('<html>Error</html>', { status: 503 }))
        .mockResolvedValueOnce(Response.json(currentYear));

      const result = await getDemand({
        period: { start: '2025-01-01', end: '2026-12-31' },
        granularity: 'year',
      });

      expect(result.isError).toBe(true);
      expect(textOf(result)).toBe(
        'The data source (REData) is not available right now. The request is valid: try again in a few seconds.',
      );
    });
  });

  describe('for the last year of a community', () => {
    const years = [
      bodyWith('10339', { '2024-01-01T00:00:00.000+01:00': 27000000.5 }),
      bodyWith('10339', { '2025-01-01T00:00:00.000+01:00': 18000000.5 }),
    ];

    const months = {
      '2025-01-01T00:00:00.000+01:00': 2600000.5,
      '2025-02-01T00:00:00.000+01:00': 2300000.5,
      '2025-03-01T00:00:00.000+01:00': 2400000.5,
      '2025-04-01T00:00:00.000+02:00': 2100000.5,
      '2025-05-01T00:00:00.000+02:00': 2100000.5,
      '2025-06-01T00:00:00.000+02:00': 2400000.5,
      '2025-07-01T00:00:00.000+02:00': 2600000.5,
      '2025-08-01T00:00:00.000+02:00': 2200000.5,
      '2025-09-01T00:00:00.000+02:00': 2200000.5,
      '2025-10-01T00:00:00.000+02:00': 2200000.5,
      '2025-11-01T00:00:00.000+01:00': 2300000.5,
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
      const fetch = respondWith(...years, bodyWith('10339', months));

      const result = await getDemand(query);

      expect(result.structuredContent).toHaveProperty('points', [
        { time: '2024-01-01T00:00:00+01:00', demand: 27000000.5 },
        { time: '2025-01-01T00:00:00+01:00', demand: 18000000.5, partial: true },
      ]);
      expect(fetch).toHaveBeenCalledTimes(3);
    });

    test('does not mark it when its 12 months are published', async () => {
      respondWith(
        ...years,
        bodyWith('10339', { ...months, '2025-12-01T00:00:00.000+01:00': 2500000.5 }),
      );

      const result = await getDemand(query);

      expect(result.structuredContent).toHaveProperty('points', [
        { time: '2024-01-01T00:00:00+01:00', demand: 27000000.5 },
        { time: '2025-01-01T00:00:00+01:00', demand: 18000000.5 },
      ]);
    });

    test.each([
      ['a community by month', '10339', { ...query, granularity: 'month' }],
      [
        'a community by year without last year',
        '10339',
        { ...query, period: { start: '2023-01-01', end: '2024-12-31' } },
      ],
      ['Spain by year', '10297', { ...query, region: 'spain' }],
    ])('asks only for its two years for %s', async (_case, id, args) => {
      const fetch = respondToEveryRequestWith(
        bodyWith(id, { '2024-01-01T00:00:00.000+01:00': 2700000.5 }),
      );

      const result = await getDemand(args);

      expect(result.isError).toBeFalsy();
      expect(fetch).toHaveBeenCalledTimes(2);
    });
  });

  describe('without calling REData', () => {
    test('rejects an end before the start', async () => {
      const result = await getDemand({
        period: { start: '2024-03-01', end: '2024-02-29' },
        granularity: 'day',
      });

      expect(result.isError).toBe(true);
      expect(textOf(result)).toContain('"end" must not be before "start".');
    });

    test('rejects a date that does not exist', async () => {
      const result = await getDemand({
        period: { start: '2023-02-29', end: '2023-03-31' },
        granularity: 'day',
      });

      expect(result.isError).toBe(true);
      expect(textOf(result)).toContain('period.start: Invalid ISO date');
    });

    test('rejects a community by day, and says which regions have daily data', async () => {
      const result = await getDemand({
        region: 'catalonia',
        period: { start: '2024-03-01', end: '2024-03-07' },
        granularity: 'day',
      });

      expect(result.isError).toBe(true);
      expect(textOf(result)).toBe(
        'There is no daily data for autonomous communities such as "catalonia". Use granularity "month" or "year", or one of these regions: spain, mainland, canary_islands, balearic_islands, ceuta, melilla.',
      );
    });

    test.each([
      ['start', { start: '2024-01-15', end: '2024-03-31' }],
      ['end', { start: '2024-01-01', end: '2024-03-10' }],
    ])('rejects a period whose %s cuts a month, with the whole months', async (_edge, period) => {
      const result = await getDemand({ period, granularity: 'month' });

      expect(result.isError).toBe(true);
      expect(textOf(result)).toBe(
        'The period cuts a month. With granularity "month" it must cover whole months: use 2024-01-01 to 2024-03-31, or granularity "day" for the exact days.',
      );
    });

    test('rejects a period that cuts a year, with the whole years', async () => {
      const result = await getDemand({
        period: { start: '2022-06-01', end: '2024-05-31' },
        granularity: 'year',
      });

      expect(result.isError).toBe(true);
      expect(textOf(result)).toBe(
        'The period cuts a year. With granularity "year" it must cover whole years: use 2022-01-01 to 2024-12-31, or granularity "day" for the exact days.',
      );
    });

    test('does not propose days for a community when the period cuts a month', async () => {
      const result = await getDemand({
        region: 'madrid',
        period: { start: '2024-01-15', end: '2024-02-10' },
        granularity: 'month',
      });

      expect(result.isError).toBe(true);
      expect(textOf(result)).toBe(
        'The period cuts a month. With granularity "month" it must cover whole months: use 2024-01-01 to 2024-02-29.',
      );
    });

    test('rejects a period that ends before today in the current month', async () => {
      const result = await getDemand({
        period: { start: '2026-12-01', end: '2026-12-22' },
        granularity: 'month',
      });

      expect(result.isError).toBe(true);
      expect(textOf(result)).toContain('use 2026-12-01 to 2026-12-31');
    });

    test.each([
      ['spain', 'day', { start: '2010-12-31', end: '2011-01-31' }, '2011-01-01'],
      ['spain', 'month', { start: '2006-12-01', end: '2007-03-31' }, '2007-01-01'],
      ['mainland', 'day', { start: '2010-12-31', end: '2011-01-31' }, '2011-01-01'],
      ['mainland', 'month', { start: '1989-12-01', end: '1990-03-31' }, '1990-01-01'],
      ['canary_islands', 'month', { start: '2005-12-01', end: '2006-03-31' }, '2006-01-01'],
      ['balearic_islands', 'year', { start: '2005-01-01', end: '2006-12-31' }, '2006-01-01'],
      ['ceuta', 'month', { start: '2006-12-01', end: '2007-03-31' }, '2007-01-01'],
      ['melilla', 'year', { start: '2006-01-01', end: '2007-12-31' }, '2007-01-01'],
      ['madrid', 'month', { start: '2010-12-01', end: '2011-03-31' }, '2011-01-01'],
      ['madrid', 'year', { start: '2010-01-01', end: '2011-12-31' }, '2011-01-01'],
    ])('rejects %s by %s before its first data', async (region, granularity, period, firstDay) => {
      const result = await getDemand({ region, granularity, period });

      expect(result.isError).toBe(true);
      expect(textOf(result)).toBe(
        `Demand for "${region}" with granularity "${granularity}" starts on ${firstDay}. Use that date or a later one as "start".`,
      );
    });

    test.each([
      ['367 days', '366', 'day', { start: '2024-01-01', end: '2025-01-01' }],
      ['25 months', '24', 'month', { start: '2023-01-01', end: '2025-01-31' }],
      ['6 years', '5', 'year', { start: '2019-01-01', end: '2024-12-31' }],
    ])(
      'rejects a period of %s, over the limit of %s',
      async (length, limit, granularity, period) => {
        const result = await getDemand({ granularity, period });

        expect(result.isError).toBe(true);
        expect(textOf(result)).toBe(
          `The period has ${length}, and the limit with granularity "${granularity}" is ${limit}. Use a shorter period, or split it into several calls.`,
        );
      },
    );
  });

  describe('when REData fails', () => {
    const query = {
      period: { start: '2024-01-01', end: '2024-01-31' },
      granularity: 'month',
    };

    test.each([
      ['500 in HTML', () => new Response('<html>Error</html>', { status: 500 })],
      ['503 in HTML', () => new Response('<html>Error</html>', { status: 503 })],
      ['403 in HTML', () => new Response('<html>Blocked</html>', { status: 403 })],
      ['429', () => new Response('', { status: 429 })],
      ['502 in HTML', () => new Response('<html>Bad gateway</html>', { status: 502 })],
      ['500 in JSON', () => errorWith(500, 'No se pudo conectar al servidor de datos.')],
      ['502 in JSON of another kind', () => errorWith(502, 'Otro error.')],
    ])('says that it is not available after a %s', async (_case, buildResponse) => {
      spyOn(globalThis, 'fetch').mockResolvedValueOnce(buildResponse());

      const result = await getDemand(query);

      expect(result.isError).toBe(true);
      expect(textOf(result)).toBe(
        'The data source (REData) is not available right now. The request is valid: try again in a few seconds.',
      );
    });

    test('says that it is not available when the connection fails', async () => {
      spyOn(globalThis, 'fetch').mockRejectedValueOnce(new TypeError('fetch failed'));

      const result = await getDemand(query);

      expect(result.isError).toBe(true);
      expect(textOf(result)).toBe(
        'The data source (REData) is not available right now. The request is valid: try again in a few seconds.',
      );
    });

    test('says that it took too long after 55 seconds', async () => {
      const signal = AbortSignal.abort(new DOMException('Timed out.', 'TimeoutError'));
      const timeout = spyOn(AbortSignal, 'timeout').mockReturnValueOnce(signal);
      const fetch = spyOn(globalThis, 'fetch').mockRejectedValueOnce(signal.reason);

      const result = await getDemand(query);

      expect(timeout).toHaveBeenCalledWith(55_000);
      expect(fetch).toHaveBeenCalledWith(expect.any(URL), { signal });
      expect(result.isError).toBe(true);
      expect(textOf(result)).toBe(
        'The data source (REData) took too long to answer. The request is valid: try again, or use a shorter period.',
      );
    });

    test.each([
      ['a 400', () => errorWith(400, 'Petición fuera de rango.'), '400'],
      ['data of another shape', () => Response.json({ included: [{ id: '10297' }] }), 'included'],
      ['a page instead of data', () => new Response('<html>Challenge</html>'), 'Challenge'],
    ])(
      'says that the request is not the problem after %s',
      async (_case, buildResponse, detail) => {
        const logError = spyOn(console, 'error').mockImplementation(() => {});

        spyOn(globalThis, 'fetch').mockResolvedValueOnce(buildResponse());

        const result = await getDemand(query);

        expect(result.isError).toBe(true);
        expect(textOf(result)).toBe(
          'The data source (REData) gave an unexpected answer. The problem is not in the request, and changing it will not help.',
        );
        expect(logError).toHaveBeenCalledWith(expect.stringContaining(detail));
      },
    );

    test('fails when it cannot tell whether the last year of a community is complete', async () => {
      spyOn(globalThis, 'fetch')
        .mockResolvedValueOnce(
          Response.json(bodyWith('10339', { '2025-01-01T00:00:00.000+01:00': 27000000.5 })),
        )
        .mockResolvedValueOnce(new Response('<html>Error</html>', { status: 503 }));

      const result = await getDemand({
        region: 'madrid',
        period: { start: '2025-01-01', end: '2025-12-31' },
        granularity: 'year',
      });

      expect(result.isError).toBe(true);
      expect(textOf(result)).toContain('is not available right now');
    });
  });

  describe('when REData has no data', () => {
    test('says so for Spain', async () => {
      spyOn(globalThis, 'fetch').mockResolvedValueOnce(errorWith(502, noData));

      const result = await getDemand({
        period: { start: '2027-01-01', end: '2027-01-31' },
        granularity: 'month',
      });

      expect(result.isError).toBe(true);
      expect(textOf(result)).toBe(
        'There is no demand data for "spain" from 2027-01-01 to 2027-01-31. Use earlier dates.',
      );
    });

    test('warns that communities are published late', async () => {
      spyOn(globalThis, 'fetch').mockResolvedValueOnce(errorWith(502, noData));

      const result = await getDemand({
        region: 'madrid',
        period: { start: '2026-10-01', end: '2026-11-30' },
        granularity: 'month',
      });

      expect(result.isError).toBe(true);
      expect(textOf(result)).toBe(
        'There is no demand data for "madrid" from 2026-10-01 to 2026-11-30. It may not be published yet: autonomous communities are published a few months late. Use earlier dates.',
      );
    });

    test.each([
      ['no indicators', { included: [] }],
      ['no values', bodyWith('10297', {})],
      ['only days after the end', bodyWith('10297', { '2027-02-01T00:00:00.000+01:00': 700000 })],
    ])('says so when it answers with %s', async (_case, body) => {
      respondWith(body);

      const result = await getDemand({
        period: { start: '2027-01-30', end: '2027-01-31' },
        granularity: 'day',
      });

      expect(result.isError).toBe(true);
      expect(textOf(result)).toBe(
        'There is no demand data for "spain" from 2027-01-30 to 2027-01-31. Use earlier dates.',
      );
    });
  });
});
