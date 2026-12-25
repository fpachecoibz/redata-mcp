import { addDays, firstDayOf } from '../shared/periods.ts';
import type { Emissions } from './emissions.schema.ts';
import { emittingTechnologySchema } from './emitting-technology.schema.ts';
import type { EmissionsQuery, Series } from './series.ts';

/**
 * Run of days with no emissions of a technology, or of any of them.
 */
type Gap = Emissions['missing'][number];

const findMissingByPoint = ({ emissions, generation }: Series) => {
  const generationByDay = new Map(generation.map(({ day, parts }) => [day, parts]));

  return new Map(
    emissions.map(({ day, parts }) => {
      const emitting = new Set(parts.map(({ technology }) => technology));
      const generating = new Set(
        generationByDay
          .get(day)
          ?.filter(({ value }) => value > 0)
          .map(({ technology }) => technology),
      );

      return [
        day,
        emittingTechnologySchema.options.filter(
          (technology) => generating.has(technology) && !emitting.has(technology),
        ),
      ];
    }),
  );
};

/**
 * Emissions and generation of the last days, by day, up to today.
 */
type LastDays = Series &
  Readonly<{
    /**
     * First of the days, as YYYY-MM-DD.
     */
    firstDay: string;
  }>;

/**
 * Finds the emissions that a period lacks: those of the technologies that generated electricity, and
 * those of the days with no data at all.
 *
 * @param query - Period to look at, and granularity of its points.
 * @param series - Emissions and generation of the period.
 * @param lastDays - Last days, when a point by month or year can hide a gap in them.
 * @returns The gaps, in order of start, with the days in a row joined.
 */
export const findGaps = (query: EmissionsQuery, series: Series, lastDays: LastDays | undefined) => {
  const { period, granularity } = query;
  const missingByPoint = findMissingByPoint(series);
  const missingByLastDay = lastDays && findMissingByPoint(lastDays);

  const findMissingOn = (day: string): ReadonlyArray<Gap['technology']> => {
    const missing =
      lastDays && day >= lastDays.firstDay
        ? missingByLastDay?.get(day)
        : missingByPoint.get(firstDayOf(day, granularity));

    return missing ?? ['all'];
  };

  const gaps = new Set<Gap>();
  let openGaps: readonly Gap[] = [];

  for (let day = period.start; day <= period.end; day = addDays(day, 1)) {
    const gapsOfDay: Gap[] = [];

    for (const technology of findMissingOn(day)) {
      const gap = openGaps.find((openGap) => openGap.technology === technology) ?? {
        technology,
        start: day,
        end: day,
      };

      gap.end = day;
      gapsOfDay.push(gap);
      gaps.add(gap);
    }

    openGaps = gapsOfDay;
  }

  return [...gaps];
};
