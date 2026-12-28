import type { McpServer } from '@modelcontextprotocol/server';

import { getGridPerformance, gridPerformanceSchema } from '../../redata/index.ts';
import { gridPerformanceQuerySchema } from './grid-performance-query.schema.ts';

/**
 * Registers the tool that answers how well the electricity transmission grid works.
 *
 * @param server - Server that offers the tool.
 */
export const registerGetGridPerformance = (server: McpServer) => {
  server.registerTool(
    'get_grid_performance',
    {
      title: 'Grid outages and availability',
      description:
        'How well the electricity transmission grid works in Spain, or in one part of it, by month or year: how many outages cut the supply, how much electricity was not supplied because of them, how long the average interruption was, and what percentage of the grid was unavailable and why. Use it for questions about outages, blackouts, power cuts or interruptions, whether the grid is reliable, or whether it is getting better or worse. It covers the high-voltage transmission grid, not the local distribution networks that reach homes. For a year, or to compare years, use granularity "year". "total" adds up the outages and the electricity not supplied. Do not add up or average the interruption times or the percentages of several points: ask for the year, which has its own figure. "unavailability" is the part of the grid that was out of service, such as for planned work, and it does not mean that anyone lost supply; the rest up to 100% was available. Its "causes" add up to its "total", except for rounding, and "causesOutsideTotal" are not counted in it. Only finished months are published, during the next one, so the current year covers the months so far and is marked as "partial": to compare it with another year, ask for the same months of both with granularity "month", with one call for each. To compare regions, call it once for each. It has data for all of Spain since 2015, the mainland since 2005, and the Canary and Balearic Islands since 2006. For the electricity lost in the transmission grid, use get_transmission_losses. For how many kilometers of lines there are, use get_grid_size. It does not cover Ceuta, Melilla, autonomous communities, days, or the place, the cause or the length of each outage.',
      inputSchema: gridPerformanceQuerySchema,
      outputSchema: gridPerformanceSchema,
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    async (query, { mcpReq }) => ({
      structuredContent: await getGridPerformance(query, mcpReq.signal),
    }),
  );
};
