import type { McpServer } from '@modelcontextprotocol/server';

import { getStorage, storageSchema } from '../../redata/index.ts';
import { storageQuerySchema } from './storage-query.schema.ts';

/**
 * Registers the tool that answers how much electricity storage gave back to the grid and took from
 * it.
 *
 * @param server - Server that offers the tool.
 */
export const registerGetStorage = (server: McpServer) => {
  server.registerTool(
    'get_storage',
    {
      title: 'Electricity storage',
      description:
        'How much electricity storage gave back to the grid and took from it in Spain, or in one part of it, over a period: pumped hydro and batteries, the net consumption, and the evolution by day, month or year. Use it for questions about batteries, pumped storage or pumping, whether batteries are growing, or why generation does not match demand: "balance" has the generation, the net imports and the demand of the period, and demand = generation - total.netConsumed + netImports. What storage delivers is not new generation: it was generated before, and get_generation already counts it, so never add them. Do not work out an efficiency by dividing "delivered" by "consumed": some electricity is still stored. The figures of Spain and its electricity systems reach today or a couple of days ago, except those of batteries, which have data since 2023 and arrive about two weeks late: check "partial" and "missing", and to see whether they grow, compare whole months or the same months of each year. To compare the generation, the demand or the net imports of autonomous communities, or rank regions by them, use get_region_comparison, which has them all in one call. To compare the storage of several regions, or any figure over time or with "spain" or "mainland", call this tool once for each. For the generation mix, use get_generation; for demand alone, get_demand; for each country, get_exchanges; for the evolution of the link with the Balearic Islands, get_balearic_link; for the electricity lost in the transmission grid, get_transmission_losses. It does not cover installed power or capacity, hourly data, individual plants, forecasts or records.',
      inputSchema: storageQuerySchema,
      outputSchema: storageSchema,
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    async (query, { mcpReq }) => ({ structuredContent: await getStorage(query, mcpReq.signal) }),
  );
};
