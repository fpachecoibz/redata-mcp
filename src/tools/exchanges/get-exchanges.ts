import type { McpServer } from '@modelcontextprotocol/server';

import { exchangesSchema, getExchanges } from '../../redata/index.ts';
import { exchangesQuerySchema } from './exchanges-query.schema.ts';

/**
 * Registers the tool that answers how much electricity Spain imported and exported.
 *
 * @param server - Server that offers the tool.
 */
export const registerGetExchanges = (server: McpServer) => {
  server.registerTool(
    'get_exchanges',
    {
      description:
        'How much electricity Spain imports from and exports to France, Portugal, Morocco and Andorra over a period, and the net balance: the total, each country, and the evolution by day, month or year. Use it for questions about electricity imports, exports, cross-border exchanges, or how much Spain buys from or sells to another country. To compare countries, leave "country" out: one call gives them all. Each point has its own countries when there are 31 points or fewer; for a longer series of one country, ask for that country. The figures are physical flows, the electricity that crossed the border, not commercial contracts. They are published about two weeks late: "missing" says which days are not there yet. It does not cover scheduled exchanges, each power line, the link with the Balearic Islands, hourly data or the value in euros.',
      inputSchema: exchangesQuerySchema,
      outputSchema: exchangesSchema,
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    async (query) => ({ structuredContent: await getExchanges(query) }),
  );
};
