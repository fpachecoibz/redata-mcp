import type { McpServer } from '@modelcontextprotocol/server';

import { adjustmentServicesSchema, getAdjustmentServices } from '../../redata/index.ts';
import { adjustmentServicesQuerySchema } from './adjustment-services-query.schema.ts';

/**
 * Registers the tool that answers which adjustment services are used, how much and at what price.
 *
 * @param server - Server that offers the tool.
 */
export const registerGetAdjustmentServices = (server: McpServer) => {
  server.registerTool(
    'get_adjustment_services',
    {
      title: 'Adjustment services',
      description:
        'Which adjustment services Red Eléctrica uses to keep the grid of mainland Spain stable, how much energy each one moves and at what price, by month or year: technical constraints, secondary reserve and the energy used from it, tertiary energy, deviation management and additional reserve. Use it for how much energy is rescheduled because of technical constraints and at what price, for whether a service is used more than some years ago, or for which services explain that the adjustment services went up. For what they cost in euros, how much they weigh in the final price, or why the price of electricity went up, use get_price_breakdown. "upward" is generating more, or consuming less, than scheduled, and "downward" is generating less. The price of "downward" is what a plant gives back for the electricity it stops producing; when it is negative, the plant is paid to stop. "total" and "balancing" are figures that Red Eléctrica gives on their own, not the sum of the services: do not add them to the services, or the services to each other. To compare two years, use granularity "year" in one call or, when one of them is in progress, the finished months of each with granularity "month", with one call for each, and look at "summary". The current month has data up to today or a couple of days ago, depending on the service: do not compare anything marked as "partial" with a whole month or year.',
      inputSchema: adjustmentServicesQuerySchema,
      outputSchema: adjustmentServicesSchema,
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    async (query, { mcpReq }) => ({
      structuredContent: await getAdjustmentServices(query, mcpReq.signal),
    }),
  );
};
