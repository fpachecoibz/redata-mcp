import type { McpServer } from '@modelcontextprotocol/server';

import { getGridSize, gridSizeSchema } from '../../redata/index.ts';
import { gridSizeQuerySchema } from './grid-size-query.schema.ts';

/**
 * Registers the tool that answers how many kilometers of lines the transmission grid has.
 *
 * @param server - Server that offers the tool.
 */
export const registerGetGridSize = (server: McpServer) => {
  server.registerTool(
    'get_grid_size',
    {
      title: 'Transmission grid length',
      description:
        'How many kilometers of lines the electricity transmission grid has in Spain, or in one part of it, by voltage, and how much it has grown. Use it for questions about the size or the length of the grid, its high-voltage lines, or how many kilometers have been added over the years. There is one figure per year, with no monthly detail: the length at the end of the year, or the latest one published for the current year, which is marked as "partial". "growth" is the difference between the first and the last year of the period. The figures are kilometers of circuit: a line that carries two circuits counts twice. One call can cover every year since 2005. To compare regions, call it once for each. It covers all of Spain, the mainland, the Canary Islands and the Balearic Islands, but not Ceuta, Melilla, autonomous communities, individual lines, substations, planned lines or the local distribution networks that reach homes. For outages and how reliable the grid is, use get_grid_performance.',
      inputSchema: gridSizeQuerySchema,
      outputSchema: gridSizeSchema,
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    async (query, { mcpReq }) => ({ structuredContent: await getGridSize(query, mcpReq.signal) }),
  );
};
