import type { Period } from '../shared/period.schema.ts';
import type { Region } from '../shared/region.schema.ts';
import { isCommunity } from '../shared/regions.ts';
import { requestIndicatorsInParts } from '../shared/request-in-parts.ts';
import type { DemandGranularity } from './demand-granularity.schema.ts';

/**
 * Requests the electricity consumed in a region to REData.
 *
 * @param region - Part of Spain, which can only be an electricity system by hour.
 * @param period - Range of days.
 * @param granularity - Size of each point.
 * @returns The points that have data, in MWh and in the order of REData.
 * @throws {Error} If REData fails.
 */
export const requestDemand = async (
  region: Region,
  period: Period,
  granularity: DemandGranularity,
) => {
  const demandId = isCommunity(region) ? '10339' : '10297';
  const indicators = await requestIndicatorsInParts('demanda/evolucion', {
    region,
    period,
    granularity,
  });

  return indicators.find(({ id }) => id === demandId)?.points ?? [];
};
