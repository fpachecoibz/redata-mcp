import type { McpServer } from '@modelcontextprotocol/server';

import { getRegionComparison, regionComparisonSchema } from '../../redata/index.ts';
import { regionComparisonQuerySchema } from './region-comparison-query.schema.ts';

/**
 * Registers the tool that answers how the regions of Spain compare in demand, generation and net
 * imports.
 *
 * @param server - Server that offers the tool.
 */
export const registerGetRegionComparison = (server: McpServer) => {
  server.registerTool(
    'get_region_comparison',
    {
      title: 'Comparison of regions',
      description:
        'How the regions of Spain compare over a period: how much electricity each autonomous community, the Canary Islands, the Balearic Islands, Ceuta and Melilla consumed and generated, how much of it was renewable, how much came from each technology, such as wind, solar or nuclear, how much entered the region minus how much left it, and the generation as a percentage of the demand. Use it to rank regions or to compare autonomous communities: which one consumes the most, which one is the most renewable, which one generates the most wind power, or which ones generate less than they consume. One call has all the regions, instead of one call to get_demand or get_generation for each. Each region has one figure for the whole period, of up to 12 months: for a single region, for "spain" or "mainland", or for the evolution over time, use get_demand, get_generation or get_storage. Data starts in 2011, and the amounts are in MWh. The figures of a region say where the electricity is generated or consumed: a region with little generation gets the rest from others. Autonomous communities are published late, about four months for the demand and the generation and about six for the exchanges, while the islands, Ceuta and Melilla reach today or a couple of days ago. So in a recent period each region can cover different months: "partial" marks those that lack something, and "completeUntil" is the last day up to which all of them are whole. To rank them, call it again with that day as "end" when it is before the end of the period. It does not cover days, the evolution over time, storage, CO2 emissions, the mainland as a whole or the consumption per inhabitant.',
      inputSchema: regionComparisonQuerySchema,
      outputSchema: regionComparisonSchema,
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    async (query, { mcpReq }) => ({
      structuredContent: await getRegionComparison(query, mcpReq.signal),
    }),
  );
};
