import { afterEach, describe, expect, mock, spyOn, test } from 'bun:test';

import { getDemand, getPrices } from '../index.ts';

/**
 * Request that waits for the test to answer it.
 */
type HeldRequest = Readonly<{
  /**
   * Name of the widget asked for.
   */
  widget: string | undefined;

  /**
   * Signal that aborts the request.
   */
  signal: AbortSignal | null | undefined;

  /**
   * Answers the request.
   */
  answer: (response: Response) => void;
}>;

const holdRequests = () => {
  const requests: HeldRequest[] = [];

  spyOn(globalThis, 'fetch').mockImplementation(
    Object.assign(
      async (input: string | URL | Request, init?: RequestInit) => {
        const { pathname } = new URL(input instanceof Request ? input.url : input);
        const { promise, resolve, reject } = Promise.withResolvers<Response>();

        init?.signal?.addEventListener('abort', () => {
          reject(new DOMException('Aborted.', 'AbortError'));
        });

        requests.push({
          widget: pathname.split('/').at(-1),
          signal: init?.signal,
          answer: resolve,
        });

        return promise;
      },
      { preconnect: () => {} },
    ),
  );

  return requests;
};

const withoutData = () => Response.json({ included: [] });

const demandOfJanuary = () =>
  Response.json({
    included: [
      {
        id: '10297',
        attributes: {
          values: [{ value: 22431084.482, datetime: '2024-01-01T00:00:00.000+01:00' }],
        },
      },
    ],
  });

const failed = () => new Response('<html>Error</html>', { status: 503 });

const letRequestsGoOut = async () => Bun.sleep(0);

const pricesOfAYear = {
  period: { start: '2024-01-01', end: '2024-12-31' },
  granularity: 'month',
} as const;

const pricesOfTwoYears = {
  period: { start: '2023-01-01', end: '2024-12-31' },
  granularity: 'month',
} as const;

const demandOfAMonth = {
  region: 'spain',
  period: { start: '2024-01-01', end: '2024-01-31' },
  granularity: 'month',
} as const;

describe('the requests of a call', () => {
  afterEach(() => {
    mock.restore();
  });

  test('wait while the other calls have 12 on their way, and go out as soon as one ends', async () => {
    const requests = holdRequests();
    const prices = getPrices(pricesOfAYear);
    const demand = getDemand(demandOfAMonth);

    await letRequestsGoOut();

    const widgetsAtFirst = requests.map(({ widget }) => widget);

    requests[5]?.answer(withoutData());
    await letRequestsGoOut();

    const widgetsAfterOneAnswer = requests.map(({ widget }) => widget);

    for (const { answer } of requests) {
      answer(withoutData());
    }

    await Promise.allSettled([prices, demand]);

    const twelvePrices = Array.from({ length: 12 }, () => 'precios-mercados-tiempo-real');

    expect(widgetsAtFirst).toEqual(twelvePrices);
    expect(widgetsAfterOneAnswer).toEqual([...twelvePrices, 'evolucion']);
  });

  test('are cancelled when one fails, and make room for those of the other calls', async () => {
    const requests = holdRequests();
    const prices = getPrices(pricesOfTwoYears);

    await letRequestsGoOut();

    const demand = getDemand(demandOfAMonth);

    requests[5]?.answer(failed());

    await expect(prices).rejects.toThrow('is not available right now');
    await letRequestsGoOut();

    const widgets = requests.map(({ widget }) => widget);

    requests.at(-1)?.answer(demandOfJanuary());

    expect(widgets.slice(0, 12)).toEqual(
      Array.from({ length: 12 }, () => 'precios-mercados-tiempo-real'),
    );
    expect(widgets.slice(12)).toContain('evolucion');
    expect(widgets.length).toBeLessThanOrEqual(14);
    expect(await demand).toMatchObject({ total: 22431084.482 });
  });

  test('are never sent when the deadline of the call arrives while they wait for their turn', async () => {
    const deadline = new AbortController();
    const requests = holdRequests();

    const prices = getPrices(pricesOfAYear);

    spyOn(AbortSignal, 'timeout').mockReturnValueOnce(deadline.signal);

    const demand = getDemand(demandOfAMonth);

    await letRequestsGoOut();
    deadline.abort(new DOMException('Timed out.', 'TimeoutError'));

    await expect(demand).rejects.toThrow('took too long to answer');

    for (const { answer } of requests) {
      answer(withoutData());
    }

    await expect(prices).rejects.toThrow('There is no price data');

    expect(requests.map(({ widget }) => widget)).not.toContain('evolucion');
  });

  test('are aborted or never sent when the caller cancels, and make room for those of the other calls', async () => {
    const caller = new AbortController();
    const requests = holdRequests();
    const prices = getPrices(pricesOfTwoYears, caller.signal);

    await letRequestsGoOut();

    const demand = getDemand(demandOfAMonth);

    caller.abort();

    await expect(prices).rejects.toThrow('cancelled');
    await letRequestsGoOut();

    const sent = requests.map(({ widget, signal }) => ({ widget, isAborted: signal?.aborted }));

    requests.at(-1)?.answer(demandOfJanuary());

    expect(sent).toEqual([
      ...Array.from({ length: 12 }, () => ({
        widget: 'precios-mercados-tiempo-real',
        isAborted: true,
      })),
      { widget: 'evolucion', isAborted: false },
    ]);
    expect(await demand).toMatchObject({ total: 22431084.482 });
  });
});
