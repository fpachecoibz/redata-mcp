# redata-mcp

MCP server that answers questions about the Spanish electricity system with data from the REData API.

- Design questions: `docs/architecture.md`, and `docs/adrs/` for the reasons behind it.
- Facts about REData: the `redata-api` skill.

## Changing `src/`

1. Give the request to the `implementer` agent: the user's own words, and whatever they refer to in the conversation, such as a proposal they accepted. The agents see only what you send them.
2. Do what it reports as needed outside `src/`, then send it back to finish the code that was waiting for it.
3. Give the same request to the `reviewer` agent.
4. Send its findings back to the same `implementer`, except those outside `src/`, which are yours to fix. Repeat from step 2 until the verdict is `approved`. After two rounds, bring what is left to the user.

## Changing the `redata-api` skill

It is the manual of the API, for anyone who calls it: how to ask for each widget, what comes back, limits, errors and timing, as direct instructions. How this server uses the API goes in `src/`. What looks wrong in the data goes to the user, in the conversation.

## Public docs

`README.md`, `CONTRIBUTING.md` and `SECURITY.md` describe the project as it is now. Update them yourself, as part of every change that affects them, in `src/` or outside it:

- `README.md`: what the server answers, and how to install and use it. Every tool has its row in the Tools table, with the question it answers, and its section in Notes, with what its data covers, one fact per bullet: regions, detail, first date, delay, and what its figures measure. The `description` in `package.json` tells the same on npm, so they change together.
- `CONTRIBUTING.md`: setup, commands, guidelines, pull requests and releases.
- `SECURITY.md`: supported versions, and how to report a vulnerability.

A change is finished when everything the three say is still true, and whatever it adds for users or contributors is in them.
