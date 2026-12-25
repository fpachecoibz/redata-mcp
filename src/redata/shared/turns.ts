const maxRequestsAtOnce = 12;

let freeTurns = maxRequestsAtOnce;

const waiting = new Set<() => void>();

const waitForTurn = async (signal: AbortSignal) => {
  const { promise, resolve, reject } = Promise.withResolvers<void>();

  const leave = () => {
    waiting.delete(resolve);
    reject(signal.reason);
  };

  waiting.add(resolve);
  signal.addEventListener('abort', leave, { once: true });

  try {
    await promise;
  } finally {
    signal.removeEventListener('abort', leave);
  }
};

const passTurn = () => {
  const [next] = waiting;

  if (next) {
    waiting.delete(next);
    next();
  } else {
    freeTurns += 1;
  }
};

/**
 * Sends a request when it is its turn, because REData only takes a few at once from the whole process.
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

  if (freeTurns > 0) {
    freeTurns -= 1;
  } else {
    await waitForTurn(signal);
  }

  try {
    return await sendRequest();
  } finally {
    passTurn();
  }
};
