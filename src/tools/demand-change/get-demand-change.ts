import type { McpServer } from '@modelcontextprotocol/server';

import { demandChangeSchema, getDemandChange } from '../../redata/index.ts';
import { demandChangeQuerySchema } from './demand-change-query.schema.ts';

/**
 * Registers the tool that answers why electricity demand went up or down.
 *
 * @param server - Server that offers the tool.
 */
export const registerGetDemandChange = (server: McpServer) => {
  server.registerTool(
    'get_demand_change',
    {
      title: 'Why demand changes',
      description:
        'Why electricity demand, or consumption, went up or down in Spain or in one part of it, by month or year: how much of the change is due to the calendar, how much to the temperature, and how much is underlying. Use it for questions such as why more electricity was consumed in a month, whether consumption is growing or it is just the heat, or how much it has grown this year without the effect of the weather, which is "underlying". Every change is on the same dates a year earlier, in %. For whether demand is growing, "last12Months" is the best single figure, and every answer has it. For a month, or for this month so far, use granularity "month". For a year, or for this year so far, use "year", with the current year in the period. It has data since January 2011, published about two days late, for all of Spain, the mainland, the Canary Islands and the Balearic Islands. This tool is for changes and their causes: for amounts of electricity, and for today, use get_demand. For whether industry or services consume more or less, use get_business_demand. For how much is expected to be consumed in the next hours, use get_demand_forecast. It does not cover autonomous communities, Ceuta or Melilla.',
      inputSchema: demandChangeQuerySchema,
      outputSchema: demandChangeSchema,
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    async (query, { mcpReq }) => ({
      structuredContent: await getDemandChange(query, mcpReq.signal),
    }),
  );
};
