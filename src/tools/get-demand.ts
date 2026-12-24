import type { McpServer } from '@modelcontextprotocol/server';
import { z } from 'zod';

import {
  demandSchema,
  getDemand,
  granularitySchema,
  periodSchema,
  regionSchema,
} from '../redata/index.ts';

const inputSchema = z.object({
  /**
   * Part of Spain.
   */
  region: regionSchema
    .default('spain')
    .describe(
      'Part of Spain. "spain", the default, is the whole country. "mainland", "canary_islands", "balearic_islands", "ceuta" and "melilla" have data by day, month and year. The rest are autonomous communities: data by month and year only, published a few months late.',
    ),

  /**
   * Range of days, in Madrid time.
   */
  period: periodSchema.describe(
    'Range of days, in Madrid time. With granularity "month" or "year" it must cover whole months or years, and the current one can end today. Limits: 366 days, 24 months or 5 years.',
  ),

  /**
   * Size of each point.
   */
  granularity: granularitySchema.describe('Size of each point: "day", "month" or "year".'),
});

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
        'How much electricity was consumed in Spain, or in one part of it, over a period: the total, and its evolution by day, month or year. Use it for questions about electricity demand or consumption, including the current month or year so far. To compare regions, call it once for each. It does not cover hourly demand, demand peaks or the demand at this moment.',
      inputSchema,
      outputSchema: demandSchema,
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    async (query) => ({ structuredContent: await getDemand(query) }),
  );
};
