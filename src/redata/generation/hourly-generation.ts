import { correctOffset } from '../shared/hours.ts';
import { checkDaysByHour, checkStartToAvoidFalseOutage } from '../shared/limits.ts';
import { findGaps } from '../shared/missing-hours.ts';
import { sum, sumWithoutRounding, toPercentage } from '../shared/numbers.ts';
import type { Period } from '../shared/period.schema.ts';
import { noDataError } from '../shared/publication.ts';
import type { Region } from '../shared/region.schema.ts';
import { isCommunity } from '../shared/regions.ts';
import { requestIndicatorsInParts } from '../shared/request-in-parts.ts';
import type { Generation } from './generation.schema.ts';

const regionsByHour: readonly Region[] = ['spain', 'mainland'];

const firstDayByHour = '2014-01-01';

const checkRegion = (region: Region) => {
  if (regionsByHour.includes(region)) {
    return;
  }

  const [subject, granularities] = isCommunity(region)
    ? [`autonomous communities such as "${region}"`, '"month" or "year"']
    : [`"${region}"`, '"day", "month" or "year"'];

  throw new Error(
    `There is no hourly generation for ${subject}. Use granularity ${granularities}, or one of these regions: ${regionsByHour.join(', ')}.`,
  );
};

const checkQuery = (region: Region, period: Period) => {
  checkRegion(region);
  checkStartToAvoidFalseOutage(period, 'hour', {
    name: `Generation for "${region}"`,
    firstDay: firstDayByHour,
  });
  checkDaysByHour(period);
};

/**
 * Generation of one hour, without rounding.
 */
type Hour = Readonly<{
  /**
   * Start of the hour, in ISO 8601 with the Madrid offset.
   */
  time: string;

  /**
   * Electricity generated in the hour.
   */
  total: number;

  /**
   * Part of the total generated without emitting CO2.
   */
  emissionFree: number;

  /**
   * Whether its day was not over at the last update of REData, or it lacks the part that emits CO2 or
   * the one that does not.
   */
  isPartial: boolean;
}>;

const emissionFreeId = '1';

const emittingId = '2';

const requestHours = async (region: Region, period: Period): Promise<readonly Hour[]> => {
  const indicators = await requestIndicatorsInParts(
    'generacion/evolucion-estructura-generacion-emisiones-asociadas',
    { region, period, granularity: 'hour' },
  );

  const figures = indicators.flatMap(({ id, points }) =>
    points.map(({ time, value, isUnfinished }) => ({
      id,
      time: correctOffset(time),
      value,
      isUnfinished,
    })),
  );

  return [...Map.groupBy(figures, ({ time }) => time)]
    .map(([time, figuresOfHour]) => {
      const valuesOf = (code: string) =>
        figuresOfHour.filter(({ id }) => id === code).map(({ value }) => value);

      const emissionFree = valuesOf(emissionFreeId);
      const emitting = valuesOf(emittingId);

      return {
        time,
        total: sumWithoutRounding([...emissionFree, ...emitting]),
        emissionFree: sumWithoutRounding(emissionFree),
        isPartial:
          emissionFree.length === 0 ||
          emitting.length === 0 ||
          figuresOfHour.some(({ isUnfinished }) => isUnfinished),
      };
    })
    .toSorted((a, b) => Date.parse(a.time) - Date.parse(b.time));
};

const addUp = (hours: readonly Hour[]) => {
  const total = sum(hours.map((hour) => hour.total));
  const emissionFree = sum(hours.map((hour) => hour.emissionFree));

  return { total, emissionFree, emissionFreePercentage: toPercentage(emissionFree, total) };
};

/**
 * Gets the electricity generated in a region by hour, with the part that does not emit CO2.
 *
 * @param region - Part of Spain.
 * @param period - Range of days.
 * @returns The generation, in MWh. The hours of the days that were not over at the last update of
 * REData are partial.
 * @throws {Error} If the query is not supported, there is no data, or REData fails.
 */
export const getHourlyGeneration = async (region: Region, period: Period): Promise<Generation> => {
  checkQuery(region, period);

  const hours = await requestHours(region, period);

  if (hours.length === 0) {
    throw noDataError({ region, period }, 'generation');
  }

  return {
    region,
    period,
    granularity: 'hour',
    unit: 'MWh',
    ...addUp(hours),
    points: hours.map((hour) => ({
      time: hour.time,
      ...addUp([hour]),
      ...(hour.isPartial && { partial: true }),
    })),
    ...findGaps(
      period,
      hours.map(({ time }) => time),
    ),
  };
};
