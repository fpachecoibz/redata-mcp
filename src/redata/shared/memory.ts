import { sum } from './numbers.ts';
import { getLastYear, getToday } from './periods.ts';
import type { Answer } from './send.ts';

const minute = 60_000;

const day = 24 * 60 * minute;

/**
 * Moment on the two clocks of the process. That of the system can be moved back, and in some systems
 * the other one stops while the computer sleeps.
 */
type Moment = Readonly<{
  /**
   * Milliseconds since 1970, on the clock of the system.
   */
  system: number;

  /**
   * Milliseconds since the process started, on the clock that never goes back.
   */
  process: number;
}>;

/**
 * Answer that can be given again for a while.
 */
type RememberedAnswer = Readonly<{
  /**
   * HTTP status.
   */
  status: number;

  /**
   * Body, in UTF-8, whose size does not depend on how the engine keeps text. Whoever asks for it reads
   * it anew, so nobody can alter it for the others.
   */
  body: Uint8Array;

  /**
   * Milliseconds during which it is given.
   */
  lifetime: number;

  /**
   * When it was received.
   */
  receipt: Moment;
}>;

/**
 * Answers by the URL of the request, by the `fetch` that got them. The process has only one. Each test
 * replaces it, and so does not see the answers of the others.
 */
const answersByFetch = new WeakMap<typeof fetch, Map<string, RememberedAnswer>>();

const getMoment = (): Moment => ({ system: Date.now(), process: performance.now() });

const isFresh = ({ lifetime, receipt }: RememberedAnswer) => {
  const now = getMoment();
  const age = Math.max(now.system - receipt.system, now.process - receipt.process);

  return age < lifetime;
};

const bytesOfAMonthOfPrices = 300_000;

const mostMonthsOfPricesInACall = 60;

/**
 * Room for the bodies of the largest call twice, so that one that goes on in another call finds what
 * it has. They take 36 MB at most, whatever the time that the process is open.
 */
const maxBytes = 2 * mostMonthsOfPricesInACall * bytesOfAMonthOfPrices;

const countBytes = (url: string, { body }: RememberedAnswer) => url.length + body.byteLength;

const forgetOldest = (answers: Map<string, RememberedAnswer>) => {
  let bytes = sum([...answers].map(([url, remembered]) => countBytes(url, remembered)));

  for (const [url, remembered] of answers) {
    if (bytes <= maxBytes) {
      return;
    }

    answers.delete(url);
    bytes -= countBytes(url, remembered);
  }
};

/**
 * Finds how long the answer to a request that is made now can be given again: the less, the more
 * likely REData is to change it.
 *
 * @param lastDay - Last day of the period asked for, as YYYY-MM-DD.
 * @returns The milliseconds: one minute if the period is not over yet, ten if it ended this year or
 * the last one, and one day if it ended before.
 */
export const findLifetime = (lastDay: string) => {
  const today = getToday();

  if (lastDay >= today) {
    return minute;
  }

  return lastDay >= getLastYear(today).start ? 10 * minute : day;
};

/**
 * Finds the answer to a request that was made a short time ago.
 *
 * @param url - URL of the request.
 * @returns The answer, or nothing when it is not remembered or is too old.
 */
export const recall = (url: string): Answer | undefined => {
  const remembered = answersByFetch.get(fetch)?.get(url);

  return remembered && isFresh(remembered)
    ? { status: remembered.status, text: new TextDecoder().decode(remembered.body) }
    : undefined;
};

/**
 * Remembers an answer that has just arrived.
 *
 * @param url - URL of the request.
 * @param answer - Valid answer.
 * @param lifetime - Milliseconds from now during which it can be given again.
 */
export const remember = (url: string, answer: Answer, lifetime: number) => {
  const answers = answersByFetch.get(fetch) ?? new Map<string, RememberedAnswer>();

  answers.delete(url);
  answers.set(url, {
    status: answer.status,
    body: new TextEncoder().encode(answer.text),
    lifetime,
    receipt: getMoment(),
  });
  forgetOldest(answers);
  answersByFetch.set(fetch, answers);
};
