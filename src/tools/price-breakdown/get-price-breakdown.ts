import type { McpServer } from '@modelcontextprotocol/server';

import { getPriceBreakdown, priceBreakdownSchema } from '../../redata/index.ts';
import { priceBreakdownQuerySchema } from './price-breakdown-query.schema.ts';

/**
 * Registers the tool that answers what the final price of electricity is made of.
 *
 * @param server - Server that offers the tool.
 */
export const registerGetPriceBreakdown = (server: McpServer) => {
  server.registerTool(
    'get_price_breakdown',
    {
      title: 'What the price is made of',
      description:
        'What the final price of electricity in mainland Spain is made of, by month or year: the day-ahead and intraday markets, the adjustment services that keep the grid stable, with the technical constraints on their own, the capacity payments and the gas price cap of 2022 and 2023. It also gives what the adjustment services cost in euros. Use it for why the price of electricity went up or down, whether it was the market or the adjustment services, or how much each part weighs. To explain a rise, compare the same months of two years with granularity "month", with one call for each, and look at "summary". Do not compare anything marked as "partial" with a whole year: for all the months published of the year in progress, use granularity "month". Each month is published around the 11th of the next one: for the month in progress, today or hours, use get_prices, which has only the market price and the PVPC. "dayAhead" is the same market as "spot" in get_prices, but here the hours with more electricity count more and there every hour counts the same, so the averages differ. The final price is the average for all consumers before tolls, charges and taxes, not a tariff or a bill. For how much energy each adjustment service moves, and at what price, use get_adjustment_services.',
      inputSchema: priceBreakdownQuerySchema,
      outputSchema: priceBreakdownSchema,
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    async (query, { mcpReq }) => ({
      structuredContent: await getPriceBreakdown(query, mcpReq.signal),
    }),
  );
};
