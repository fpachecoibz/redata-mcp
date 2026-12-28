import type { McpServer } from '@modelcontextprotocol/server';

import { demandForecastSchema, getDemandForecast } from '../../redata/index.ts';
import { demandForecastQuerySchema } from './demand-forecast-query.schema.ts';

/**
 * Registers the tool that answers how much electricity is expected to be consumed.
 *
 * @param server - Server that offers the tool.
 */
export const registerGetDemandForecast = (server: McpServer) => {
  server.registerTool(
    'get_demand_forecast',
    {
      title: 'Demand forecast',
      description:
        'How much electricity is expected to be consumed in Spain in the next hours, and how far off the forecast was on past days, by hour. Use it for questions about the demand forecast: how much will be consumed tonight, when the highest demand is expected, whether more or less is being consumed than expected, or how accurate the forecast of yesterday was. For tonight or the next hours, ask from today to tomorrow: "upcoming" has the total and the highest of all the hours still to come, and for only some of them add up their "forecast" in "points". For whether more or less is being consumed than expected right now, use "current". For how far off the forecast was, use "comparison", which only covers the hours that can be compared. The forecast reaches some hours ahead of now, and not the coming days: "upcoming.lastHour" tells how far. Some past days have no forecast, or only that of some hours: check "missing" and "missingHours", and tell the user. "forecast" is worked out by Red Eléctrica from the consumption of similar earlier periods, corrected for the working calendar, the weather and the economic activity. "scheduled" is what power plants are due to generate after the markets and the adjustments of the system operator, without the self-consumption that is not scheduled in the markets. "scheduledWithSelfConsumption" adds an estimate of it, since 2025-12-11, when the demand and the forecast began to include it too: from that date compare them with this one, because "scheduled" lacks that self-consumption. "demand" has the same real-time measurements that get_demand gives for "spain" by hour, which are not comparable with its figures by day, month or year. The figures are in MWh, and those of "current" in MW. It has data since 2018-12-28, for all of Spain only. For demand without its forecast, in one part of Spain or over longer periods, use get_demand. For the prices of tomorrow, use get_prices. It does not cover regions, or forecasts of prices, generation or emissions.',
      inputSchema: demandForecastQuerySchema,
      outputSchema: demandForecastSchema,
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    async (query, { mcpReq }) => ({
      structuredContent: await getDemandForecast(query, mcpReq.signal),
    }),
  );
};
