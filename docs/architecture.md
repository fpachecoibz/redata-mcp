# Architecture

redata-mcp is an MCP server that answers questions about the Spanish electricity system with data from the REData API.

```
MCP client ⇄ src/index.ts → src/server.ts → src/tools/ → src/redata/ → apidatos.ree.es
```

| Module          | Owns                                                                                                    |
| --------------- | ------------------------------------------------------------------------------------------------------- |
| `src/index.ts`  | The process: serves `createServer` over stdio                                                           |
| `src/server.ts` | `createServer`: builds the server, with `INSTRUCTIONS.md` as its instructions, and registers every tool |
| `src/tools/`    | The conversation with the LLM. One file per tool, one tool per user intent                              |
| `src/redata/`   | The gateway: the domain model, and its translation to and from REData. Knows nothing of MCP             |

Imports follow the arrows, in that direction only. Tools do not import each other.

## Areas

An **area** is a part of the electricity system that people ask about, such as demand, generation or exchanges. Each one has a folder in `src/tools/` and another in `src/redata/`, with the same name:

```
src/
├── tools/
│   ├── demand/
│   │   ├── get-demand.ts
│   │   └── get-demand.test.ts
│   └── generation/
└── redata/
    ├── demand/
    │   ├── demand.schema.ts
    │   ├── demand.ts
    │   └── demand.test.ts
    ├── generation/
    ├── shared/
    │   ├── region.schema.ts
    │   └── request.ts
    └── index.ts
```

- **A folder is an area**, except `shared/`. It holds everything that only that area uses, in as many files as it needs.
- **`shared/` holds what several areas of its layer use.** Code moves there when a second area needs it. Areas import from `shared/`, never from each other, and `shared/` imports from no area.
- **Names come from the domain model**, not from the REData category that holds the data: `exchanges`, not `intercambios`.

## Domain model

The server and the LLM share one model of the Spanish electricity system, in English and designed around what people ask. REData has its own: widgets, numeric codes, Spanish names and presentation data. **Only the gateway knows both, and it translates in both directions.**

For example, REData gives the exchange with France in October 2023 as three indicators to match up by code and by name, with exports in negative, no unit, and the numbers among titles, colors and percentages. In short:

```json
[
  { "id": "10310", "type": "Exportación", "values": [{ "value": -434909.499 }] },
  { "id": "10309", "type": "Importación", "values": [{ "value": 914786.953 }] },
  { "id": "Francia", "type": "saldo", "values": [{ "value": 479877.454 }] }
]
```

In the domain model it is one thing:

```json
{
  "country": "france",
  "period": { "start": "2023-10-01", "end": "2023-10-31" },
  "granularity": "month",
  "unit": "MWh",
  "points": [
    {
      "time": "2023-10-01T00:00:00+02:00",
      "imports": 914786.953,
      "exports": 434909.499,
      "netImports": 479877.454
    }
  ]
}
```

Every part of the model follows the same principles:

- **Shaped by the question.** Data that is read together is together, whatever widgets it comes from.
- **Meaning is in the names.** `exports` holds the energy exported, as a positive number.
- **Closed sets are enumerators**, such as `france`, `wind` or `canary_islands`.
- **Only the data.** Titles, colors, icons and cache details stay out.

These concepts have the same name and shape wherever they appear:

| Concept       | Meaning                                                                                                                              |
| ------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| `region`      | Part of Spain: `spain` for all of it, an electricity system such as `canary_islands`, or an autonomous community such as `andalusia` |
| `period`      | First and last day, both included, in Madrid time                                                                                    |
| `granularity` | Size of each point, such as `hour` or `month`                                                                                        |
| `unit`        | Unit of the values next to it                                                                                                        |
| `points`      | Values over time, in order. `time` is the start of the point, or the moment of a peak, in ISO 8601 with the Madrid offset            |
| `partial`     | `true` in a point or a total that lacks some of its data, and absent from the rest                                                   |
| `missing`     | Parts of the period with no data, each with what it lacks when that is not everything. Empty when nothing is missing                 |

## Gateway

`src/redata/index.ts` is the whole interface of the gateway, and everything else in the folder is private to it. It exports the domain model, as Zod schemas and their types, and the functions of each area, such as `getDemand` or `getExchanges`. Those functions take and return the domain model, and their errors speak its language too.

Everything that depends on how REData works stays behind that interface: widgets, codes, date limits, response shapes and error bodies.

What every area needs is written once, in `shared/`: splitting a period into requests, sending them at the pace that REData allows, and remembering their answers for a while. An area says what data it needs, and joins the answers into the domain model.

Translating a code takes its context. `wind` is `10291`, but `10333` for an autonomous community, and the same code can mean different things in different widgets.

## Published figures

**The gateway passes on the figures that REData publishes, as they come.** It gives them names, units, a sign, a fixed number of decimals and a shape, and can add to them: totals, averages, shares, and `partial` or `missing` for what is incomplete. What it adds never changes, drops or replaces a published figure, even one that looks wrong.

What the code knows about REData is its contract: widgets, codes, scopes, limits, response shapes, errors and timing. The only dates in it are the first day of a series, and no branch is for the data of one region or one period.

## Tools

Each tool has its own file, in the folder of its area. The file exports a function that registers the tool on the server it receives, with its name, its description, its input and output schemas, built from those of the domain model, and the calls to the gateway.

## Room to move

Four things hold the design together: imports go in one direction, REData stays inside the gateway, its figures go out as published, and each area stays in its folders. The rest is open. Split files, create modules and extend the domain model when the code is better for it. A module earns its place when deleting it would spread its complexity across its callers.

When something does not fit, take the simplest option that respects those four rules, and carry on.

The reasons behind the main decisions are in [adrs/](adrs/).
