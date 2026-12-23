# Testing

Tests use `bun:test`, live next to the code as `*.test.ts` and run offline.

## Test through the interface

Test what a caller can observe, so that a test survives any refactor that keeps the behavior.

| Module        | Test through                                                                                           | Assert on                                         |
| ------------- | ------------------------------------------------------------------------------------------------------ | ------------------------------------------------- |
| `src/tools/`  | An MCP `Client` connected in memory to `createServer()`, as in [server.test.ts](../src/server.test.ts) | `structuredContent`, or `isError` and its message |
| `src/redata/` | `src/redata/index.ts`                                                                                  | The requested URL, and the result or the error    |

Private helpers are covered through those interfaces. Give one its own test when it has many cases of its own, such as date arithmetic.

Each test checks one behavior and is named after it, in the words of the caller: `returns exports as a positive number`.

## What to replace

Only the network and the clock. Everything else runs for real, including the gateway in the tests of a tool.

**Tests never reach the real REData API.** `src/test-setup.ts` makes every request fail. Replace `fetch` with one response per expected request, and call `mock.restore()` after each test:

```ts
spyOn(globalThis, 'fetch').mockResolvedValueOnce(Response.json(body));
```

Use the smallest body that reproduces the case, with the shape documented in the `redata-api` skill. Keep it in the test, or in a `.json` file next to it when it gets in the way of reading.

When the result depends on today, fix the clock with `setSystemTime(date)` and restore it after the test with `setSystemTime()`.

## What to cover

- The answer to a typical request.
- Both directions of the gateway: the domain model in and the REData URL out; a REData body in and the domain model out.
- Each failure the LLM can recover from, with its message.
- Each REData quirk the code handles.

Write expected values as literals, worked out from the body and the domain model, not copied from what the code returns.

## Coverage

Every file needs at least 80% of its lines and functions covered. `bun run test` checks it; `bun test <file>` skips the check, for quick runs.

Read uncovered lines as a list of behaviors without a test. The report only lists files that a test loads, so check that new files appear in it. `src/index.ts` only starts the process, and stays out.
