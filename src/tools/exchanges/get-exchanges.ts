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
      title: 'Exchanges with other countries',
      description:
        'How much electricity Spain imports from and exports to France, Portugal, Morocco and Andorra over a period, and the net balance: the total, each country, each power line across the border, and the evolution by day, month or year. Use it for questions about electricity imports, exports, cross-border exchanges or interconnections, or how much Spain buys from or sells to another country. There are two kinds of figures. "physical", the default, is the electricity that crossed the border. It is published about two weeks late: "missing" says which days are not there yet. "scheduled" is the electricity that was agreed to be exchanged, mostly by buying and selling in the markets. It reaches today, whose figures can still change. They differ because electricity does not follow contracts: it spreads over all the lines, so what is bought from one country can cross another border. To compare both, make a call for each with the same days, up to the last one with physical figures. To compare countries, leave "country" out: one call gives them all. Each point has its own countries when there are 31 points or fewer; for a longer series of one country, ask for that country. To know which line carries the most, ask for a country with "line": "all"; for the evolution of a line, ask for that line. For the link between the mainland and the Balearic Islands, use get_balearic_link. It does not cover hourly data, the capacity of the interconnections or the value in euros.',
      inputSchema: exchangesQuerySchema,
      outputSchema: exchangesSchema,
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    async (query, { mcpReq }) => ({ structuredContent: await getExchanges(query, mcpReq.signal) }),
  );
};
