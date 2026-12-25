import type { McpServer } from '@modelcontextprotocol/server';

import { getPeaks, peaksSchema } from '../../redata/index.ts';
import { peaksQuerySchema } from './peaks-query.schema.ts';

/**
 * Registers the tool that answers when demand or renewable generation was at its highest.
 *
 * @param server - Server that offers the tool.
 */
export const registerGetPeaks = (server: McpServer) => {
  server.registerTool(
    'get_peaks',
    {
      description:
        'When electricity demand or renewable generation was at its highest in Spain, or in one part of it, and how high it was: the all-time record, or the peak of a period such as a year or a winter. Use it for questions about records, peaks, or the day with the highest consumption or the most renewable generation. Leave "period" out for the all-time record. For a winter, ask for 1 December to the end of February, across two years; for a summer, 1 June to 30 September. Demand has up to three peaks that measure different things and must not be compared with each other: "power" is the highest instant, in MW; "hour" and "day" are the hour and the day with the most electricity consumed, in MWh. Each peak has its own "region": the highest power only exists for the mainland, so it is also the one given for "spain". These figures leave out self-consumption, so do not compare them with the demand of Spain by hour or right now from get_demand. For the highest and lowest hours of a given day, use get_demand; for prices, get_prices. It does not cover minimums, forecasts, hourly generation or records by technology.',
      inputSchema: peaksQuerySchema,
      outputSchema: peaksSchema,
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    async (query) => ({ structuredContent: await getPeaks(query) }),
  );
};
