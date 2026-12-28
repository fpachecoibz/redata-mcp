import { joinBalance } from '../shared/balance.ts';
import type { BalancePoint } from '../shared/balance.ts';
import { asCall } from '../shared/call.ts';
import { sum, sumPublished, toPercentage } from '../shared/numbers.ts';
import type { Period } from '../shared/period.schema.ts';
import { getToday } from '../shared/periods.ts';
import { isCommunity } from '../shared/regions.ts';
import { requestIndicatorsInParts } from '../shared/request-in-parts.ts';
import { takeByDay } from '../shared/series.ts';
import { joinGeneration } from '../shared/technology-generation.ts';
import { sumByTechnology } from '../shared/technology-points.ts';
import type { TechnologyPoint } from '../shared/technology-points.ts';
import { comparedRegionSchema } from './compared-region.schema.ts';
import type { ComparedRegion } from './compared-region.schema.ts';
import { findCompleteUntil, findGaps } from './gaps.ts';
import { checkPeriod } from './limits.ts';
import type { RegionComparison } from './region-comparison.schema.ts';

/**
 * Period to compare the regions over.
 */
export type RegionComparisonQuery = Readonly<{
  /**
   * Range of days, of whole months.
   */
  period: Period;
}>;

/**
 * Figures of a region over the whole period.
 */
type RegionFigures = RegionComparison['regions'][number];

/**
 * Electricity balance of a region by month.
 */
type RegionBalance = Readonly<{
  /**
   * Region of the balance.
   */
  region: ComparedRegion;

  /**
   * Generation, net imports and demand of each month with data, in order.
   */
  months: readonly BalancePoint[];

  /**
   * Generation by technology of the same months.
   */
  technologies: readonly TechnologyPoint[];

  /**
   * Renewable generation of each month that has some.
   */
  renewable: readonly number[];
}>;

const requestBalanceAtOnce = async (
  region: ComparedRegion,
  period: Period,
): Promise<RegionBalance> => {
  const onlyStart = period.start;

  const indicators = await requestIndicatorsInParts(
    'balance/balance-electrico',
    { region, period, granularity: 'month' },
    onlyStart,
  );

  return {
    region,
    months: joinBalance(indicators, region),
    technologies: joinGeneration(indicators, region),
    renewable: [...takeByDay(indicators, isCommunity(region) ? '10343' : '10299').values()],
  };
};

const describeRegion = (balance: RegionBalance, period: Period, today: string): RegionFigures => {
  const { region, months } = balance;
  const { missing, partialPeriods, hasWholeDemand } = findGaps(region, months, period, today);

  const demand = sumPublished(months.map((month) => month.demand));
  const generation = sum(months.map((month) => month.generation));
  const renewable = sum(balance.renewable);

  return {
    region,
    demand,
    generation,
    ...(hasWholeDemand &&
      demand !== undefined && { generationPercentageOfDemand: toPercentage(generation, demand) }),
    renewable,
    renewablePercentage: toPercentage(renewable, generation),
    technologies: Object.fromEntries(sumByTechnology(balance.technologies)),
    netImports: sumPublished(months.map((month) => month.netImports)),
    ...(missing.length + partialPeriods.length > 0 && { partial: true as const }),
    missing,
    partialPeriods,
  };
};

/**
 * Gets the electricity balance of the regions of Spain over a period, to compare them.
 *
 * @param query - Period, of whole months.
 * @returns The figures of each region, in MWh, from the highest demand to the lowest.
 * @throws {Error} If the period is not supported, there is no data, or REData fails.
 */
export const getRegionComparison = asCall(
  async ({ period }: RegionComparisonQuery): Promise<RegionComparison> => {
    const today = getToday();

    checkPeriod(period, today);

    const balances = await Promise.all(
      comparedRegionSchema.options.map(async (region) => requestBalanceAtOnce(region, period)),
    );

    const regions = balances
      .filter(({ months }) => months.length > 0)
      .map((balance) => describeRegion(balance, period, today));

    if (regions.length === 0) {
      throw new Error(
        `There is no data of any region from ${period.start} to ${period.end}. The islands, Ceuta and Melilla are published a couple of days late, and autonomous communities about four months late, or about six for their exchanges. Use earlier dates.`,
      );
    }

    const missingRegions = balances
      .filter(({ months }) => months.length === 0)
      .map(({ region }) => region);

    return {
      period,
      unit: 'MWh',
      completeUntil: missingRegions.length > 0 ? undefined : findCompleteUntil(period, regions),
      regions: regions.toSorted((a, b) => (b.demand ?? 0) - (a.demand ?? 0)),
      missingRegions,
    };
  },
);
