import type { McpServer } from '@modelcontextprotocol/server';

import { getTransmissionLosses, transmissionLossesSchema } from '../../redata/index.ts';
import { transmissionLossesQuerySchema } from './transmission-losses-query.schema.ts';

/**
 * Registers the tool that answers how much electricity is lost in the transmission grid.
 *
 * @param server - Server that offers the tool.
 */
export const registerGetTransmissionLosses = (server: McpServer) => {
  server.registerTool(
    'get_transmission_losses',
    {
      title: 'Transmission grid losses',
      description:
        'How much electricity is lost in the transmission grid of Spain, or of one part of it, on its way to consumers: the MWh, what percentage of the demand they are, and how they change by day, month or year. Use it for questions about grid losses or electricity lost in transport, whether more or less is lost than in other years, or in which month or on which day most was lost: "max" is the point with the most MWh lost, so for the month ask by month, and for the day ask by day. To compare years, use "percentage", because the MWh also depend on how much was consumed. To compare regions, such as the mainland, the Canary Islands and the Balearic Islands, call it once for each. It has data since 2006 by month and year, and since 2014 by day, but the islands have none on some of the older dates. Losses are published about two weeks late, and those of the Canary Islands about two months late, so the latest figures of Spain do not include them. Those figures are marked as "partial", "missing" says which part of Spain and which days they lack, and "percentage" compares only the losses and the demand of the days and the parts that have both. It covers the high-voltage transmission grid, not the local distribution networks that reach homes, nor what the losses cost in euros, nor Ceuta, Melilla or the autonomous communities. For how much electricity was consumed, use get_demand. For outages and the electricity not supplied because of them, use get_grid_performance.',
      inputSchema: transmissionLossesQuerySchema,
      outputSchema: transmissionLossesSchema,
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    async (query, { mcpReq }) => ({
      structuredContent: await getTransmissionLosses(query, mcpReq.signal),
    }),
  );
};
