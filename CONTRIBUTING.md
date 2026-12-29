# Contributing

Thanks for helping improve redata-mcp. By taking part, you agree to follow the [Code of Conduct](CODE_OF_CONDUCT.md).

For anything bigger than a small fix, [open an issue](https://github.com/fpachecoibz/redata-mcp/issues/new/choose) first so the approach can be agreed before you write code. Issues and pull requests can be in English or Spanish; code, commits and documents are in English. Report security problems as described in [SECURITY.md](SECURITY.md), not in a public issue.

## Setup

You need [Bun](https://bun.com/docs/installation) and [Node.js](https://nodejs.org), in the versions set in `.bun-version` and `.node-version`.

[Fork the repository](https://github.com/fpachecoibz/redata-mcp/fork), and clone your fork:

```sh
git clone https://github.com/<your-user>/redata-mcp.git
cd redata-mcp
bun install
```

`bun install` also sets up the Git hooks, which lint and format what you commit and check its message.

## Commands

| Command                  | What it does                                           |
| ------------------------ | ------------------------------------------------------ |
| `bun run inspect`        | Opens the server in the MCP Inspector                  |
| `bun run test`           | Runs the tests and checks coverage                     |
| `bun run typecheck`      | Checks the types                                       |
| `bun run lint:fix`       | Lints the code and fixes what it can                   |
| `bun run format`         | Formats the code                                       |
| `bun run build`          | Builds the published package in `dist/`                |
| `bun run pack:extension` | Packs the extension for Claude Desktop in `extension/` |

## Guidelines

- [Architecture](docs/architecture.md): how the code is organized and where each thing goes.
- [Conventions](docs/conventions.md): how the code is written.
- [Testing](docs/testing.md): what to test, and how.
- [Server instructions](INSTRUCTIONS.md): what the server tells the model that connects to it. Update them when a change affects when to use the tools, how to call them or how to read their answers.

## Adding or changing a tool

- **Find the data** in the [manual of the REData API](.claude/skills/redata-api/SKILL.md): what each endpoint has, how to ask for it, its limits and its errors.
- **Decide where it goes.** Each tool answers [one thing that a person wants to know](docs/adrs/0001-one-tool-per-intent.md). A question that shares it extends that tool, and one of its own gets a new tool.
- **Leave the figures as they are.** The server [passes on what REData publishes](docs/adrs/0002-pass-on-published-figures.md), even when it looks wrong. A change that corrects data is not accepted.
- **Update the documents** in the same pull request:
  - `README.md`: the row of the tool in the Tools table, and its section in Notes.
  - `INSTRUCTIONS.md`: what the server covers, and what changes for several tools.
  - `package.json` and `server.json`: their descriptions, when the server answers something new.

## Pull requests

1. Create a branch from `main`.
2. Make your change and cover it with tests.
3. Open a pull request and fill in the template.

CI has to pass before merging. It checks the title, the format, the lint rules, the types, the tests and their coverage, and that the package and the extension start.

Commits and pull request titles follow [Conventional Commits](https://www.conventionalcommits.org), for example `feat: add demand tool`. Pull requests are squash-merged, so the title becomes the commit on `main`.

## Releases

[release-please](https://github.com/googleapis/release-please) keeps a release pull request open with the next version and its changelog, based on the commits on `main`:

- `fix` raises the patch version.
- `feat` raises the minor version.
- `!` after the type, as in `feat!: rename the period parameter`, marks a breaking change. It raises the minor version before 1.0, and the major version after it.

Merging that pull request creates the tag and the GitHub release, attaches the extension for Claude Desktop to it, and stages the package on npm. A maintainer then approves it on npm to make it public.

Once a day, a workflow publishes the latest version on npm to the [MCP Registry](https://registry.modelcontextprotocol.io), with the details in `server.json`. To publish it without waiting, run the `MCP Registry` workflow from the Actions tab.
