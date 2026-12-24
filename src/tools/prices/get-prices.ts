import type { McpServer } from '@modelcontextprotocol/server';

import { getPrices, pricesSchema } from '../../redata/index.ts';
import { pricesQuerySchema } from './prices-query.schema.ts';

/**
 * Registers the tool that answers how much electricity costs.
 *
 * @param server - Server that offers the tool.
 */
export const registerGetPrices = (server: McpServer) => {
  server.registerTool(
    'get_prices',
    {
      description:
        'How much electricity costs in Spain: the PVPC, which is the regulated tariff that households can choose, and the spot market price, by hour or as daily averages. It gives the price right now, the average, and the cheapest and most expensive hour of the period. Use it for questions about electricity prices today, tomorrow or on past days. For the price now or the cheapest hours, ask for the day with granularity "hour"; for how prices have moved over a week or a month, use "day". To compare periods, call it once for each. Prices are in €/MWh: divide by 1000 for €/kWh. The PVPC includes tolls and charges, but not taxes or the fixed charge for contracted power. It does not cover monthly or yearly averages, the tariffs of the free market or the breakdown of the price.',
      inputSchema: pricesQuerySchema,
      outputSchema: pricesSchema,
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    async (query) => ({ structuredContent: await getPrices(query) }),
  );
};
