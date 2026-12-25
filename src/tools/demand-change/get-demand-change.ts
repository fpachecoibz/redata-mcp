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
      description:
        'Why electricity demand, or consumption, went up or down in Spain or in one part of it, by month or year: how much of the change is due to the calendar, how much to the temperature, and how much is underlying. Use it for questions such as why more electricity was consumed in a month, whether consumption is growing or it is just the heat, or how much it has grown this year without the effect of the weather, which is "underlying". Every change is on the same dates a year earlier, in %. For whether demand is growing, "last12Months" is the best single figure, and every answer has it. For a month, use granularity "month". For a year, or for this year so far, use "year", with the current year in the period. It does not have the month in progress: for it, for today and for amounts of electricity, use get_demand. For the months and regions covered here, take percentages from here and amounts from get_demand, and never work one out from the other, because they do not match in some years. In February of a leap year and of the year after, the extra day can be in any component, so do not read them one by one. It does not cover forecasts, sectors of the economy, autonomous communities, Ceuta or Melilla.',
      inputSchema: demandChangeQuerySchema,
      outputSchema: demandChangeSchema,
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    async (query) => ({ structuredContent: await getDemandChange(query) }),
  );
};
