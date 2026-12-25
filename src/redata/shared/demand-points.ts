import type { Query } from './query.ts';
import { isCommunity } from './regions.ts';
import { requestIndicators } from './request.ts';

/**
 * Requests the electricity consumed in a region to REData.
 *
 * @param query - Region, period and granularity.
 * @param deadline - Deadline to answer by, one of its own by default.
 * @returns The points that have data, in MWh and in the order of REData.
 * @throws {Error} If REData fails.
 */
export const requestDemand = async (query: Query, deadline?: AbortSignal) => {
  const demandId = isCommunity(query.region) ? '10339' : '10297';
  const indicators = await requestIndicators('demanda/evolucion', query, deadline);

  return indicators.find(({ id }) => id === demandId)?.points ?? [];
};
