import type { McpServer } from '@modelcontextprotocol/server';

import { getPeaks, peaksSchema } from '../../redata/index.ts';
import { peaksQuerySchema } from './peaks-query.schema.ts';

/**
 * Registers the tool that answers when demand, renewable generation or emission-free generation was
 * at its highest.
 *
 * @param server - Server that offers the tool.
 */
export const registerGetPeaks = (server: McpServer) => {
  server.registerTool(
    'get_peaks',
    {
      title: 'Peaks of demand, renewable generation and emission-free generation',
      description:
        'When electricity demand, renewable generation or emission-free generation was at its highest in Spain, or in one part of it, and how high it was: the all-time record, or the peak of a period such as a year or a winter. Use it for questions about records, peaks, or the day with the highest consumption or the most renewable or emission-free generation. Emission-free generation is the one that does not emit CO2: the renewable one and nuclear. Leave "period" out for the all-time record. For how the peak has changed over the years, use granularity "year", and for how high it was in each month, or which months had the highest, "month": one call has the peaks of all of them, up to 5 years or 24 months, instead of one call for each. For a winter, ask for 1 December to the end of February, across two years; for a summer, 1 June to 30 September. Demand has up to three peaks, which measure different things: "power" is the highest instant, in MW; "hour" and "day" are the hour and the day with the most electricity consumed, in MWh. Renewable and emission-free generation only have the day. Each peak has its own "region": the highest power only exists for the mainland, and for "spain" the highest power, the highest hour and the all-time records of demand and of emission-free generation are those of the mainland. The figures reach today or a couple of days ago, so the last days may have no data yet. For the highest and lowest hours of a given day, use get_demand; for the highest demand expected in the next hours, get_demand_forecast; for prices, get_prices; for the total and the emission-free generation by hour, get_generation. It does not cover minimums, other forecasts or records by technology.',
      inputSchema: peaksQuerySchema,
      outputSchema: peaksSchema,
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    async (query, { mcpReq }) => ({ structuredContent: await getPeaks(query, mcpReq.signal) }),
  );
};
