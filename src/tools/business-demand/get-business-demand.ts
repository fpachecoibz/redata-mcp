import type { McpServer } from '@modelcontextprotocol/server';

import { businessDemandSchema, getBusinessDemand } from '../../redata/index.ts';
import { businessDemandQuerySchema } from './business-demand-query.schema.ts';

/**
 * Registers the tool that answers whether businesses consume more or less electricity, by sector.
 *
 * @param server - Server that offers the tool.
 */
export const registerGetBusinessDemand = (server: McpServer) => {
  server.registerTool(
    'get_business_demand',
    {
      title: 'Demand trend in industry and services',
      description:
        'Whether businesses consume more or less electricity in mainland Spain, and how industry compares with services, by month or year, with the Red Eléctrica Index (IRE). Use it for questions such as whether industry is consuming more this year, whether industry or services grow faster, or how much the consumption of companies fell in a year without the effect of the calendar and the temperature, which is "underlying". It covers the consumers with more than 450 kW of contracted power, not homes or small businesses. It gives an index and its change, not amounts of electricity: "index" has no unit, and "change" is in %, on the same months a year earlier. To compare sectors use "change", because a higher index does not mean that a sector consumes more than another. Every answer has "all" of these businesses together, "industry", "services" and "other" activities, so one call is enough to compare them. It also has "last12Months", the best single figure for whether their consumption is growing. For a year, or for this year so far, use granularity "year", with the current year in the period. It has data by month since January 2011 and by year since 2012, and each month is published around the 23rd of the next one. For the demand of all consumers and why it changes, use get_demand_change; for amounts of electricity, get_demand. It does not cover branches of industry, the islands, Ceuta, Melilla or autonomous communities.',
      inputSchema: businessDemandQuerySchema,
      outputSchema: businessDemandSchema,
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    async (query, { mcpReq }) => ({
      structuredContent: await getBusinessDemand(query, mcpReq.signal),
    }),
  );
};
