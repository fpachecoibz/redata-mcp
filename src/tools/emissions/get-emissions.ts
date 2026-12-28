import type { McpServer } from '@modelcontextprotocol/server';

import { emissionsSchema, getEmissions } from '../../redata/index.ts';
import { emissionsQuerySchema } from './emissions-query.schema.ts';

/**
 * Registers the tool that answers how much CO2 is emitted by generating electricity.
 *
 * @param server - Server that offers the tool.
 */
export const registerGetEmissions = (server: McpServer) => {
  server.registerTool(
    'get_emissions',
    {
      title: 'CO2 emissions',
      description:
        'How much CO2 is emitted by generating electricity in Spain, or in one part of it, over a period: the total, how much comes from each technology, and the intensity, which is the emissions per MWh generated. It also gives the evolution by day, month or year. Use it for questions about the CO2, the emissions or the carbon footprint of electricity, how clean it is, or which technology emits the most, including the current month or year so far. To tell whether electricity is cleaner than before, compare "intensity": the total also depends on how much was generated. To compare regions, or two years 5 or more apart, call it once for each. The emissions of some technologies are published about four weeks late: "missing" lists the days with no figure in the daily data. The total and the intensity can already include the emissions of those days or not, and so can the figures of a technology by month or year. For how much was generated, the generation mix, the share of renewables or the generation that does not emit CO2, use get_generation; for the day with the most of the latter, get_peaks. It does not cover autonomous communities, hourly emissions, records or the emissions of imported electricity.',
      inputSchema: emissionsQuerySchema,
      outputSchema: emissionsSchema,
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    async (query, { mcpReq }) => ({ structuredContent: await getEmissions(query, mcpReq.signal) }),
  );
};
