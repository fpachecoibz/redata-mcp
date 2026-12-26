import type { McpServer } from '@modelcontextprotocol/server';

import { generationSchema, getGeneration } from '../../redata/index.ts';
import { generationQuerySchema } from './generation-query.schema.ts';

/**
 * Registers the tool that answers how much electricity was generated, and with which technologies.
 *
 * @param server - Server that offers the tool.
 */
export const registerGetGeneration = (server: McpServer) => {
  server.registerTool(
    'get_generation',
    {
      description:
        'How much electricity was generated in Spain, or in one part of it, over a period: the total, how much of it was renewable, and how much came from each technology, such as wind, solar or nuclear. It also gives the evolution by day, month or year. Use it for questions about electricity generation or production, the generation mix or the share of renewables, including the current month or year so far. The figures of Spain and its electricity systems reach today or a couple of days ago, and "partial" marks the points that are not complete yet. Each point has its own technologies when there are 31 points or fewer; for longer periods by day, use granularity "month" or shorter periods to get them. To compare regions, call it once for each. For the electricity consumed, use get_demand: a region can generate more or less than it consumes. "hydro" leaves out pumped storage. For pumped storage and batteries, which are not new generation, or for why generation does not match demand, use get_storage. For the electricity imported from or exported to other countries, use get_exchanges. For the CO2 emitted by generating it, use get_emissions. For the day with the most renewable generation, or its all-time record, use get_peaks. It does not cover hourly generation, records by technology or installed capacity.',
      inputSchema: generationQuerySchema,
      outputSchema: generationSchema,
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    async (query) => ({ structuredContent: await getGeneration(query) }),
  );
};
