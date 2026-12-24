import type { McpServer } from '@modelcontextprotocol/server';

import { demandSchema, getDemand } from '../../redata/index.ts';
import { querySchema } from '../shared/query.schema.ts';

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
        'How much electricity was consumed in Spain, or in one part of it, over a period: the total, and its evolution by day, month or year. Use it for questions about electricity demand or consumption, including the current month or year so far. To compare regions, call it once for each. For how much was generated and with which technologies, use get_generation. For the electricity imported from or exported to other countries, use get_exchanges. It does not cover hourly demand, demand peaks or the demand at this moment.',
      inputSchema: querySchema,
      outputSchema: demandSchema,
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    async (query) => ({ structuredContent: await getDemand(query) }),
  );
};
