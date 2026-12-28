# Conventions

What the linter, the formatter and the compiler do not check.

## Code

- Everything is in English, including tool names, descriptions and error messages.
- stdout belongs to the MCP protocol. Send diagnostics to `console.error`.
- Export only what another module imports.
- Mark properties that are only read as `readonly`. `Readonly<>` does it for a whole type, but only at the first level.
- JSDoc is the only kind of comment. Code that needs explaining gets a clearer name or a function of its own.

## Schemas and types

Zod is the source of truth for data. Write the schema, and derive the type from it with `z.infer`:

```ts
/**
 * Range of days, in Madrid time.
 */
export const periodSchema = z.object({
  /**
   * First day, as YYYY-MM-DD.
   */
  start: z.iso.date().describe('First day, as YYYY-MM-DD.'),

  /**
   * Last day, included, as YYYY-MM-DD.
   */
  end: z.iso.date().describe('Last day, included, as YYYY-MM-DD.'),
});

/**
 * Range of days, in Madrid time.
 */
export type Period = Readonly<z.infer<typeof periodSchema>>;
```

- The schema is named after the type, in camelCase and with the `Schema` suffix.
- Each schema has its own file, whether it describes the domain model, the input of a tool or a REData response. The file is named after the schema, in kebab-case and with the `.schema.ts` suffix: `periodSchema` is in `period.schema.ts`. It holds the schema, its type and the schemas that only it uses. Functions go in other files, and a schema that a second file needs moves to its own.
- Fields are in camelCase. Enumerators are `z.enum` with values in snake_case, except units, which keep their symbol: `MWh`, `€/MWh`.
- Tables that translate enumerators are a `Record` with the enumerator as key, so that the compiler reports a missing entry.
- Parse what comes from outside, such as a REData response, with its schema.
- Write a type by hand when there is no data to validate, such as the type of a function.

## Requests to REData

A call takes as long as its slowest request, plus every wait between requests. The `redata-api` skill says how long each widget takes and how many requests can go out at once.

- **Send together what does not depend on an answer.** A request waits for another only when it cannot be written without it. Saving a request, or trimming a range that can be trimmed afterwards, is no reason to wait. One that only explains why there is no data goes out once it is known that there is none.
- **Split what is slow**, and only that. `requestIndicatorsInParts` decides the parts, and the answer is the same whatever they are.
- **One pace for the whole process.** REData limits the requests at once and per minute, and those of every call count together, because the LLM can call several tools at the same time. The next request goes out as soon as there is room for it, not when a whole group ends.
- **One deadline per call**, for all its requests and the time they wait for their turn. A call with a request that would not make it sends no more, waits for the answers on their way, and fails with the seconds to wait.
- **Valid answers are remembered for a while**, by URL. The same call made again goes on from them.
- **The first failure ends the call**, and cancels the requests it has left.

## JSDoc

Every export has JSDoc, and so does every type, exported or not, and each property of a type or a Zod schema. Use a multi-line block and one sentence that says what the thing is or does.

In a Zod schema, JSDoc and `.describe()` have different readers:

- **JSDoc** is for whoever writes code. `z.infer` carries it to the properties of the type.
- **`.describe()`** is for the LLM, which receives it in the schema of the tool. Add it to every field of the domain model and of the tool inputs and outputs.

## Tools

The project uses v2 of the MCP TypeScript SDK (`@modelcontextprotocol/server`), whose API differs from v1 (`@modelcontextprotocol/sdk`). Its [documentation index](https://ts.sdk.modelcontextprotocol.io/v2/llms.txt) links every page as Markdown.

- **Name:** `get_` and the intent, in snake_case: `get_demand`.
- **Description:** what the tool answers and when to choose it over the others, in the words of someone who has never heard of REData. About the data, it says what it covers: regions, detail, first date, delay and unit. What is true of several tools, such as how many calls to make, goes in `INSTRUCTIONS.md`, which the server sends to every client.
- **Output:** an `outputSchema`, and the result in `structuredContent`. The SDK adds the same JSON as text. Every result states what its data covers, such as the region or the country, the period and the unit.
- **Annotations:** `readOnlyHint: true` and `openWorldHint: true`.
- **Errors:** throw an `Error`, in the tool or in the gateway, whose message tells the LLM what went wrong and what to change, in terms of the domain model. The SDK turns it into a result with `isError: true`.
