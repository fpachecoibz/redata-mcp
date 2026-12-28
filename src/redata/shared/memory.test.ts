import {
  afterEach,
  beforeEach,
  describe,
  expect,
  jest,
  mock,
  setSystemTime,
  spyOn,
  test,
} from 'bun:test';

import { getPrices } from '../index.ts';
import { asCall } from './call.ts';
import { requestIndicators } from './request.ts';

const pricesOf = (day: string) =>
  ({ period: { start: day, end: day }, granularity: 'hour' }) as const;

const bodyWith = (day: string, value: number) => ({
  included: [
    { id: '600', attributes: { values: [{ value, datetime: `${day}T00:00:00.000+01:00` }] } },
  ],
});

const requestIndicatorsWithinACall = asCall(async (day: string) =>
  requestIndicators('mercados/precios-mercados-tiempo-real', pricesOf(day)),
);

const answerWith = (buildResponse: () => Response) =>
  spyOn(globalThis, 'fetch').mockImplementation(
    Object.assign(async () => buildResponse(), { preconnect: () => {} }),
  );

const answerWithFiller = (filler: string) =>
  spyOn(globalThis, 'fetch').mockImplementation(
    Object.assign(
      async (input: string | URL | Request) => {
        const { searchParams } = new URL(input instanceof Request ? input.url : input);
        const start = searchParams.get('start_date')?.slice(0, 10) ?? '';

        return Response.json({ ...bodyWith(start, 65.4), filler });
      },
      { preconnect: () => {} },
    ),
  );

const answerWithTenMillionCharacters = () => answerWithFiller(' '.repeat(10_000_000));

describe('an answer of REData', () => {
  beforeEach(() => {
    setSystemTime(new Date('2026-12-28T12:00:00+01:00'));
  });

  afterEach(() => {
    jest.useRealTimers();
    mock.restore();
    setSystemTime();
  });

  test('is given again without another request', async () => {
    const fetch = answerWith(() => Response.json(bodyWith('2024-01-15', 65.4)));

    const first = await getPrices(pricesOf('2024-01-15'));
    const second = await getPrices(pricesOf('2024-01-15'));

    expect(second).toMatchObject({ summary: { spot: { average: 65.4 } } });
    expect(second).toEqual(first);
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  test.each([
    ['one minute', 'tomorrow', '2026-12-29', '2026-12-28T12:01:00+01:00'],
    ['one minute', 'today', '2026-12-28', '2026-12-28T12:01:00+01:00'],
    ['ten minutes', 'yesterday', '2026-12-27', '2026-12-28T12:10:00+01:00'],
    ['ten minutes', 'the first day of last year', '2025-01-01', '2026-12-28T12:10:00+01:00'],
    ['one day', 'the last day of the year before', '2024-12-31', '2026-12-29T12:00:00+01:00'],
  ])('is remembered for %s when the period ends %s', async (_time, _end, end, expiry) => {
    const fetch = answerWith(() => Response.json(bodyWith(end, 65.4)));
    const start = new Date(Date.parse(end) - 86_400_000).toISOString().slice(0, 10);
    const query = { period: { start, end }, granularity: 'hour' } as const;

    await getPrices(query);
    fetch.mockClear();

    setSystemTime(new Date(Date.parse(expiry) - 1));
    await getPrices(query);

    const requestsBeforeExpiry = fetch.mock.calls.length;

    setSystemTime(new Date(expiry));
    await getPrices(query);

    expect(requestsBeforeExpiry).toBe(0);
    expect(fetch).toHaveBeenCalled();
  });

  test('is remembered too when it says that there is no data', async () => {
    const fetch = answerWith(() =>
      Response.json(
        { errors: [{ description: 'No hay datos para los filtros seleccionados.' }] },
        { status: 502 },
      ),
    );

    await expect(getPrices(pricesOf('2024-01-15'))).rejects.toThrow('There is no price data');
    await expect(getPrices(pricesOf('2024-01-15'))).rejects.toThrow('There is no price data');

    expect(fetch).toHaveBeenCalledTimes(1);
  });

  test.each([
    ['an error', () => new Response('<html>Error</html>', { status: 503 })],
    ['data of another shape', () => Response.json({ included: [{ id: '600' }] })],
  ])('is not remembered when it is %s', async (_case, buildResponse) => {
    spyOn(console, 'error').mockImplementation(() => {});
    answerWith(buildResponse);

    await expect(getPrices(pricesOf('2024-01-15'))).rejects.toThrow('The data source (REData)');

    answerWith(() => Response.json(bodyWith('2024-01-15', 65.4)));

    expect(await getPrices(pricesOf('2024-01-15'))).toMatchObject({
      summary: { spot: { average: 65.4 } },
    });
  });

  test('is the same for everyone, whatever the others do with theirs', async () => {
    answerWith(() => Response.json(bodyWith('2024-01-15', 65.4)));

    const first = await requestIndicatorsWithinACall('2024-01-15');

    Object.assign(first[0]?.points[0] ?? {}, { value: 0 });

    const second = await requestIndicatorsWithinACall('2024-01-15');

    expect(second[0]?.points[0]?.value).toBe(65.4);
  });

  test('is forgotten, starting with the oldest, when together they take too much memory', async () => {
    const fetch = answerWithTenMillionCharacters();
    const oldest = pricesOf('2024-01-15');
    const others = ['2024-01-16', '2024-01-17', '2024-01-18'].map((day) => pricesOf(day));

    await getPrices(oldest);
    await Promise.all(others.map(async (query) => getPrices(query)));
    fetch.mockClear();

    await Promise.all(others.map(async (query) => getPrices(query)));

    const requestsForTheOthers = fetch.mock.calls.length;

    await getPrices(oldest);

    expect(requestsForTheOthers).toBe(0);
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  test('is as old as the last time it was received', async () => {
    const fetch = answerWithTenMillionCharacters();
    const today = pricesOf('2026-12-28');

    await getPrices(today);
    await getPrices(pricesOf('2024-01-15'));
    await getPrices(pricesOf('2024-01-16'));
    setSystemTime(new Date('2026-12-28T12:01:00+01:00'));
    await getPrices(today);
    await getPrices(pricesOf('2024-01-17'));
    fetch.mockClear();

    await getPrices(today);

    expect(fetch).not.toHaveBeenCalled();
  });

  test('is not taken as that of a past day when it was asked for on the day itself', async () => {
    setSystemTime(new Date('2026-12-28T23:59:55+01:00'));

    const fetch = answerWith(() => {
      setSystemTime(new Date('2026-12-29T00:00:05+01:00'));

      return Response.json(bodyWith('2026-12-28', 65.4));
    });

    await getPrices(pricesOf('2026-12-28'));

    setSystemTime(new Date('2026-12-29T00:01:04+01:00'));
    await getPrices(pricesOf('2026-12-28'));

    const requestsWithinAMinuteOfTheAnswer = fetch.mock.calls.length;

    setSystemTime(new Date('2026-12-29T00:01:05+01:00'));
    await getPrices(pricesOf('2026-12-28'));

    expect(requestsWithinAMinuteOfTheAnswer).toBe(1);
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  test('is not given for longer when the clock of the system goes back', async () => {
    jest.useFakeTimers({ now: new Date('2026-12-28T12:00:00+01:00') });

    const fetch = answerWith(() => Response.json(bodyWith('2026-12-28', 65.4)));

    await getPrices(pricesOf('2026-12-28'));

    setSystemTime(new Date('2026-12-28T10:00:00+01:00'));
    jest.advanceTimersByTime(59_999);
    await getPrices(pricesOf('2026-12-28'));

    const requestsWithinAMinute = fetch.mock.calls.length;

    jest.advanceTimersByTime(1);
    await getPrices(pricesOf('2026-12-28'));

    expect(requestsWithinAMinute).toBe(1);
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  test('takes more memory when its characters take more than one byte', async () => {
    const fetch = answerWithFiller('€'.repeat(5_000_000));
    const days = ['2024-01-15', '2024-01-16', '2024-01-17'];

    await Promise.all(days.map(async (day) => getPrices(pricesOf(day))));
    fetch.mockClear();

    await getPrices(pricesOf('2024-01-15'));

    expect(fetch).toHaveBeenCalledTimes(1);
  });

  test('is not taken as that of a past day when it was received on the day itself', async () => {
    setSystemTime(new Date('2026-12-28T23:59:50+01:00'));

    const fetch = answerWith(() => Response.json(bodyWith('2026-12-28', 65.4)));

    await getPrices(pricesOf('2026-12-28'));

    fetch.mockImplementation(
      Object.assign(async () => Response.json(bodyWith('2026-12-28', 70.1)), {
        preconnect: () => {},
      }),
    );

    setSystemTime(new Date('2026-12-29T00:00:50+01:00'));

    expect(await getPrices(pricesOf('2026-12-28'))).toMatchObject({
      summary: { spot: { average: 70.1 } },
    });
  });
});
