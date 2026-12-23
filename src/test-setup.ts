/**
 * Preload that makes every request fail in tests, unless the test replaces `fetch`.
 *
 * It assigns `fetch` instead of spying on it, so that `mock.restore()` goes back to the block.
 */
globalThis.fetch = Object.assign(
  async (input: string | URL | Request) => {
    const url = input instanceof Request ? input.url : String(input);

    throw new Error(`Unexpected request to ${url}. Tests replace fetch with their own response.`);
  },
  { preconnect: () => {} },
);
