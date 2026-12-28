import { McpServer } from '@modelcontextprotocol/server';

import instructions from '../INSTRUCTIONS.md' with { type: 'text' };
import packageJson from '../package.json' with { type: 'json' };
import serverJson from '../server.json' with { type: 'json' };
import { registerGetAdjustmentServices } from './tools/adjustment-services/get-adjustment-services.ts';
import { registerGetBalearicLink } from './tools/balearic-link/get-balearic-link.ts';
import { registerGetBusinessDemand } from './tools/business-demand/get-business-demand.ts';
import { registerGetDemandChange } from './tools/demand-change/get-demand-change.ts';
import { registerGetDemandForecast } from './tools/demand-forecast/get-demand-forecast.ts';
import { registerGetDemand } from './tools/demand/get-demand.ts';
import { registerGetEmissions } from './tools/emissions/get-emissions.ts';
import { registerGetExchanges } from './tools/exchanges/get-exchanges.ts';
import { registerGetGeneration } from './tools/generation/get-generation.ts';
import { registerGetGridPerformance } from './tools/grid-performance/get-grid-performance.ts';
import { registerGetGridSize } from './tools/grid-size/get-grid-size.ts';
import { registerGetPeaks } from './tools/peaks/get-peaks.ts';
import { registerGetPriceBreakdown } from './tools/price-breakdown/get-price-breakdown.ts';
import { registerGetPrices } from './tools/prices/get-prices.ts';
import { registerGetRegionComparison } from './tools/region-comparison/get-region-comparison.ts';
import { registerGetStorage } from './tools/storage/get-storage.ts';
import { registerGetTransmissionLosses } from './tools/transmission-losses/get-transmission-losses.ts';

/**
 * Creates the REData MCP server, with its instructions and all its tools.
 *
 * @returns The MCP server.
 */
export const createServer = () => {
  const server = new McpServer(
    {
      name: packageJson.name,
      title: serverJson.title,
      version: packageJson.version,
      websiteUrl: packageJson.homepage,
    },
    { instructions },
  );

  registerGetDemand(server);
  registerGetDemandForecast(server);
  registerGetDemandChange(server);
  registerGetBusinessDemand(server);
  registerGetGeneration(server);
  registerGetStorage(server);
  registerGetRegionComparison(server);
  registerGetPeaks(server);
  registerGetEmissions(server);
  registerGetExchanges(server);
  registerGetBalearicLink(server);
  registerGetGridPerformance(server);
  registerGetTransmissionLosses(server);
  registerGetGridSize(server);
  registerGetPrices(server);
  registerGetPriceBreakdown(server);
  registerGetAdjustmentServices(server);

  return server;
};
