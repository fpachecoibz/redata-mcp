import { AsyncLocalStorage } from 'node:async_hooks';

const callerTimeout = 60_000;

const marginToAnswerCaller = 5_000;

const timeout = callerTimeout - marginToAnswerCaller;

/**
 * Call to a function of the gateway, and how far its requests have got.
 */
export type Call = {
  /**
   * Signal that aborts its requests.
   */
  readonly signal: AbortSignal;

  /**
   * Moment when the signal aborts them for taking too long, on the clock of `performance.now()`.
   */
  readonly deadline: number;

  /**
   * Requests that are sent or waiting for their turn, each with what it does with its answer.
   */
  readonly requests: Array<Promise<unknown>>;

  /**
   * Requests that have no answer yet, with those that are not sent.
   */
  unanswered: number;

  /**
   * Whether it sends no more requests, because one of them would not get its turn in time.
   */
  isStopped: boolean;
};

const currentCall = new AsyncLocalStorage<Call>();

/**
 * Makes the requests of a function of the gateway share one deadline, before its caller gives up, and
 * cancels those left as soon as the function ends, such as when one of them fails, or its caller
 * cancels the call.
 *
 * @param answer - Function that answers a query with requests to REData.
 * @returns The same function, to be called from outside the gateway, with an optional signal that
 * cancels the call.
 */
export const asCall =
  <Query, Answer>(answer: (query: Query) => Promise<Answer>) =>
  async (query: Query, callerSignal?: AbortSignal): Promise<Answer> => {
    const end = new AbortController();

    const call: Call = {
      signal: AbortSignal.any([
        end.signal,
        AbortSignal.timeout(timeout),
        ...(callerSignal ? [callerSignal] : []),
      ]),
      deadline: performance.now() + timeout,
      requests: [],
      unanswered: 0,
      isStopped: false,
    };

    try {
      return await currentCall.run(call, async () => answer(query));
    } finally {
      end.abort();
    }
  };

/**
 * Gets the call in progress, which the requests to REData belong to.
 *
 * @returns The call.
 * @throws {Error} If there is none, which would leave the request without a deadline.
 */
export const getCall = () => {
  const call = currentCall.getStore();

  if (!call) {
    throw new Error('Requests to REData go out within a call. Wrap the function with "asCall".');
  }

  return call;
};
