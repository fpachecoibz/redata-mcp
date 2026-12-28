import { getCall } from './call.ts';
import type { Call } from './call.ts';
import { findWait, sendInTurn } from './turns.ts';

/**
 * Tells that REData fails or blocks the requests.
 */
export const notAvailable =
  'The data source (REData) is not available right now, or is blocking the requests because it got too many. The request is valid: wait two minutes before trying again.';

const tookTooLong =
  'The data source (REData) took too long to answer. The request is valid: try again, or use a shorter period.';

const cancelled =
  'The call was cancelled before the data source (REData) answered. The request is valid: make it again if the data is still needed.';

const explainWait = (unanswered: number) => {
  const seconds = Math.max(1, Math.ceil(findWait(unanswered) / 1000));

  return `This call needs more requests than the data source (REData) can take right now. The request is valid: wait ${seconds} seconds and make the same call again. It will go on from the data it already has.`;
};

const isTimeout = (reason: unknown) =>
  reason instanceof DOMException && reason.name === 'TimeoutError';

const explainFailure = ({ signal, isStopped, unanswered }: Call) => {
  if (!signal.aborted) {
    return notAvailable;
  }

  if (!isTimeout(signal.reason)) {
    return cancelled;
  }

  return isStopped ? explainWait(unanswered) : tookTooLong;
};

/**
 * Answer of REData, before reading it.
 */
export type Answer = Readonly<{
  /**
   * HTTP status.
   */
  status: number;

  /**
   * Body, in JSON unless REData fails.
   */
  text: string;
}>;

const send = async (url: URL, call: Call): Promise<Answer> => {
  const { signal } = call;

  try {
    return await sendInTurn(signal, async () => {
      const response = await fetch(url, { signal });

      return { status: response.status, text: await response.text() };
    });
  } catch (error) {
    throw new Error(explainFailure(call), { cause: error });
  }
};

const sendAndRead = async <Result>(
  url: URL,
  read: (answer: Answer) => Result,
  call: Call,
): Promise<Result> => {
  const result = read(await send(url, call));

  call.unanswered -= 1;

  return result;
};

const timeToAnswer = 15_000;

const canBeAnsweredInTime = ({ deadline }: Call) => {
  const wait = findWait(1);

  return wait === 0 || performance.now() + wait + timeToAnswer <= deadline;
};

/**
 * Sends a request of the call in progress when it is its turn. If its turn would come too late for
 * the call, the request is not sent and the call stops: it sends no more, waits for the answers of
 * those it has, and fails.
 *
 * @param url - What to request.
 * @param read - Reads the answer.
 * @returns What it reads.
 * @throws {Error} If REData fails, or it does not answer before the deadline of the call, or the call
 * stops.
 */
export const sendWithinCall = async <Result>(
  url: URL,
  read: (answer: Answer) => Result,
): Promise<Result> => {
  const call = getCall();

  call.unanswered += 1;
  call.isStopped ||= !canBeAnsweredInTime(call);

  if (call.isStopped) {
    await Promise.all(call.requests);

    throw new Error(explainWait(call.unanswered));
  }

  const request = sendAndRead(url, read, call);

  call.requests.push(request);

  return request;
};
