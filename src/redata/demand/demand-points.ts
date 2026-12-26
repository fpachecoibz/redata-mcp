import type { Query } from '../shared/query.ts';
import { isCommunity } from '../shared/regions.ts';
import { requestIndicatorsInParts } from '../shared/request-in-parts.ts';

/**
 * Requests the electricity consumed in a region to REData.
 *
 * @param query - Region, period and granularity.
 * @returns The points that have data, in MWh and in the order of REData.
 * @throws {Error} If REData fails.
 */
export const requestDemand = async (query: Query) => {
  const demandId = isCommunity(query.region) ? '10339' : '10297';
  const indicators = await requestIndicatorsInParts('demanda/evolucion', query);

  return indicators.find(({ id }) => id === demandId)?.points ?? [];
};
