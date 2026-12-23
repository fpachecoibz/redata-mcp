# redata-mcp

MCP server that answers questions about the Spanish electricity system with data from the REData API.

- Design questions: `docs/architecture.md`, and `docs/adrs/` for the reasons behind it.
- Facts about REData: the `redata-api` skill.

## Changing `src/`

1. Give the request to the `implementer` agent: the user's own words, and whatever they refer to in the conversation, such as a proposal they accepted. The agents see only what you send them.
2. Do what it reports as needed outside `src/`, then send it back to finish the code that was waiting for it.
3. Give the same request to the `reviewer` agent.
4. Send its findings back to the same `implementer`, except those outside `src/`, which are yours to fix. Repeat from step 2 until the verdict is `approved`. After two rounds, bring what is left to the user.
