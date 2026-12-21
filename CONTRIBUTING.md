# Contributing

Thanks for helping improve redata-mcp. By taking part, you agree to follow the [Code of Conduct](CODE_OF_CONDUCT.md).

For anything bigger than a small fix, open an issue first so the approach can be agreed before you write code. Report security problems as described in [SECURITY.md](SECURITY.md), not in a public issue.

## Setup

You need [Bun](https://bun.com/docs/installation) and [Node.js](https://nodejs.org), in the versions set in `.bun-version` and `.node-version`.

```sh
git clone https://github.com/fpachecoibz/redata-mcp.git
cd redata-mcp
bun install
```

`bun install` also sets up the Git hooks.

## Commands

| Command             | What it does                            |
| ------------------- | --------------------------------------- |
| `bun run inspect`   | Opens the server in the MCP Inspector   |
| `bun run test`      | Runs the tests                          |
| `bun run typecheck` | Checks the types                        |
| `bun run lint:fix`  | Lints the code and fixes what it can    |
| `bun run format`    | Formats the code                        |
| `bun run build`     | Builds the published package in `dist/` |

## Project layout

| Path            | Contents                               |
| --------------- | -------------------------------------- |
| `src/index.ts`  | Entry point, serves over stdio         |
| `src/server.ts` | Creates the server and registers tools |
| `src/tools/`    | MCP tools, one per file                |
| `src/redata/`   | REData API client, independent of MCP  |

## Guidelines

- The published package runs on Node.js. Do not use `Bun.*` or `bun:*` in `src/`, except in tests.
- stdout carries the MCP protocol. Log with `console.error`.
- Tests live next to the code as `*.test.ts` and do not call the real API.

## Pull requests

1. Fork the repository and create a branch from `main`.
2. Make your change and cover it with tests.
3. Open a pull request and fill in the template.

Commits and pull request titles follow [Conventional Commits](https://www.conventionalcommits.org), for example `feat: add demand tool`. Pull requests are squash-merged, so the title becomes the commit on `main`.
