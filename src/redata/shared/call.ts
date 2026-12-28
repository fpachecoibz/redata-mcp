import { AsyncLocalStorage } from 'node:async_hooks';

const callerTimeout = 60_000;

const marginToAnswerCaller = 5_000;

const timeout = callerTimeout - marginToAnswerCaller;

const signalOfCurrentCall = new AsyncLocalStorage<AbortSignal>();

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

    const signal = AbortSignal.any([
      end.signal,
      AbortSignal.timeout(timeout),
      ...(callerSignal ? [callerSignal] : []),
    ]);

    try {
      return await signalOfCurrentCall.run(signal, async () => answer(query));
    } finally {
      end.abort();
    }
  };

/**
 * Gets the signal that aborts the requests of the call in progress.
 *
 * @returns The signal.
 * @throws {Error} If there is no call in progress, which would leave the request without a deadline.
 */
export const getCallSignal = () => {
  const signal = signalOfCurrentCall.getStore();

  if (!signal) {
    throw new Error('Requests to REData go out within a call. Wrap the function with "asCall".');
  }

  return signal;
};
