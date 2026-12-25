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
      description:
        'How much electricity is being consumed in Spain right now, and how much was consumed in Spain, or in one part of it, over a period: the total, and its evolution by hour, day, month or year. Use it for questions about electricity demand or consumption, including today, the current month or the current year so far. For the demand right now, how today is going, or the hours with the highest and lowest demand of a day, use granularity "hour"; the demand right now is only available for "spain", with today in the period. For totals of whole days or longer, use "day", "month" or "year": by hour, the figures for Spain come from real-time measurements, which since 2025-12-11 include an estimate of self-consumption, so they do not match those by day. Only compare answers with the same "basis". To compare regions, call it once for each. For how much was generated and with which technologies, use get_generation. For why it does not match generation, use get_storage. For the electricity imported from or exported to other countries, use get_exchanges. For all-time records, or the highest peak of a month, a winter or a year, use get_peaks. It does not cover forecasts.',
      inputSchema: demandQuerySchema,
      outputSchema: demandSchema,
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    async (query) => ({ structuredContent: await getDemand(query) }),
  );
};
