import { toEnergy } from './highest.ts';
import type { Figure } from './highest.ts';
import type { PeakMetric } from './peak-metric.schema.ts';
import type { PeaksRegion } from './peaks-region.schema.ts';
import type { Peaks } from './peaks.schema.ts';
import {
  findRegionWithPeaks,
  requestEmissionFreeRecord,
  requestRecords,
} from './published-peaks.ts';
import type { PublishedRecords } from './published-peaks.ts';

const describeRecords = <Peak extends object>(
  { highest, winter, summer }: PublishedRecords,
  toPeak: (figure: Figure) => Peak,
) => ({ ...toPeak(highest), winter: toPeak(winter), summer: toPeak(summer) });

const toPower = ({ time, value }: Figure) => ({ time, power: value });

const getDemandRecords = async (region: PeaksRegion, today: string): Promise<Peaks> => {
  const regionWithPeaks = findRegionWithPeaks(region);

  const [powers, hours, days] = await Promise.all([
    regionWithPeaks === 'mainland' ? requestRecords('power', regionWithPeaks, today) : undefined,
    requestRecords('hour', regionWithPeaks, today),
    requestRecords('demand_day', regionWithPeaks, today),
  ]);

  return {
    metric: 'demand',
    region,
    basis: 'metered',
    ...(powers && {
      power: { region: 'mainland', ...describeRecords(powers, toPower), unit: 'MW' },
    }),
    hour: { region: regionWithPeaks, ...describeRecords(hours, toEnergy), unit: 'MWh' },
    day: { region: regionWithPeaks, ...describeRecords(days, toEnergy), unit: 'MWh' },
  };
};

const getRenewableRecords = async (region: PeaksRegion, today: string): Promise<Peaks> => {
  const days = await requestRecords('renewable_day', region, today);

  return {
    metric: 'renewable_generation',
    region,
    day: { region, ...describeRecords(days, toEnergy), unit: 'MWh' },
  };
};

const getEmissionFreeRecord = async (region: PeaksRegion, today: string): Promise<Peaks> => {
  const regionWithPeaks = findRegionWithPeaks(region);
  const day = await requestEmissionFreeRecord(regionWithPeaks, today);

  return {
    metric: 'emission_free_generation',
    region,
    day: { region: regionWithPeaks, ...toEnergy(day), unit: 'MWh' },
  };
};

const recordsGetters: Readonly<
  Record<PeakMetric, (region: PeaksRegion, today: string) => Promise<Peaks>>
> = {
  demand: getDemandRecords,
  renewable_generation: getRenewableRecords,
  emission_free_generation: getEmissionFreeRecord,
};

/**
 * Gets the all-time records of the demand, the renewable generation or the emission-free generation
 * of a region.
 *
 * @param metric - What the records are the highest values of.
 * @param region - Part of Spain. The records of the demand and of the emission-free generation of
 * `spain` are those of the mainland.
 * @param today - Current day.
 * @returns The records: the power in MW, and the hour and the day in MWh. Each one has those of
 * winter and summer, except for the emission-free generation.
 * @throws {Error} If REData fails or does not give the records.
 */
export const getRecords = async (
  metric: PeakMetric,
  region: PeaksRegion,
  today: string,
): Promise<Peaks> => recordsGetters[metric](region, today);
