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

import { getExchanges } from '../index.ts';

const respondWith = (exports: number, imports: number, datetime: string, balanceId = 'Francia') =>
  spyOn(globalThis, 'fetch').mockImplementation(
    Object.assign(
      async () =>
        Response.json({
          included: [
            { id: '10310', attributes: { values: [{ value: exports, datetime }] } },
            { id: '10309', attributes: { values: [{ value: imports, datetime }] } },
            {
              id: balanceId,
              attributes: { values: [{ value: exports + imports, datetime }] },
            },
          ],
        }),
      { preconnect: () => {} },
    ),
  );

const requestsOf = (fetch: ReturnType<typeof respondWith>) =>
  fetch.mock.calls.map(([input]) => {
    const { origin, pathname, searchParams } = new URL(
      input instanceof Request ? input.url : input,
    );

    return { url: origin + pathname, parameters: Object.fromEntries(searchParams) };
  });

const base = 'https://apidatos.ree.es/es/datos/intercambios';

describe('getExchanges', () => {
  beforeEach(() => {
    setSystemTime(new Date('2026-12-24T12:00:00+01:00'));
  });

  afterEach(() => {
    mock.restore();
    setSystemTime();
  });

  test.each([
    ['france', 'francia-frontera', 'Francia'],
    ['portugal', 'portugal-frontera', 'Portugal'],
    ['morocco', 'marruecos-frontera', 'Marruecos'],
    ['andorra', 'andorra-frontera', 'Andorra'],
  ] as const)(
    'asks for the border of %s, without a region, and reads its balance',
    async (country, widget, balanceId) => {
      const fetch = respondWith(-5, 8, '2024-01-01T00:00:00.000+01:00', balanceId);

      const { points } = await getExchanges({
        country,
        period: { start: '2024-01-01', end: '2024-02-29' },
        granularity: 'month',
      });

      expect(requestsOf(fetch)).toEqual([
        {
          url: `${base}/${widget}`,
          parameters: {
            start_date: '2024-01-01T00:00',
            end_date: '2024-02-29T23:59',
            time_trunc: 'month',
          },
        },
      ]);
      expect(points).toMatchObject([{ netImports: 3 }]);
    },
  );

  test('asks for the four borders when the country is "all"', async () => {
    const fetch = respondWith(-5, 8, '2024-01-01T00:00:00.000+01:00');

    await getExchanges({
      country: 'all',
      period: { start: '2024-01-01', end: '2024-12-31' },
      granularity: 'year',
    });

    expect(
      requestsOf(fetch)
        .map(({ url }) => url)
        .toSorted(),
    ).toEqual([
      `${base}/andorra-frontera`,
      `${base}/francia-frontera`,
      `${base}/marruecos-frontera`,
      `${base}/portugal-frontera`,
    ]);
  });

  test.each([
    ['the current month', 'month', '2026-12-01', '2026-12-24'],
    ['the current year', 'year', '2026-01-01', '2026-12-24'],
    ['a month that ended less than 60 days ago', 'month', '2026-10-01', '2026-10-31'],
  ] as const)(
    'asks for the last 60 days, to know how far they are published, with %s',
    async (_case, granularity, start, end) => {
      const fetch = respondWith(-5, 8, `${start}T00:00:00.000+01:00`);

      await getExchanges({ country: 'france', period: { start, end }, granularity });

      expect(requestsOf(fetch)).toContainEqual({
        url: `${base}/frontera-fisicos`,
        parameters: {
          start_date: '2026-10-25T00:00',
          end_date: '2026-12-24T23:59',
          time_trunc: 'day',
        },
      });
    },
  );

  test.each([
    ['recent days', 'day', '2026-12-01', '2026-12-24'],
    ['a month that ended more than 60 days ago', 'month', '2026-09-01', '2026-09-30'],
  ] as const)(
    'does not ask how far they are published with %s',
    async (_case, granularity, start, end) => {
      const fetch = respondWith(-5, 8, `${start}T00:00:00.000+01:00`);

      await getExchanges({ country: 'france', period: { start, end }, granularity });

      expect(requestsOf(fetch).map(({ url }) => url)).not.toContain(`${base}/frontera-fisicos`);
    },
  );

  test('sends all the requests at once, without waiting for any answer', async () => {
    const { promise: held, resolve: release } = Promise.withResolvers<void>();

    const fetch = spyOn(globalThis, 'fetch').mockImplementation(
      Object.assign(
        async () => {
          await held;

          return Response.json({ included: [] });
        },
        { preconnect: () => {} },
      ),
    );

    const answer = getExchanges({
      country: 'all',
      period: { start: '2026-12-01', end: '2026-12-24' },
      granularity: 'month',
    });
    const requestsBeforeAnyAnswer = fetch.mock.calls.length;

    release();

    await expect(answer).rejects.toThrow('there is none since 2026-10-25');
    expect(fetch).toHaveBeenCalledTimes(requestsBeforeAnyAnswer);
  });

  test('returns exports as a positive number', async () => {
    respondWith(-434909.499, 914786.953, '2023-10-01T00:00:00.000+02:00');

    const { total, points } = await getExchanges({
      country: 'france',
      period: { start: '2023-10-01', end: '2023-10-31' },
      granularity: 'month',
    });

    const figures = { imports: 914786.953, exports: 434909.499, netImports: 479877.454 };

    expect(total).toEqual(figures);
    expect(points).toEqual([{ time: '2023-10-01T00:00:00+02:00', ...figures }]);
  });

  test('returns a day without exchanges as zeros, none of them negative', async () => {
    respondWith(0, 0, '2024-05-01T00:00:00.000+02:00', 'Marruecos');

    const { total, points } = await getExchanges({
      country: 'morocco',
      period: { start: '2024-05-01', end: '2024-05-01' },
      granularity: 'day',
    });

    const [point] = points;

    expect([total.imports, total.exports, total.netImports]).toEqual([0, 0, 0]);
    expect([point?.imports, point?.exports, point?.netImports]).toEqual([0, 0, 0]);
  });
});
