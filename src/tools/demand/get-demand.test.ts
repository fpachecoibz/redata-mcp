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

const bodyWith = (id: string, values: Readonly<Record<string, number>>, lastUpdate?: string) => ({
  included: [
    {
      id,
      attributes: {
        'last-update': lastUpdate,
        values: Object.entries(values).map(([datetime, value]) => ({ value, datetime })),
      },
    },
  ],
});

const dayInMilliseconds = 86_400_000;

const dailyDemand = (firstDay: string, lastDay: string, lastUpdate: string) => {
  const first = Date.parse(firstDay);
  const count = (Date.parse(lastDay) - first) / dayInMilliseconds + 1;

  const days = Array.from({ length: count }, (_, index) =>
    new Date(first + index * dayInMilliseconds).toISOString().slice(0, 10),
  );

  return bodyWith(
    '10297',
    Object.fromEntries(days.map((day) => [`${day}T00:00:00.000+01:00`, 702113.5])),
    lastUpdate,
  );
};

const monthStarts = [2025, 2026].flatMap((year) => [
  `${year}-01-01T00:00:00.000+01:00`,
  `${year}-02-01T00:00:00.000+01:00`,
  `${year}-03-01T00:00:00.000+01:00`,
  `${year}-04-01T00:00:00.000+02:00`,
  `${year}-05-01T00:00:00.000+02:00`,
  `${year}-06-01T00:00:00.000+02:00`,
  `${year}-07-01T00:00:00.000+02:00`,
  `${year}-08-01T00:00:00.000+02:00`,
  `${year}-09-01T00:00:00.000+02:00`,
  `${year}-10-01T00:00:00.000+02:00`,
  `${year}-11-01T00:00:00.000+01:00`,
  `${year}-12-01T00:00:00.000+01:00`,
]);

const groupWith = (id: string, indicator: string, months: readonly string[]) => ({
  id,
  attributes: {
    content: [
      {
        id: indicator,
        attributes: { values: months.map((datetime) => ({ value: 2373317.38, datetime })) },
      },
    ],
  },
});

const balanceWithExchangesIn = (hasExchanges: (month: string) => boolean) => ({
  included: [
    groupWith('Total', '10338', monthStarts),
    groupWith(
      'Demanda en b.c.',
      '1722',
      monthStarts.filter((datetime) => hasExchanges(datetime.slice(0, 7))),
    ),
  ],
});

const balanceWithExchangesUntil = (lastMonth: string) =>
  balanceWithExchangesIn((month) => month <= lastMonth);

const measure = (hour: string, offset: string, powers: readonly number[]) =>
  Object.fromEntries(
    powers.map((power, index) => [
      `${hour}:${String(index * 5).padStart(2, '0')}:00.000${offset}`,
      power,
    ]),
  );

const steadyHour = (hour: string, offset: string, power: number, count = 12) =>
  measure(
    hour,
    offset,
    Array.from({ length: count }, () => power),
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
        const { pathname, searchParams } = new URL(input instanceof Request ? input.url : input);
        const widget = pathname.replace('/es/datos/', '');
        const start = searchParams.get('start_date')?.slice(0, 10);
        const body = bodies[`${widget} from ${start}`] ?? bodies[widget];

        return body === undefined ? errorWith(502, noData) : Response.json(body);
      },
      { preconnect: () => {} },
    ),
  );

const widgetsOf = (fetch: ReturnType<typeof respondByStart>) =>
  new Set(
    fetch.mock.calls.map(([input]) => {
      const { pathname } = new URL(input instanceof Request ? input.url : input);

      return pathname.replace('/es/datos/', '');
    }),
  );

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
      basis: 'metered',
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
      basis: 'metered',
      unit: 'MWh',
      total: 21034971.344,
      points: [{ time: '2026-11-01T00:00:00+01:00', demand: 21034971.344 }],
      missing: [],
    });
  });

  describe('by hour', () => {
    test('returns the demand of Spain today, hour by hour and right now', async () => {
      setSystemTime(new Date('2026-12-25T11:12:00+01:00'));
      respondWith(
        bodyWith('2037', {
          ...steadyHour('2026-12-25T09', '+01:00', 24000),
          ...measure(
            '2026-12-25T10',
            '+01:00',
            [25000, 25000, 25000, 25000, 25000, 25000, 26000, 26000, 26000, 26000, 26000, 26006],
          ),
          ...measure('2026-12-25T11', '+01:00', [26400, 26500]),
        }),
      );

      const result = await getDemand({
        period: { start: '2026-12-25', end: '2026-12-25' },
        granularity: 'hour',
      });

      expect(result.structuredContent).toEqual({
        region: 'spain',
        period: { start: '2026-12-25', end: '2026-12-25' },
        granularity: 'hour',
        basis: 'real_time',
        unit: 'MWh',
        current: { time: '2026-12-25T11:05:00+01:00', power: 26500, unit: 'MW' },
        total: 53909,
        max: { time: '2026-12-25T10:00:00+01:00', demand: 25501 },
        min: { time: '2026-12-25T09:00:00+01:00', demand: 24000 },
        points: [
          { time: '2026-12-25T09:00:00+01:00', demand: 24000 },
          { time: '2026-12-25T10:00:00+01:00', demand: 25501 },
          { time: '2026-12-25T11:00:00+01:00', demand: 4408, partial: true },
        ],
        missing: [],
        missingHours: [
          { firstHour: '2026-12-25T00:00:00+01:00', lastHour: '2026-12-25T08:00:00+01:00' },
          { firstHour: '2026-12-25T12:00:00+01:00', lastHour: '2026-12-25T23:00:00+01:00' },
        ],
      });
    });

    test('marks an hour with any measurement missing as partial, with the energy of those there are', async () => {
      respondWith(
        bodyWith('2037', {
          ...measure(
            '2026-12-22T00',
            '+01:00',
            [24000, 24000, 24000, 24000, 24000, 24000, 24000, 24000, 24000, 24000, 24011],
          ),
          ...steadyHour('2026-12-22T01', '+01:00', 24000, 7),
          ...steadyHour('2026-12-22T02', '+01:00', 21000, 1),
          ...steadyHour('2026-12-22T03', '+01:00', 25000),
        }),
      );

      const result = await getDemand({
        period: { start: '2026-12-22', end: '2026-12-22' },
        granularity: 'hour',
      });

      expect(result.structuredContent).toMatchObject({
        total: 62751,
        missingHours: [
          { firstHour: '2026-12-22T04:00:00+01:00', lastHour: '2026-12-22T23:00:00+01:00' },
        ],
      });
      expect(result.structuredContent).toHaveProperty('points', [
        { time: '2026-12-22T00:00:00+01:00', demand: 22001, partial: true },
        { time: '2026-12-22T01:00:00+01:00', demand: 14000, partial: true },
        { time: '2026-12-22T02:00:00+01:00', demand: 1750, partial: true },
        { time: '2026-12-22T03:00:00+01:00', demand: 25000 },
      ]);
    });

    test('marks an hour that has just ended as partial until its last measurement arrives', async () => {
      setSystemTime(new Date('2026-12-25T11:02:00+01:00'));
      respondWith(bodyWith('2037', steadyHour('2026-12-25T10', '+01:00', 25000, 11)));

      const result = await getDemand({
        period: { start: '2026-12-25', end: '2026-12-25' },
        granularity: 'hour',
      });

      expect(result.structuredContent).toMatchObject({
        current: { time: '2026-12-25T10:50:00+01:00', power: 25000 },
        points: [{ time: '2026-12-25T10:00:00+01:00', demand: 22917, partial: true }],
        missingHours: [
          { firstHour: '2026-12-25T00:00:00+01:00', lastHour: '2026-12-25T09:00:00+01:00' },
          { firstHour: '2026-12-25T11:00:00+01:00', lastHour: '2026-12-25T23:00:00+01:00' },
        ],
      });
    });

    test('leaves the hours with some measurements missing out of the lowest demand', async () => {
      respondWith(
        bodyWith('2037', {
          ...steadyHour('2026-12-22T09', '+01:00', 30000),
          ...steadyHour('2026-12-22T10', '+01:00', 29000, 7),
        }),
      );

      const result = await getDemand({
        period: { start: '2026-12-22', end: '2026-12-22' },
        granularity: 'hour',
      });

      expect(result.structuredContent).toMatchObject({
        min: { time: '2026-12-22T09:00:00+01:00', demand: 30000 },
      });
    });

    test('lists a whole day with no data as missing, apart from the hours of the days around it', async () => {
      respondWith(
        bodyWith('2037', {
          ...steadyHour('2026-12-20T22', '+01:00', 24000),
          ...steadyHour('2026-12-22T01', '+01:00', 23000),
        }),
      );

      const result = await getDemand({
        period: { start: '2026-12-20', end: '2026-12-24' },
        granularity: 'hour',
      });

      expect(result.structuredContent).toMatchObject({
        missing: [
          { start: '2026-12-21', end: '2026-12-21' },
          { start: '2026-12-23', end: '2026-12-24' },
        ],
        missingHours: [
          { firstHour: '2026-12-20T00:00:00+01:00', lastHour: '2026-12-20T21:00:00+01:00' },
          { firstHour: '2026-12-20T23:00:00+01:00', lastHour: '2026-12-20T23:00:00+01:00' },
          { firstHour: '2026-12-22T00:00:00+01:00', lastHour: '2026-12-22T00:00:00+01:00' },
          { firstHour: '2026-12-22T02:00:00+01:00', lastHour: '2026-12-22T23:00:00+01:00' },
        ],
      });
    });

    test('gives the first of the hours that tie for the highest and the lowest demand', async () => {
      respondWith(
        bodyWith('2037', {
          ...steadyHour('2026-12-22T00', '+01:00', 24000),
          ...steadyHour('2026-12-22T03', '+01:00', 21000),
          ...steadyHour('2026-12-22T04', '+01:00', 21000),
          ...steadyHour('2026-12-22T20', '+01:00', 41000),
          ...steadyHour('2026-12-22T21', '+01:00', 41000),
        }),
      );

      const result = await getDemand({
        period: { start: '2026-12-22', end: '2026-12-22' },
        granularity: 'hour',
      });

      expect(result.structuredContent).toMatchObject({
        max: { time: '2026-12-22T20:00:00+01:00', demand: 41000 },
        min: { time: '2026-12-22T03:00:00+01:00', demand: 21000 },
      });
    });

    test('gives no highest or lowest demand when only the hour in progress has data', async () => {
      setSystemTime(new Date('2026-12-25T00:12:00+01:00'));
      respondWith(bodyWith('2037', steadyHour('2026-12-25T00', '+01:00', 24000, 2)));

      const result = await getDemand({
        period: { start: '2026-12-25', end: '2026-12-25' },
        granularity: 'hour',
      });

      expect(result.structuredContent).toMatchObject({
        total: 4000,
        points: [{ time: '2026-12-25T00:00:00+01:00', demand: 4000, partial: true }],
      });
      expect(JSON.parse(textOf(result))).not.toHaveProperty('max');
      expect(JSON.parse(textOf(result))).not.toHaveProperty('min');
    });

    test('marks the hour in progress as partial, and gives no highest or lowest demand, although it already has its 12 measurements', async () => {
      setSystemTime(new Date('2026-12-25T10:57:00+01:00'));
      respondWith(bodyWith('2037', steadyHour('2026-12-25T10', '+01:00', 25000)));

      const result = await getDemand({
        period: { start: '2026-12-25', end: '2026-12-25' },
        granularity: 'hour',
      });

      expect(result.structuredContent).toHaveProperty('points', [
        { time: '2026-12-25T10:00:00+01:00', demand: 25000, partial: true },
      ]);
      expect(JSON.parse(textOf(result))).not.toHaveProperty('max');
      expect(JSON.parse(textOf(result))).not.toHaveProperty('min');
    });

    test.each(['spain', 'canary_islands'])(
      'says that REData is not available when it fails for %s',
      async (region) => {
        spyOn(globalThis, 'fetch').mockResolvedValueOnce(
          new Response('<html>Error</html>', { status: 503 }),
        );

        const result = await getDemand({
          region,
          period: { start: '2026-12-22', end: '2026-12-22' },
          granularity: 'hour',
        });

        expect(result.isError).toBe(true);
        expect(textOf(result)).toBe(
          'The data source (REData) is not available right now, or is blocking the requests because it got too many. The request is valid: wait two minutes before trying again.',
        );
      },
    );

    test.each([
      ['the period ends before today', '2026-12-22'],
      ['today has no measurements yet', '2026-12-23'],
    ])('leaves out the demand right now when %s', async (_case, end) => {
      setSystemTime(new Date('2026-12-23T00:02:00+01:00'));
      respondWith(bodyWith('2037', steadyHour('2026-12-22T23', '+01:00', 24000)));

      const result = await getDemand({
        period: { start: '2026-12-22', end },
        granularity: 'hour',
      });

      expect(result.isError).toBeFalsy();
      expect(JSON.parse(textOf(result))).not.toHaveProperty('current');
    });

    test('says that the figures of Spain are real-time measurements, whatever the days', async () => {
      respondWith(
        bodyWith('2037', {
          ...steadyHour('2025-12-10T12', '+01:00', 31000),
          ...steadyHour('2025-12-11T12', '+01:00', 35000),
        }),
      );

      const result = await getDemand({
        period: { start: '2025-12-10', end: '2025-12-11' },
        granularity: 'hour',
      });

      expect(result.structuredContent).toMatchObject({
        basis: 'real_time',
        total: 66000,
        points: [
          { time: '2025-12-10T12:00:00+01:00', demand: 31000 },
          { time: '2025-12-11T12:00:00+01:00', demand: 35000 },
        ],
      });
    });

    test.each([
      [
        'spain',
        '2019-01-01',
        '2019-01-07',
        bodyWith('2037', steadyHour('2019-01-01T00', '+01:00', 24000)),
      ],
      [
        'canary_islands',
        '2011-01-01',
        '2011-01-07',
        bodyWith('10297', { '2011-01-01T00:00:00.000+01:00': 870.25 }),
      ],
    ])('accepts 7 days of %s from %s', async (region, start, end, body) => {
      respondWith(body);

      const result = await getDemand({ region, period: { start, end }, granularity: 'hour' });

      expect(result.structuredContent).toMatchObject({ region, period: { start, end } });
    });

    describe('for the regions other than Spain', () => {
      const lastUpdate = '2026-12-23T11:38:05.000+01:00';

      beforeEach(() => {
        setSystemTime(new Date('2026-12-25T11:12:00+01:00'));
      });

      test('marks the hours of a day updated before it ended as partial, and leaves them out of the highest and the lowest', async () => {
        respondToEveryRequestWith(
          bodyWith(
            '10297',
            {
              '2026-12-22T00:00:00.000+01:00': 870.25,
              '2026-12-22T01:00:00.000+01:00': 810.125,
              '2026-12-22T23:00:00.000+01:00': 960.5,
              '2026-12-23T00:00:00.000+01:00': 780.25,
              '2026-12-23T23:00:00.000+01:00': 990.5,
            },
            lastUpdate,
          ),
        );

        const result = await getDemand({
          region: 'canary_islands',
          period: { start: '2026-12-22', end: '2026-12-25' },
          granularity: 'hour',
        });

        expect(JSON.parse(textOf(result))).toEqual({
          region: 'canary_islands',
          period: { start: '2026-12-22', end: '2026-12-25' },
          granularity: 'hour',
          basis: 'metered',
          unit: 'MWh',
          total: 4411.625,
          max: { time: '2026-12-22T23:00:00+01:00', demand: 960.5 },
          min: { time: '2026-12-22T01:00:00+01:00', demand: 810.125 },
          points: [
            { time: '2026-12-22T00:00:00+01:00', demand: 870.25 },
            { time: '2026-12-22T01:00:00+01:00', demand: 810.125 },
            { time: '2026-12-22T23:00:00+01:00', demand: 960.5 },
            { time: '2026-12-23T00:00:00+01:00', demand: 780.25, partial: true },
            { time: '2026-12-23T23:00:00+01:00', demand: 990.5, partial: true },
          ],
          missing: [{ start: '2026-12-24', end: '2026-12-25' }],
          missingHours: [
            { firstHour: '2026-12-22T02:00:00+01:00', lastHour: '2026-12-22T22:00:00+01:00' },
            { firstHour: '2026-12-23T01:00:00+01:00', lastHour: '2026-12-23T22:00:00+01:00' },
          ],
        });
      });

      test('marks only today as partial when REData does not say when it was updated', async () => {
        respondToEveryRequestWith(
          bodyWith('10297', {
            '2026-12-24T23:00:00.000+01:00': 950.5,
            '2026-12-25T00:00:00.000+01:00': 880.25,
          }),
        );

        const result = await getDemand({
          region: 'melilla',
          period: { start: '2026-12-24', end: '2026-12-25' },
          granularity: 'hour',
        });

        expect(result.structuredContent).toHaveProperty('points', [
          { time: '2026-12-24T23:00:00+01:00', demand: 950.5 },
          { time: '2026-12-25T00:00:00+01:00', demand: 880.25, partial: true },
        ]);
      });

      test('marks only today as partial when the last update that REData gives is not a date', async () => {
        respondToEveryRequestWith(
          bodyWith(
            '10297',
            {
              '2026-12-24T23:00:00.000+01:00': 950.5,
              '2026-12-25T00:00:00.000+01:00': 880.25,
            },
            '30.019',
          ),
        );

        const result = await getDemand({
          region: 'melilla',
          period: { start: '2026-12-24', end: '2026-12-25' },
          granularity: 'hour',
        });

        expect(result.structuredContent).toHaveProperty('points', [
          { time: '2026-12-24T23:00:00+01:00', demand: 950.5 },
          { time: '2026-12-25T00:00:00+01:00', demand: 880.25, partial: true },
        ]);
      });

      test('checks each month against its own update', async () => {
        setSystemTime(new Date('2026-12-04T10:00:00+01:00'));
        respondByStart({
          'demanda/evolucion from 2026-11-30': bodyWith(
            '10297',
            { '2026-11-30T12:00:00.000+01:00': 950.5 },
            '2026-12-01T11:38:05.000+01:00',
          ),
          'demanda/evolucion from 2026-12-01': bodyWith(
            '10297',
            { '2026-12-01T12:00:00.000+01:00': 940.5, '2026-12-02T12:00:00.000+01:00': 930.5 },
            '2026-12-02T11:38:05.000+01:00',
          ),
        });

        const result = await getDemand({
          region: 'balearic_islands',
          period: { start: '2026-11-30', end: '2026-12-02' },
          granularity: 'hour',
        });

        expect(result.structuredContent).toHaveProperty('points', [
          { time: '2026-11-30T12:00:00+01:00', demand: 950.5 },
          { time: '2026-12-01T12:00:00+01:00', demand: 940.5 },
          { time: '2026-12-02T12:00:00+01:00', demand: 930.5, partial: true },
        ]);
      });

      test('gives the last day with data, and says that only Spain has today', async () => {
        respondToEveryRequestWith(
          bodyWith(
            '10297',
            {
              '2026-12-22T23:00:00.000+01:00': 960.5,
              '2026-12-23T23:00:00.000+01:00': 950.5,
            },
            lastUpdate,
          ),
        );

        const error = await getDemand({
          region: 'mainland',
          period: { start: '2026-12-25', end: '2026-12-25' },
          granularity: 'hour',
        });
        const answer = await getDemand({
          region: 'mainland',
          period: { start: '2026-12-23', end: '2026-12-23' },
          granularity: 'hour',
        });

        expect(error.isError).toBe(true);
        expect(textOf(error)).toBe(
          'There is no demand data by hour for "mainland" from 2026-12-25 to 2026-12-25 yet. By hour, the demand of today is only available for "spain". That of the other regions is published a few days late, and the last day with data is 2026-12-23. Use an earlier period, such as 2026-12-23 to 2026-12-23.',
        );
        expect(answer.structuredContent).toMatchObject({
          points: [{ time: '2026-12-23T23:00:00+01:00', demand: 950.5 }],
        });
      });

      test('says since when there is nothing when no recent day is published', async () => {
        spyOn(globalThis, 'fetch')
          .mockResolvedValueOnce(errorWith(502, noData))
          .mockResolvedValueOnce(errorWith(502, noData));

        const result = await getDemand({
          region: 'ceuta',
          period: { start: '2026-12-24', end: '2026-12-25' },
          granularity: 'hour',
        });

        expect(result.isError).toBe(true);
        expect(textOf(result)).toContain(
          'there is none since 2026-12-05. Use an earlier period, such as 2026-12-04 to 2026-12-04.',
        );
      });

      test('does not say that an old period with no data is still to be published', async () => {
        const fetch = spyOn(globalThis, 'fetch').mockResolvedValueOnce(errorWith(502, noData));

        const result = await getDemand({
          region: 'melilla',
          period: { start: '2015-03-10', end: '2015-03-11' },
          granularity: 'hour',
        });

        expect(result.isError).toBe(true);
        expect(textOf(result)).toBe(
          'There is no demand data by hour for "melilla" from 2015-03-10 to 2015-03-11. Use other dates.',
        );
        expect(fetch).toHaveBeenCalledTimes(1);
      });
    });

    describe('without calling REData', () => {
      test('rejects a community, and says which regions have hourly data', async () => {
        const result = await getDemand({
          region: 'catalonia',
          period: { start: '2026-12-22', end: '2026-12-22' },
          granularity: 'hour',
        });

        expect(result.isError).toBe(true);
        expect(textOf(result)).toBe(
          'There is no hourly data for autonomous communities such as "catalonia". Use granularity "month" or "year", or one of these regions: spain, mainland, canary_islands, balearic_islands, ceuta, melilla.',
        );
      });

      test.each(['spain', 'ceuta'])('rejects 8 days of %s', async (region) => {
        const result = await getDemand({
          region,
          period: { start: '2026-12-15', end: '2026-12-22' },
          granularity: 'hour',
        });

        expect(result.isError).toBe(true);
        expect(textOf(result)).toBe(
          'The period has 8 days, and the limit with granularity "hour" is 7. Use a shorter period, granularity "day", or split it into several calls.',
        );
      });

      test('does not offer the days of a period over the limit by day either', async () => {
        const result = await getDemand({
          period: { start: '2024-01-01', end: '2025-01-01' },
          granularity: 'hour',
        });

        expect(result.isError).toBe(true);
        expect(textOf(result)).toBe(
          'The period has 367 days, and the limit with granularity "hour" is 7. Use a shorter period, or split it into several calls.',
        );
      });

      test.each([
        ['spain', '2018-12-31', '2019-01-01'],
        ['mainland', '2010-12-31', '2011-01-01'],
        ['canary_islands', '2010-12-31', '2011-01-01'],
        ['balearic_islands', '2010-12-31', '2011-01-01'],
        ['ceuta', '2010-12-31', '2011-01-01'],
        ['melilla', '2010-12-31', '2011-01-01'],
      ])('rejects %s before its first data', async (region, start, firstDay) => {
        const result = await getDemand({
          region,
          period: { start, end: firstDay },
          granularity: 'hour',
        });

        expect(result.isError).toBe(true);
        expect(textOf(result)).toBe(
          `Demand for "${region}" with granularity "hour" starts on ${firstDay}. Use that date or a later one as "start".`,
        );
      });
    });

    describe('when REData has no data', () => {
      test('says that the measurements of today take a few minutes, just after midnight', async () => {
        setSystemTime(new Date('2026-12-25T00:02:00+01:00'));
        spyOn(globalThis, 'fetch').mockResolvedValueOnce(errorWith(502, noData));

        const result = await getDemand({
          period: { start: '2026-12-25', end: '2026-12-25' },
          granularity: 'hour',
        });

        expect(result.isError).toBe(true);
        expect(textOf(result)).toBe(
          'There is no demand data for "spain" on 2026-12-25 yet. By hour, it appears a few minutes after it happens. Try again in a few minutes, or use earlier dates.',
        );
      });

      test('says so for a period of Spain still to come', async () => {
        spyOn(globalThis, 'fetch').mockResolvedValueOnce(errorWith(502, noData));

        const result = await getDemand({
          period: { start: '2026-12-24', end: '2026-12-25' },
          granularity: 'hour',
        });

        expect(result.isError).toBe(true);
        expect(textOf(result)).toBe(
          'There is no demand data for "spain" from 2026-12-24 to 2026-12-25. Use earlier dates.',
        );
      });
    });
  });

  test('tells the LLM when to use it and how to fill it in', async () => {
    expect(await findTool()).toMatchObject({
      description:
        'How much electricity is being consumed in Spain right now, and how much was consumed in Spain, or in one part of it, over a period: the total, and its evolution by hour, day, month or year. Use it for questions about electricity demand or consumption, including today, the current month or the current year so far. For the demand right now, how today is going, or the hours with the highest and lowest demand of a day, use granularity "hour"; the demand right now is only available for "spain", with today in the period. For totals of whole days or longer, use "day", "month" or "year": by hour, the figures for Spain are real-time measurements, which are not comparable with the metered ones. By day, month and year, the figures of Spain and its electricity systems reach today or a couple of days ago, so the last days may have no data yet. Only compare answers with the same "basis". To compare autonomous communities or rank regions, use get_region_comparison, which has them all in one call. To compare regions over time, or with "spain" or "mainland", call this tool once for each. This tool is for amounts, in MWh: for how much demand went up or down, in %, and why, use get_demand_change. For how much was generated and with which technologies, use get_generation. For why it does not match generation, use get_storage. For the electricity imported from or exported to other countries, use get_exchanges. For the electricity lost in the transmission grid, use get_transmission_losses. For all-time records, or the highest peak of a month, a winter or a year, use get_peaks. For how much is expected to be consumed in the next hours, or whether more or less is being consumed than expected, use get_demand_forecast.',
      inputSchema: {
        required: ['period', 'granularity'],
        properties: {
          region: {
            default: 'spain',
            description:
              'Part of Spain. "spain", the default, is the whole country, with data by hour, day, month and year, and the only one with the hours of today. "mainland", "canary_islands", "balearic_islands", "ceuta" and "melilla" have the same, but their hours are published a few days late. By day, month and year, the data of all of them reaches today or a couple of days ago. The rest are autonomous communities: data by month and year only, whole about six months late and "partial" until then.',
          },
          period: {
            description:
              'Range of days, in Madrid time. With granularity "month" or "year" it must cover whole months or years, and the current one can end today. First day by hour: 2019-01-01 for "spain" and 2011-01-01 for the rest. By day: 2011-01-01. By month and year: 1990-01-01 for "mainland", 2006-01-01 for "canary_islands" and "balearic_islands", 2007-01-01 for "spain", "ceuta" and "melilla", and 2011-01-01 for the autonomous communities. Limits: 7 days with granularity "hour", 366 days, 24 months or 5 years.',
            required: ['start', 'end'],
            properties: {
              start: { description: 'First day, as YYYY-MM-DD.' },
              end: { description: 'Last day, included, as YYYY-MM-DD.' },
            },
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
        basis: {
          enum: ['metered', 'real_time'],
          description:
            'What the figures measure. "metered": electricity taken from the grid, once metered. "real_time": real-time measurements, which are not comparable with "metered". Only compare figures with the same basis.',
        },
        unit: { description: 'Unit of "total" and "demand".' },
        current: {
          description:
            'Demand right now: the last real-time measurement of today. Only for "spain", with granularity "hour" and today in the period.',
          properties: {
            time: { description: 'Moment of the measurement, in ISO 8601 with the Madrid offset.' },
            power: {
              description:
                'Power being consumed at that moment. It is a rate, not an amount of energy such as "demand".',
            },
            unit: { description: 'Unit of "power".' },
          },
        },
        total: {
          description:
            'Electricity consumed in all the points together. It does not include what is in "missing" or "missingHours".',
        },
        max: {
          description:
            'Hour of the period with the highest demand, without those that are partial. The first one if several tie. Only with granularity "hour".',
          properties: {
            time: { description: 'Start of the hour, in ISO 8601 with the Madrid offset.' },
            demand: { description: 'Electricity consumed in that hour.' },
          },
        },
        min: {
          description:
            'Hour of the period with the lowest demand, without those that are partial. The first one if several tie. Only with granularity "hour".',
          properties: {
            time: { description: 'Start of the hour, in ISO 8601 with the Madrid offset.' },
            demand: { description: 'Electricity consumed in that hour.' },
          },
        },
        points: {
          description: 'Demand over time, in order. A point with no data is left out.',
          items: {
            properties: {
              time: { description: 'Start of the point, in ISO 8601 with the Madrid offset.' },
              demand: { description: 'Electricity consumed in the point.' },
              partial: {
                description:
                  'Present when the point does not have all its data, such as the hour in progress, the current month or the last months of an autonomous community. Its demand, and the total, only cover the data there is.',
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
            'Runs of hours with no data, including those of today still to come. The days with no data at all are in "missing" instead. Only with granularity "hour", and empty when nothing is missing.',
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

  test('marks the current month as partial, and not the finished ones', async () => {
    respondByStart({
      'demanda/evolucion from 2026-11-01': bodyWith('10297', {
        '2026-11-01T00:00:00.000+01:00': 21034971.344,
        '2026-12-01T00:00:00.000+01:00': 17532234.323,
      }),
    });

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
    respondToEveryRequestWith(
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

  test('marks a day that was not over at the last update as partial', async () => {
    setSystemTime(new Date('2026-12-25T12:00:00+01:00'));
    respondToEveryRequestWith(
      bodyWith(
        '10297',
        {
          '2026-12-22T00:00:00.000+01:00': 728510.8,
          '2026-12-23T00:00:00.000+01:00': 712946.2,
        },
        '2026-12-23T11:38:05.000+01:00',
      ),
    );

    const result = await getDemand({
      region: 'mainland',
      period: { start: '2026-12-22', end: '2026-12-25' },
      granularity: 'day',
    });

    expect(result.structuredContent).toHaveProperty('points', [
      { time: '2026-12-22T00:00:00+01:00', demand: 728510.8 },
      { time: '2026-12-23T00:00:00+01:00', demand: 712946.2, partial: true },
    ]);
  });

  test.each([
    ['lacks its last day', '2026-11-29', '2026-12-01T11:38:05.000+01:00', { partial: true }],
    [
      'was last updated on its last day',
      '2026-11-30',
      '2026-11-30T11:38:05.000+01:00',
      { partial: true },
    ],
    ['has all its days', '2026-11-30', '2026-12-01T11:38:05.000+01:00', {}],
  ])(
    'tells whether the month just finished is partial when it %s',
    async (_case, lastDay, lastUpdate, mark) => {
      setSystemTime(new Date('2026-12-02T12:00:00+01:00'));
      respondByStart({
        'demanda/evolucion from 2026-10-01': bodyWith('10297', {
          '2026-10-01T00:00:00.000+02:00': 20812654.476,
          '2026-11-01T00:00:00.000+01:00': 21034971.344,
        }),
        'demanda/evolucion from 2026-11-22': dailyDemand('2026-11-22', lastDay, lastUpdate),
      });

      const result = await getDemand({
        period: { start: '2026-10-01', end: '2026-11-30' },
        granularity: 'month',
      });

      expect(result.structuredContent).toHaveProperty('points', [
        { time: '2026-10-01T00:00:00+02:00', demand: 20812654.476 },
        { time: '2026-11-01T00:00:00+01:00', demand: 21034971.344, ...mark },
      ]);
    },
  );

  test('marks the year just finished as partial while it lacks its last day', async () => {
    setSystemTime(new Date('2027-01-02T12:00:00+01:00'));
    respondByStart({
      'demanda/evolucion from 2026-01-01': bodyWith('10297', {
        '2026-01-01T00:00:00.000+01:00': 251000000.5,
      }),
      'demanda/evolucion from 2026-12-23': dailyDemand(
        '2026-12-23',
        '2026-12-30',
        '2027-01-01T11:38:05.000+01:00',
      ),
    });

    const result = await getDemand({
      period: { start: '2026-01-01', end: '2026-12-31' },
      granularity: 'year',
    });

    expect(result.structuredContent).toHaveProperty('points', [
      { time: '2026-01-01T00:00:00+01:00', demand: 251000000.5, partial: true },
    ]);
  });

  test('takes the current day from Madrid when it is still the day before in UTC', async () => {
    setSystemTime(new Date('2026-12-23T00:30:00+01:00'));
    respondToEveryRequestWith(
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
    respondByStart({
      'demanda/evolucion from 2025-01-01': bodyWith('10297', {
        '2025-01-01T00:00:00.000+01:00': 256000000.5,
      }),
      'demanda/evolucion from 2026-01-01': bodyWith('10297', {
        '2026-01-01T00:00:00.000+01:00': 251000000.5,
      }),
    });

    const result = await getDemand({
      period: { start: '2025-01-01', end: '2026-12-31' },
      granularity: 'year',
    });

    expect(result.structuredContent).toHaveProperty('points', [
      { time: '2025-01-01T00:00:00+01:00', demand: 256000000.5 },
      { time: '2026-01-01T00:00:00+01:00', demand: 251000000.5, partial: true },
    ]);
  });

  describe('for an autonomous community', () => {
    test('gives every month with data, and marks those with no exchanges yet as partial', async () => {
      respondByStart({
        'balance/balance-electrico': balanceWithExchangesUntil('2026-06'),
        'demanda/evolucion': bodyWith('10339', {
          '2026-05-01T00:00:00.000+02:00': 2125711.84,
          '2026-06-01T00:00:00.000+02:00': 2497961.625,
          '2026-07-01T00:00:00.000+02:00': 123119.802,
          '2026-08-01T00:00:00.000+02:00': 109028.623,
        }),
      });

      const result = await getDemand({
        region: 'madrid',
        period: { start: '2026-05-01', end: '2026-12-31' },
        granularity: 'month',
      });

      expect(result.structuredContent).toEqual({
        region: 'madrid',
        period: { start: '2026-05-01', end: '2026-12-31' },
        granularity: 'month',
        basis: 'metered',
        unit: 'MWh',
        total: 4855821.89,
        points: [
          { time: '2026-05-01T00:00:00+02:00', demand: 2125711.84 },
          { time: '2026-06-01T00:00:00+02:00', demand: 2497961.625 },
          { time: '2026-07-01T00:00:00+02:00', demand: 123119.802, partial: true },
          { time: '2026-08-01T00:00:00+02:00', demand: 109028.623, partial: true },
        ],
        missing: [{ start: '2026-09-01', end: '2026-12-31' }],
      });
    });

    test('gives each year as REData does, and marks the current one as partial', async () => {
      respondByStart({
        'balance/balance-electrico': balanceWithExchangesUntil('2026-06'),
        'demanda/evolucion from 2025-01-01': bodyWith('10339', {
          '2025-01-01T00:00:00.000+01:00': 13735387.829,
        }),
        'demanda/evolucion from 2026-01-01': bodyWith('10339', {
          '2026-01-01T00:00:00.000+01:00': 8771368.908,
        }),
      });

      const result = await getDemand({
        region: 'galicia',
        period: { start: '2025-01-01', end: '2026-12-31' },
        granularity: 'year',
      });

      expect(result.structuredContent).toMatchObject({ total: 22506756.737, missing: [] });
      expect(result.structuredContent).toHaveProperty('points', [
        { time: '2025-01-01T00:00:00+01:00', demand: 13735387.829 },
        { time: '2026-01-01T00:00:00+01:00', demand: 8771368.908, partial: true },
      ]);
    });

    test('marks a month without exchanges as partial, and not the later ones that have them', async () => {
      respondByStart({
        'balance/balance-electrico': balanceWithExchangesIn(
          (month) => month <= '2026-06' && month !== '2026-04',
        ),
        'demanda/evolucion': bodyWith('10339', {
          '2026-03-01T00:00:00.000+01:00': 2347054.052,
          '2026-04-01T00:00:00.000+02:00': 107196.92,
          '2026-05-01T00:00:00.000+02:00': 2125711.84,
        }),
      });

      const result = await getDemand({
        region: 'madrid',
        period: { start: '2026-03-01', end: '2026-05-31' },
        granularity: 'month',
      });

      expect(result.structuredContent).toHaveProperty('points', [
        { time: '2026-03-01T00:00:00+01:00', demand: 2347054.052 },
        { time: '2026-04-01T00:00:00+02:00', demand: 107196.92, partial: true },
        { time: '2026-05-01T00:00:00+02:00', demand: 2125711.84 },
      ]);
    });

    test('marks the current month as partial, although it already has exchanges', async () => {
      respondByStart({
        'balance/balance-electrico': balanceWithExchangesUntil('2026-12'),
        'demanda/evolucion': bodyWith('10339', {
          '2026-11-01T00:00:00.000+01:00': 2388421.5,
          '2026-12-01T00:00:00.000+01:00': 1904377.25,
        }),
      });

      const result = await getDemand({
        region: 'madrid',
        period: { start: '2026-11-01', end: '2026-12-31' },
        granularity: 'month',
      });

      expect(result.structuredContent).toHaveProperty('points', [
        { time: '2026-11-01T00:00:00+01:00', demand: 2388421.5 },
        { time: '2026-12-01T00:00:00+01:00', demand: 1904377.25, partial: true },
      ]);
    });
  });

  test('lists a gap in the middle apart from the days still to come', async () => {
    respondToEveryRequestWith(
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
    respondByStart({
      [`demanda/evolucion from ${start}`]: bodyWith('10297', {
        [`${start}T00:00:00.000+01:00`]: 17532234.323,
      }),
    });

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
      respondByStart({ 'demanda/evolucion from 2026-01-01': currentYear });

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
      respondByStart({});

      const result = await getDemand({
        period: { start: '2024-01-01', end: '2025-12-31' },
        granularity: 'year',
      });

      expect(result.isError).toBe(true);
      expect(textOf(result)).toBe(
        'There is no demand data for "spain" from 2024-01-01 to 2025-12-31. Use earlier dates.',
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
        'The data source (REData) is not available right now, or is blocking the requests because it got too many. The request is valid: wait two minutes before trying again.',
      );
    });
  });

  describe('for the last year of a community', () => {
    const years = {
      'demanda/evolucion from 2024-01-01': bodyWith('10339', {
        '2024-01-01T00:00:00.000+01:00': 27000000.5,
      }),
      'demanda/evolucion from 2025-01-01': bodyWith('10339', {
        '2025-01-01T00:00:00.000+01:00': 18000000.5,
      }),
    };

    const query = {
      region: 'madrid',
      period: { start: '2024-01-01', end: '2025-12-31' },
      granularity: 'year',
    };

    test('marks it as partial when some of its months have no exchanges yet', async () => {
      setSystemTime(new Date('2026-02-10T12:00:00+01:00'));

      respondByStart({
        ...years,
        'balance/balance-electrico': balanceWithExchangesUntil('2025-08'),
      });

      const result = await getDemand(query);

      expect(result.structuredContent).toMatchObject({ total: 45000001, missing: [] });
      expect(result.structuredContent).toHaveProperty('points', [
        { time: '2024-01-01T00:00:00+01:00', demand: 27000000.5 },
        { time: '2025-01-01T00:00:00+01:00', demand: 18000000.5, partial: true },
      ]);
    });

    test('does not mark it when its 12 months have exchanges', async () => {
      respondByStart({
        ...years,
        'balance/balance-electrico': balanceWithExchangesUntil('2025-12'),
      });

      const result = await getDemand(query);

      expect(result.structuredContent).toMatchObject({ missing: [] });
      expect(result.structuredContent).toHaveProperty('points', [
        { time: '2024-01-01T00:00:00+01:00', demand: 27000000.5 },
        { time: '2025-01-01T00:00:00+01:00', demand: 18000000.5 },
      ]);
    });

    test.each([
      [
        'a community by month without last year',
        '10339',
        { ...query, period: { start: '2023-07-01', end: '2024-06-30' }, granularity: 'month' },
      ],
      [
        'a community by year without last year',
        '10339',
        { ...query, period: { start: '2023-01-01', end: '2024-12-31' } },
      ],
      ['Spain by year', '10297', { ...query, region: 'spain' }],
    ])('asks only for the demand for %s', async (_case, id, args) => {
      const fetch = respondToEveryRequestWith(
        bodyWith(id, { '2024-01-01T00:00:00.000+01:00': 2700000.5 }),
      );

      const result = await getDemand(args);

      expect(result.isError).toBeFalsy();
      expect(widgetsOf(fetch)).toEqual(new Set(['demanda/evolucion']));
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

    test('rejects a date in another format', async () => {
      const result = await getDemand({
        period: { start: '2023-03-01', end: '31/03/2023' },
        granularity: 'day',
      });

      expect(result.isError).toBe(true);
      expect(textOf(result)).toContain('period.end: Invalid ISO date');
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
        'The period cuts a year. With granularity "year" it must cover whole years: use 2022-01-01 to 2024-12-31.',
      );
    });

    test.each([
      [
        'offers the exact days of a cut period of 366',
        '2024-06-30',
        'use 2023-01-01 to 2024-12-31, or granularity "day" for the exact days.',
      ],
      [
        'does not offer the exact days of a cut period of 367, over the limit by day',
        '2024-07-01',
        'use 2023-01-01 to 2024-12-31.',
      ],
    ])('%s', async (_behavior, end, advice) => {
      const result = await getDemand({
        period: { start: '2023-07-01', end },
        granularity: 'year',
      });

      expect(result.isError).toBe(true);
      expect(textOf(result)).toBe(
        `The period cuts a year. With granularity "year" it must cover whole years: ${advice}`,
      );
    });

    test('does not offer the exact days of a cut period before the first data by day', async () => {
      const result = await getDemand({
        period: { start: '2010-06-01', end: '2010-12-31' },
        granularity: 'year',
      });

      expect(result.isError).toBe(true);
      expect(textOf(result)).toBe(
        'The period cuts a year. With granularity "year" it must cover whole years: use 2010-01-01 to 2010-12-31.',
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
        'The data source (REData) is not available right now, or is blocking the requests because it got too many. The request is valid: wait two minutes before trying again.',
      );
    });

    test('says that it is not available when the connection fails', async () => {
      spyOn(globalThis, 'fetch').mockRejectedValueOnce(new TypeError('fetch failed'));

      const result = await getDemand(query);

      expect(result.isError).toBe(true);
      expect(textOf(result)).toBe(
        'The data source (REData) is not available right now, or is blocking the requests because it got too many. The request is valid: wait two minutes before trying again.',
      );
    });

    test('says that it took too long after 55 seconds', async () => {
      const deadline = new AbortController();
      const timeout = spyOn(AbortSignal, 'timeout').mockReturnValueOnce(deadline.signal);

      spyOn(globalThis, 'fetch').mockImplementationOnce(
        Object.assign(
          async (_input: string | URL | Request, init?: RequestInit) => {
            deadline.abort(new DOMException('Timed out.', 'TimeoutError'));
            init?.signal?.throwIfAborted();

            return Response.json({ included: [] });
          },
          { preconnect: () => {} },
        ),
      );

      const result = await getDemand(query);

      expect(timeout).toHaveBeenCalledWith(55_000);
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

    test.each([
      ['a value that is not a number', { value: '30.019', datetime: '2024-01-01T00:00:00+01:00' }],
      ['a point whose time is not a date', { value: 22436951.25, datetime: '30.019' }],
    ])('does not accept %s', async (_case, point) => {
      spyOn(console, 'error').mockImplementation(() => {});
      respondWith({ included: [{ id: '10297', attributes: { values: [point] } }] });

      const result = await getDemand(query);

      expect(result.isError).toBe(true);
      expect(textOf(result)).toBe(
        'The data source (REData) gave an unexpected answer. The problem is not in the request, and changing it will not help.',
      );
    });

    test('gives all the requests for a community 55 seconds together', async () => {
      const { signal } = new AbortController();
      const timeout = spyOn(AbortSignal, 'timeout').mockReturnValue(signal);

      respondByStart({
        'balance/balance-electrico': balanceWithExchangesUntil('2026-06'),
        'demanda/evolucion': bodyWith('10339', {
          '2025-12-01T00:00:00.000+01:00': 2645118.75,
          '2026-01-01T00:00:00.000+01:00': 2867080.713,
        }),
      });

      const result = await getDemand({
        region: 'madrid',
        period: { start: '2025-12-01', end: '2026-01-31' },
        granularity: 'month',
      });

      expect(result.isError).toBeFalsy();
      expect(timeout.mock.calls).toEqual([[55_000]]);
    });

    test('fails when it cannot tell how far the demand of a community is published', async () => {
      spyOn(globalThis, 'fetch').mockResolvedValueOnce(
        new Response('<html>Error</html>', { status: 503 }),
      );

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
    test.each([
      ['in the past', '2024-01-01', '2024-01-31'],
      ['still to come', '2027-01-01', '2027-01-31'],
    ])('says so for a period of Spain %s', async (_case, start, end) => {
      respondByStart({});

      const result = await getDemand({ period: { start, end }, granularity: 'month' });

      expect(result.isError).toBe(true);
      expect(textOf(result)).toBe(
        `There is no demand data for "spain" from ${start} to ${end}. Use earlier dates.`,
      );
    });

    test('says that the data of a community may not be published yet', async () => {
      respondByStart({ 'balance/balance-electrico': balanceWithExchangesUntil('2026-06') });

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
      ['only days after the end', bodyWith('10297', { '2024-02-01T00:00:00.000+01:00': 700000 })],
    ])('says so when it answers with %s', async (_case, body) => {
      respondWith(body);

      const result = await getDemand({
        period: { start: '2024-01-30', end: '2024-01-31' },
        granularity: 'day',
      });

      expect(result.isError).toBe(true);
      expect(textOf(result)).toBe(
        'There is no demand data for "spain" from 2024-01-30 to 2024-01-31. Use earlier dates.',
      );
    });
  });
});
