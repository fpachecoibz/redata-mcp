import { afterEach, beforeEach, describe, expect, jest, mock, spyOn, test } from 'bun:test';

import { getPrices } from '../index.ts';
import { asCall } from './call.ts';
import { requestIndicators } from './request.ts';

/**
 * Request that went out.
 */
type SentRequest = Readonly<{
  /**
   * First day asked for, as YYYY-MM-DD.
   */
  start: string;

  /**
   * Seconds since the start of the test.
   */
  second: number;
}>;

const answerWithin = (milliseconds: number) => {
  const requests: SentRequest[] = [];

  spyOn(globalThis, 'fetch').mockImplementation(
    Object.assign(
      async (input: string | URL | Request, init?: RequestInit) => {
        const { searchParams } = new URL(input instanceof Request ? input.url : input);
        const start = searchParams.get('start_date')?.slice(0, 10) ?? '';
        const { promise, resolve, reject } = Promise.withResolvers<Response>();

        requests.push({ start, second: performance.now() / 1000 });

        init?.signal?.addEventListener('abort', () => {
          reject(new DOMException('Aborted.', 'AbortError'));
        });

        setTimeout(() => {
          const values = [{ value: 65.4, datetime: `${start}T00:00:00.000+01:00` }];

          resolve(Response.json({ included: [{ id: '600', attributes: { values } }] }));
        }, milliseconds);

        return promise;
      },
      { preconnect: () => {} },
    ),
  );

  return requests;
};

const pricesOf = (day: string) =>
  ({ period: { start: day, end: day }, granularity: 'hour' }) as const;

const pricesOfFiveYears = {
  period: { start: '2021-01-01', end: '2025-12-31' },
  granularity: 'year',
} as const;

const pricesOfAYear = {
  period: { start: '2025-01-01', end: '2025-12-31' },
  granularity: 'year',
} as const;

const sendRequests = async (count: number) =>
  Promise.all(
    Array.from({ length: count }, async (_, index) =>
      getPrices(pricesOf(new Date(Date.UTC(2015, 0, 1 + index)).toISOString().slice(0, 10))),
    ),
  );

const requestPrices = async (day: string) =>
  requestIndicators('mercados/precios-mercados-tiempo-real', pricesOf(day));

const requestInSteps = asCall(
  async ({
    first,
    afterFirst,
    other,
  }: Readonly<Record<'first' | 'afterFirst' | 'other', string>>) =>
    Promise.all([
      requestPrices(first).then(async () => requestPrices(afterFirst)),
      requestPrices(other),
    ]),
);

const pass = async (seconds: number) => jest.advanceTimersByTimeAsync(seconds * 1000);

describe('the requests of a minute', () => {
  beforeEach(() => {
    jest.useFakeTimers({ now: new Date('2026-12-28T12:00:00+01:00') });
  });

  afterEach(() => {
    jest.useRealTimers();
    mock.restore();
  });

  test('are 50 at most, and the next one goes out when the first is a minute old', async () => {
    const requests = answerWithin(0);
    const previous = sendRequests(50);

    await pass(30);
    await previous;

    const prices = getPrices(pricesOf('2024-01-15'));

    await pass(29.9);

    const sentBeforeAMinute = requests.length;

    await pass(1);

    expect(sentBeforeAMinute).toBe(50);
    expect(requests.at(-1)).toEqual({ start: '2024-01-15', second: 60 });
    expect(await prices).toMatchObject({ summary: { spot: { average: 65.4 } } });
  });

  test('that would not get their turn in time are not sent, and the call says how long to wait', async () => {
    const requests = answerWithin(1000);
    const prices = getPrices(pricesOfFiveYears);
    const failure = expect(prices).rejects.toThrow(
      new Error(
        'This call needs more requests than the data source (REData) can take right now. The request is valid: wait 55 seconds and make the same call again. It will go on from the data it already has.',
      ),
    );

    await pass(5);
    await failure;
    await pass(120);

    expect(requests).toHaveLength(50);
  });

  test('that a call left are the only ones it sends when it is made again after the wait', async () => {
    const requests = answerWithin(1000);
    const failure = expect(getPrices(pricesOfFiveYears)).rejects.toThrow('wait 55 seconds');

    await pass(5);
    await failure;
    await pass(55);

    const prices = getPrices(pricesOfFiveYears);

    await pass(1);

    const starts = requests.map(({ start }) => start);

    expect(await prices).toMatchObject({ summary: { spot: { average: 65.4 } } });
    expect(requests.slice(50).map(({ second }) => second)).toEqual(
      Array.from({ length: 10 }, () => 60),
    );
    expect(new Set(starts).size).toBe(60);
  });

  test('wait in order, and those of a call that is cancelled leave their place to the next', async () => {
    const requests = answerWithin(0);
    const user = new AbortController();

    await Promise.all([sendRequests(50), pass(30)]);

    const cancelled = getPrices(pricesOf('2024-01-15'), user.signal);
    const next = getPrices(pricesOf('2024-01-16'));
    const last = getPrices(pricesOf('2024-01-17'));

    await pass(10);
    user.abort();

    await expect(cancelled).rejects.toThrow('cancelled');
    await pass(21);
    await Promise.all([next, last]);

    expect(requests.slice(50)).toEqual([
      { start: '2024-01-16', second: 60 },
      { start: '2024-01-17', second: 60 },
    ]);
  });

  test('leave no timer behind, which would keep the process open, when the last one that waits is cancelled', async () => {
    answerWithin(0);

    const user = new AbortController();
    const other = new AbortController();

    await Promise.all([sendRequests(50), pass(25)]);
    jest.clearAllTimers();

    const cancelled = expect(getPrices(pricesOf('2024-01-15'), user.signal)).rejects.toThrow(
      'cancelled',
    );
    const lastCancelled = expect(getPrices(pricesOf('2024-01-16'), other.signal)).rejects.toThrow(
      'cancelled',
    );

    const timersWhileTheyWait = jest.getTimerCount();

    user.abort();
    await cancelled;

    const timersWhileOneWaits = jest.getTimerCount();

    other.abort();
    await lastCancelled;

    expect(timersWhileOneWaits).toBe(timersWhileTheyWait);
    expect(jest.getTimerCount()).toBe(timersWhileTheyWait - 1);
  });

  test('count those that failed or were aborted', async () => {
    const requests = answerWithin(1000);
    const user = new AbortController();
    const cancelled = expect(getPrices(pricesOfAYear, user.signal)).rejects.toThrow('cancelled');

    await pass(0.5);
    user.abort();
    await cancelled;

    spyOn(globalThis, 'fetch').mockResolvedValueOnce(new Response('', { status: 503 }));

    await expect(getPrices(pricesOf('2024-01-14'))).rejects.toThrow('is not available right now');
    await Promise.all([sendRequests(37), pass(30)]);

    const prices = getPrices(pricesOf('2024-01-15'));

    await pass(31);
    await prices;

    expect(requests.at(-1)).toEqual({ start: '2024-01-15', second: 60 });
  });

  test('do not wait for the next minute without time left for the answer', async () => {
    const requests = answerWithin(0);

    await Promise.all([sendRequests(50), pass(19.5)]);

    await expect(getPrices(pricesOf('2024-01-15'))).rejects.toThrow('wait 41 seconds');

    expect(requests).toHaveLength(50);
  });

  test('that wait for their turn make the wait of the next call longer', async () => {
    answerWithin(1000);

    await Promise.all([sendRequests(50), pass(20)]);

    const waiting = getPrices(pricesOfAYear);

    await expect(getPrices(pricesOf('2024-01-15'))).rejects.toThrow('wait 41 seconds');

    await pass(41);
    await waiting;
  });

  test('that do not fit in one make the call wait only for the first 50', async () => {
    answerWithin(0);

    await Promise.all([sendRequests(50), pass(10.5)]);

    await expect(getPrices(pricesOfFiveYears)).rejects.toThrow('wait 50 seconds');
  });

  test('do not get ahead of those that wait when they arrive just as there is room', async () => {
    const requests = answerWithin(0);
    const { promise: arrival, resolve: arrive } = Promise.withResolvers<unknown>();

    setTimeout(() => {
      arrive(getPrices(pricesOf('2024-01-16')));
    }, 60_000);

    await Promise.all([sendRequests(50), pass(30)]);

    const waiting = getPrices(pricesOf('2024-01-15'));

    await pass(31);
    await Promise.all([waiting, arrival]);

    expect(requests.slice(50)).toEqual([
      { start: '2024-01-15', second: 60 },
      { start: '2024-01-16', second: 60 },
    ]);
  });

  test('that depend on an answer are not sent once the call has some left', async () => {
    answerWithin(0);

    await Promise.all([sendRequests(49), pass(10)]);

    const requests = answerWithin(51_000);

    const failure = expect(
      requestInSteps({ first: '2024-01-15', afterFirst: '2024-01-16', other: '2024-01-17' }),
    ).rejects.toThrow('make the same call again');

    await pass(51);
    await failure;

    expect(requests.map(({ start }) => start)).toEqual(['2024-01-15']);
  });

  test('do not count the answers that are remembered', async () => {
    const requests = answerWithin(0);

    await Promise.all([sendRequests(49), pass(1)]);
    await sendRequests(49);

    const prices = getPrices(pricesOf('2024-01-15'));

    await pass(1);
    await prices;

    expect(requests.at(-1)).toEqual({ start: '2024-01-15', second: 1 });
  });

  test('that the call has on their way are aborted at once when it is cancelled while it waits to say how long', async () => {
    answerWithin(10_000);

    const user = new AbortController();
    const prices = getPrices(pricesOfFiveYears, user.signal);

    await pass(5);
    user.abort();

    await expect(prices).rejects.toThrow('cancelled');
  });

  test('that REData does not answer in time do not hide how long to wait for the rest', async () => {
    answerWithin(56_000);

    const failure = expect(getPrices(pricesOfFiveYears)).rejects.toThrow('wait 5 seconds');

    await pass(55);
    await failure;
  });

  test('that fail tell that the data source is not available, even if the call has some left', async () => {
    answerWithin(1000);
    spyOn(globalThis, 'fetch').mockResolvedValueOnce(new Response('', { status: 503 }));

    await expect(getPrices(pricesOfFiveYears)).rejects.toThrow('is not available right now');
  });
});
