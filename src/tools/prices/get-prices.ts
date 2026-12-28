import type { McpServer } from '@modelcontextprotocol/server';

import { getPrices, pricesSchema } from '../../redata/index.ts';
import { pricesQuerySchema } from './prices-query.schema.ts';

/**
 * Registers the tool that answers how much electricity costs.
 *
 * @param server - Server that offers the tool.
 */
export const registerGetPrices = (server: McpServer) => {
  server.registerTool(
    'get_prices',
    {
      title: 'Electricity prices',
      description:
        'How much electricity costs in Spain: the PVPC, which is the regulated tariff that households can choose, and the spot market price, which is the wholesale one, by hour or as averages by day, month or year. It gives the price right now, the average of the period, and its cheapest and most expensive hour; by month or year, also its cheapest and most expensive day and month. It also tells how many hours the spot price was zero or negative. Use it for questions about electricity prices now, tomorrow, on past days, or over months and years. For the price now or the cheapest hours, ask for the day with granularity "hour"; for how prices have moved over a week or a month, use "day"; for the months of a year, or the most expensive one, use "month"; for the price of a year, or how it has changed over several, use "year". Use "quarter_hour" only for the exact price of a quarter of an hour, for how much the price moves within an hour, or for someone who buys at the market price by quarters: it gives the spot price every 15 minutes, with the cheapest and most expensive quarter. For anything else within a day use "hour", also for households on the PVPC, which is set by hour and is not in the answer by quarters. Up to 2025-09-30 the four quarters of each hour have the same price, because the market still set it by hour. For how many hours the price was zero or negative, one call with "month" or "year" is enough: it counts them in the whole period and in each month or year. For exact days, such as last week, "day" counts them too, for up to one month. That is the wholesale price: when it is zero, a household on the PVPC still pays tolls and charges. What is marked as "partial" lacks part of its data: hours of the day, month, year or period, or quarters of an hour of the spot price. "missing" tells which hours of the period have no price, or which quarters with "quarter_hour". Do not compare it with something whole: for a month or a year, ask for the same days of both, such as 1 January to 25 December of each year, with one call for each. Prices are in €/MWh: divide by 1000 for €/kWh. The PVPC is not what a bill costs: it includes tolls and charges, but not taxes or the fixed charge for contracted power. For what the price is made of, or why it went up or down, use get_price_breakdown. It does not cover the tariffs of the free market, bills, forecasts or all-time price records.',
      inputSchema: pricesQuerySchema,
      outputSchema: pricesSchema,
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    async (query, { mcpReq }) => ({ structuredContent: await getPrices(query, mcpReq.signal) }),
  );
};
