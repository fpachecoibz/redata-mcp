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

import { getStorage } from '../index.ts';

const indicator = (id: string, datetime: string, value: number) => ({
  id,
  attributes: { values: [{ value, datetime }] },
});

const group = (id: string, content: ReadonlyArray<ReturnType<typeof indicator>>) => ({
  id,
  attributes: { content },
});

const respondWith = (...included: ReadonlyArray<ReturnType<typeof group>>) =>
  spyOn(globalThis, 'fetch').mockImplementation(
    Object.assign(async () => Response.json({ included }), { preconnect: () => {} }),
  );

const requestsOf = (fetch: ReturnType<typeof respondWith>) =>
  fetch.mock.calls.map(([input]) => {
    const { origin, pathname, searchParams } = new URL(
      input instanceof Request ? input.url : input,
    );

    return { url: origin + pathname, parameters: Object.fromEntries(searchParams) };
  });

const rangesOf = (fetch: ReturnType<typeof respondWith>) =>
  requestsOf(fetch).map(
    ({ parameters }) =>
      `${parameters['time_trunc']} from ${parameters['start_date']} to ${parameters['end_date']}`,
  );

const url = 'https://apidatos.ree.es/es/datos/balance/balance-electrico';

describe('getStorage', () => {
  beforeEach(() => {
    setSystemTime(new Date('2026-12-25T12:00:00+01:00'));
  });

  afterEach(() => {
    mock.restore();
    setSystemTime();
  });

  test.each([
    ['spain', '10296', {}],
    [
      'canary_islands',
      '10296',
      { geo_trunc: 'electric_system', geo_limit: 'canarias', geo_ids: '8742' },
    ],
    ['galicia', '10338', { geo_trunc: 'electric_system', geo_limit: 'ccaa', geo_ids: '17' }],
  ] as const)('asks for the electricity balance of %s', async (region, generation, scope) => {
    const fetch = respondWith(
      group('Total', [indicator(generation, '2024-01-01T00:00:00.000+01:00', 5)]),
    );

    await getStorage({
      region,
      period: { start: '2024-01-01', end: '2024-02-29' },
      granularity: 'month',
    });

    expect(requestsOf(fetch)).toEqual([
      {
        url,
        parameters: {
          start_date: '2024-01-01T00:00',
          end_date: '2024-02-29T23:59',
          time_trunc: 'month',
          ...scope,
        },
      },
    ]);
  });

  test('asks for each year of five in its own request', async () => {
    const fetch = respondWith(
      group('Total', [indicator('10296', '2021-01-01T00:00:00.000+01:00', 5)]),
    );

    await getStorage({
      region: 'spain',
      period: { start: '2021-01-01', end: '2025-12-31' },
      granularity: 'year',
    });

    expect(rangesOf(fetch)).toEqual([
      'year from 2021-01-01T00:00 to 2021-12-31T23:59',
      'year from 2022-01-01T00:00 to 2022-12-31T23:59',
      'year from 2023-01-01T00:00 to 2023-12-31T23:59',
      'year from 2024-01-01T00:00 to 2024-12-31T23:59',
      'year from 2025-01-01T00:00 to 2025-12-31T23:59',
    ]);
  });

  test('splits 24 months at the start of each year', async () => {
    const fetch = respondWith(
      group('Total', [indicator('10296', '2023-07-01T00:00:00.000+02:00', 5)]),
    );

    await getStorage({
      region: 'spain',
      period: { start: '2023-07-01', end: '2025-06-30' },
      granularity: 'month',
    });

    expect(rangesOf(fetch)).toEqual([
      'month from 2023-07-01T00:00 to 2023-12-31T23:59',
      'month from 2024-01-01T00:00 to 2024-12-31T23:59',
      'month from 2025-01-01T00:00 to 2025-06-30T23:59',
    ]);
  });

  test.each([
    ['spain', 'day', '2026-10-26', '+02:00', ['day from 2026-10-26T00:00 to 2026-12-25T23:59']],
    ['spain', 'day', '2026-10-25', '+02:00', []],
    ['ceuta', 'day', '2026-10-26', '+02:00', ['day from 2026-10-26T00:00 to 2026-12-25T23:59']],
    [
      'galicia',
      'month',
      '2025-01-31',
      '+01:00',
      ['month from 2025-01-01T00:00 to 2026-12-25T23:59'],
    ],
    ['galicia', 'month', '2024-12-31', '+01:00', []],
  ] as const)(
    'asks how far the data of %s by %s is published only when the period can reach it: until %s',
    async (region, granularity, end, offsetOfStart, publicationRanges) => {
      const start = `${end.slice(0, 7)}-01`;
      const code = region === 'galicia' ? '10338' : '10296';
      const fetch = respondWith(
        group('Total', [indicator(code, `${start}T00:00:00.000${offsetOfStart}`, 5)]),
      );

      await getStorage({ region, period: { start, end }, granularity });

      expect(rangesOf(fetch)).toEqual([
        `${granularity} from ${start}T00:00 to ${end}T23:59`,
        ...publicationRanges,
      ]);
    },
  );

  test.each([
    ['spain', '10296', ['1445', '1472', '2180', '2181']],
    ['galicia', '10338', ['1694', '1721', '2182', '2183']],
  ] as const)(
    'reads what each technology of %s delivered and consumed, with the consumption as a positive number',
    async (region, generation, [pumpedOutput, pumpedInput, batteryOutput, batteryInput]) => {
      const datetime = '2024-01-01T00:00:00.000+01:00';

      respondWith(
        group('Total', [indicator(generation, datetime, 5000)]),
        group('Almacenamiento', [
          indicator(pumpedOutput, datetime, 300.5),
          indicator(pumpedInput, datetime, -500.75),
          indicator(batteryOutput, datetime, 20.25),
          indicator(batteryInput, datetime, -30.5),
        ]),
      );

      const { technologies } = await getStorage({
        region,
        period: { start: '2024-01-01', end: '2024-01-31' },
        granularity: 'month',
      });

      expect(technologies).toEqual({
        pumped_hydro: { delivered: 300.5, consumed: 500.75, netConsumed: 200.25 },
        batteries: { delivered: 20.25, consumed: 30.5, netConsumed: 10.25 },
      });
    },
  );
});
