import type { McpServer } from '@modelcontextprotocol/server';

import { generationSchema, getGeneration } from '../../redata/index.ts';
import { generationQuerySchema } from './generation-query.schema.ts';

/**
 * Registers the tool that answers how much electricity was generated, with which technologies and
 * how much of it without emitting CO2.
 *
 * @param server - Server that offers the tool.
 */
export const registerGetGeneration = (server: McpServer) => {
  server.registerTool(
    'get_generation',
    {
      title: 'Electricity generation',
      description:
        'How much electricity was generated in Spain, or in one part of it, over a period: the total, how much of it was renewable, how much was generated without emitting CO2, and how much came from each technology, such as wind, solar or nuclear. It also gives the evolution by hour, day, month or year. Use it for questions about electricity generation or production, the generation mix, or the share of renewables or of emission-free generation, which is the renewable one and nuclear, including the current month or year so far. By hour, it has the total and the emission-free part, but not the renewable part or the technologies, and only for "spain" and "mainland", since 2014 and up to 7 days per call. The hours of today still to come already have a figure, which will change. The figures of Spain and its electricity systems reach today or a couple of days ago, and "partial" marks the points that are not complete yet. Each point has its own technologies when there are 31 points or fewer; for longer periods by day, use granularity "month" or shorter periods to get them. To compare autonomous communities or rank regions, use get_region_comparison, which has them all in one call. To compare regions over time, or with "spain" or "mainland", call this tool once for each. For the electricity consumed, use get_demand: a region can generate more or less than it consumes. "hydro" leaves out pumped storage. For pumped storage and batteries, which are not new generation, or for why generation does not match demand, use get_storage. For the electricity imported from or exported to other countries, use get_exchanges. For the CO2 emitted by generating it, use get_emissions. For the day with the most renewable or emission-free generation, or its all-time record, use get_peaks. It does not cover technologies or renewables by hour, records by technology or installed capacity.',
      inputSchema: generationQuerySchema,
      outputSchema: generationSchema,
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    async (query, { mcpReq }) => ({ structuredContent: await getGeneration(query, mcpReq.signal) }),
  );
};
