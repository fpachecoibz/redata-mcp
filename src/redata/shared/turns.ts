const maxRequestsAtOnce = 12;

const maxRequestsPerMinute = 50;

const minute = 60_000;

let onTheirWay = 0;

/**
 * When the last requests went out, in order, by the `fetch` that sent them. The process has only one.
 * Each test replaces it, and so does not wait for the requests of the others.
 */
const departuresByFetch = new WeakMap<typeof fetch, readonly number[]>();

const waiting = new Set<() => void>();

let nextRoom: ReturnType<typeof setTimeout> | undefined;

const getDepartures = () => departuresByFetch.get(fetch) ?? [];

const findNextDeparture = (departures: readonly number[], now: number) => {
  const oldestOfAFullMinute = departures.at(-maxRequestsPerMinute);

  return oldestOfAFullMinute === undefined ? now : Math.max(now, oldestOfAFullMinute + minute);
};

const takeTurn = () => {
  const now = performance.now();
  const departures = getDepartures();

  if (onTheirWay === maxRequestsAtOnce || findNextDeparture(departures, now) > now) {
    return false;
  }

  onTheirWay += 1;
  departuresByFetch.set(fetch, [...departures, now].slice(-maxRequestsPerMinute));

  return true;
};

const waitForRoomInTheMinute = () => {
  const now = performance.now();
  const wait = findNextDeparture(getDepartures(), now) - now;

  if (wait > 0) {
    nextRoom = setTimeout(letRequestsGo, Math.ceil(wait));
  }
};

const letRequestsGo = () => {
  clearTimeout(nextRoom);

  for (const go of waiting) {
    if (!takeTurn()) {
      waitForRoomInTheMinute();

      return;
    }

    waiting.delete(go);
    go();
  }
};

const waitForTurn = async (signal: AbortSignal) => {
  const { promise, resolve, reject } = Promise.withResolvers<void>();

  const leave = () => {
    waiting.delete(resolve);

    if (waiting.size === 0) {
      clearTimeout(nextRoom);
    }

    reject(signal.reason);
  };

  waiting.add(resolve);
  signal.addEventListener('abort', leave, { once: true });
  letRequestsGo();

  try {
    await promise;
  } finally {
    signal.removeEventListener('abort', leave);
  }
};

/**
 * Finds how long it is until several more requests can go out, behind those that are waiting.
 *
 * @param count - Requests to send. Those that do not fit in a minute are left out.
 * @returns The milliseconds until the last one goes out, 0 if there is room for all of them now.
 */
export const findWait = (count: number) => {
  const now = performance.now();
  const departures = [...getDepartures()];
  const toSend = waiting.size + Math.min(count, maxRequestsPerMinute);

  for (let sent = 0; sent < toSend; sent += 1) {
    departures.push(findNextDeparture(departures, now));
  }

  return (departures.at(-1) ?? now) - now;
};

/**
 * Sends a request when it is its turn, because REData only takes a few at once, and a few per minute,
 * from the whole process.
 *
 * @param signal - Signal that takes the request out of the queue.
 * @param sendRequest - Sends the request and reads its answer.
 * @returns What the request returns.
 * @throws {Error} If the signal aborts before its turn, or the request fails.
 */
export const sendInTurn = async <Answer>(
  signal: AbortSignal,
  sendRequest: () => Promise<Answer>,
): Promise<Answer> => {
  signal.throwIfAborted();

  if (waiting.size > 0 || !takeTurn()) {
    await waitForTurn(signal);
  }

  try {
    return await sendRequest();
  } finally {
    onTheirWay -= 1;
    letRequestsGo();
  }
};
