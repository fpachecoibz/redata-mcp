# redata-mcp

MCP server that answers questions about the Spanish electricity system with data from the REData API.

- Design questions: `docs/architecture.md`, and `docs/adrs/` for the reasons behind it.
- Facts about REData: the `redata-api` skill.

## Changing `src/`

1. Give the request to the `implementer` agent: the user's own words, and whatever they refer to in the conversation, such as a proposal they accepted. The agents see only what you send them.
2. Do what it reports as needed outside `src/`, then send it back to finish the code that was waiting for it.
3. Give the same request to the `reviewer` agent.
4. Send its findings back to the same `implementer`, except those outside `src/`, which are yours to fix. Repeat from step 2 until the verdict is `approved`. After two rounds, bring what is left to the user.
5. Update `INSTRUCTIONS.md` and the public docs, as the sections below say.

## Changing the `redata-api` skill

It is the manual of the API, for anyone who calls it: how to ask for each widget, what comes back, limits, errors and timing, as direct instructions. How this server uses the API goes in `src/`. What looks wrong in the data goes to the user, in the conversation.

## Server instructions

`INSTRUCTIONS.md` is what the server tells every model that connects to it, before it picks a tool. Update it yourself, as part of every change that affects it, in `src/` or outside it:

- First paragraph: when to use the server. It changes when a tool is added, removed or answers something else, and names the subject of every tool and what none of them covers.
- `Calls`: how to ask without being blocked. It changes with the requests that a call sends, the limits and timing of REData, and the errors that several tools share.
- `Answers`: how to read what comes back. It changes with the fields and the rules that several tools share, such as `partial`.

It holds what is true of several tools. What is about one goes in its description, in `src/`. Check every claim against the code of all the tools it covers: for the requests of a call, count those of the longest period that the tool accepts. Some clients cut it at 2,048 characters, and a test checks that it fits: to make room, tighten or remove the line that matters least.

## Public docs

`README.md`, `server.json`, `CONTRIBUTING.md` and `SECURITY.md` describe the project as it is now. Update them yourself, as part of every change that affects them, in `src/` or outside it:

- `README.md`: what the server answers, and how to install and use it. Every tool has its row in the Tools table, with the question it answers, and its section in Notes, with what its data covers, one fact per bullet: regions, detail, first date, delay, and what its figures measure. The `description` in `package.json` tells the same on npm, so they change together.
- `server.json`: the listing in the MCP Registry. Its `title` and `description` sum up `README.md` for someone choosing a server: the main subjects of the tools, in up to 100 characters each. Its `packages` tells clients how to start the server: transport, arguments and environment variables.
- `CONTRIBUTING.md`: setup, commands, guidelines, pull requests and releases.
- `SECURITY.md`: supported versions, and how to report a vulnerability.

A change is finished when everything that `INSTRUCTIONS.md` and the public docs say is still true, and whatever it adds for the connected model, users or contributors is in them.
