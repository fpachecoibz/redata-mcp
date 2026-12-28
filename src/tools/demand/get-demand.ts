import type { McpServer } from '@modelcontextprotocol/server';

import { demandSchema, getDemand } from '../../redata/index.ts';
import { demandQuerySchema } from './demand-query.schema.ts';

/**
 * Registers the tool that answers how much electricity was consumed.
 *
 * @param server - Server that offers the tool.
 */
export const registerGetDemand = (server: McpServer) => {
  server.registerTool(
    'get_demand',
    {
      title: 'Electricity demand',
      description:
        'How much electricity is being consumed in Spain right now, and how much was consumed in Spain, or in one part of it, over a period: the total, and its evolution by hour, day, month or year. Use it for questions about electricity demand or consumption, including today, the current month or the current year so far. For the demand right now, how today is going, or the hours with the highest and lowest demand of a day, use granularity "hour"; the demand right now is only available for "spain", with today in the period. For totals of whole days or longer, use "day", "month" or "year": by hour, the figures for Spain are real-time measurements, which are not comparable with the metered ones. By day, month and year, the figures of Spain and its electricity systems reach today or a couple of days ago, so the last days may have no data yet. Only compare answers with the same "basis". To compare autonomous communities or rank regions, use get_region_comparison, which has them all in one call. To compare regions over time, or with "spain" or "mainland", call this tool once for each. This tool is for amounts, in MWh: for how much demand went up or down, in %, and why, use get_demand_change. For how much was generated and with which technologies, use get_generation. For why it does not match generation, use get_storage. For the electricity imported from or exported to other countries, use get_exchanges. For the electricity lost in the transmission grid, use get_transmission_losses. For all-time records, or the highest peak of a month, a winter or a year, use get_peaks. For how much is expected to be consumed in the next hours, or whether more or less is being consumed than expected, use get_demand_forecast.',
      inputSchema: demandQuerySchema,
      outputSchema: demandSchema,
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    async (query, { mcpReq }) => ({ structuredContent: await getDemand(query, mcpReq.signal) }),
  );
};
