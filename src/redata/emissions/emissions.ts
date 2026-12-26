import { asCall } from '../shared/call.ts';
import { findPendingDays } from '../shared/daily-publication.ts';
import { hasDetailedPoints } from '../shared/detail.ts';
import { checkPeriod, firstDayByDay, firstDayByMonthAndYear } from '../shared/limits.ts';
import { sum, toPercentage } from '../shared/numbers.ts';
import { findPointsWith, getToday, overlapsPoint } from '../shared/periods.ts';
import { findFirstRecentDay, findPublication, noLateDataError } from '../shared/publication.ts';
import { sumByTechnology } from '../shared/technology-points.ts';
import type { TechnologyPoint } from '../shared/technology-points.ts';
import type { Emissions } from './emissions.schema.ts';
import { findGaps } from './gaps.ts';
import { requestSeries } from './series.ts';
import type { EmissionsQuery } from './series.ts';

const roundToFourDecimals = (value: number) => Math.round(value * 10_000) / 10_000;

const addUp = (
  emissions: readonly TechnologyPoint[],
  generatedByDay: ReadonlyMap<string, number>,
) => {
  const comparable = emissions.flatMap(({ day, total }) => {
    const generated = generatedByDay.get(day) ?? 0;

    return generated > 0 ? [{ emitted: total, generated }] : [];
  });

  const emitted = sum(comparable.map((point) => point.emitted));
  const generated = sum(comparable.map((point) => point.generated));

  return {
    total: sum(emissions.map(({ total }) => total)),
    ...(generated > 0 && { intensity: roundToFourDecimals(emitted / generated) }),
  };
};

/**
 * Gets the CO2 emitted by generating electricity in a region over a period, by technology.
 *
 * @param query - Region, period and granularity.
 * @returns The emissions, in tonnes, and their intensity.
 * @throws {Error} If the period is not supported, there is no data, or REData fails.
 */
export const getEmissions = asCall(async (query: EmissionsQuery): Promise<Emissions> => {
  const { region, period, granularity } = query;
  const today = getToday();
  const isDaily = granularity === 'day';
  const name = `CO2 emissions data for "${region}"`;

  checkPeriod(period, granularity, today, {
    name,
    firstDay: isDaily ? firstDayByDay : firstDayByMonthAndYear[region],
    isDaily: period.start >= firstDayByDay,
  });

  const firstRecentDay = findFirstRecentDay(today);
  const isRecent = period.end >= firstRecentDay;
  const mayHideDaysNotPublished = isRecent && !isDaily;

  const [series, lastDays] = await Promise.all([
    requestSeries(query, today),
    mayHideDaysNotPublished
      ? requestSeries(
          { region, period: { start: firstRecentDay, end: today }, granularity: 'day' },
          today,
        )
      : undefined,
  ]);

  const emissions = series.emissions.filter(({ day }) => day >= period.start && day <= period.end);

  if (emissions.length === 0) {
    const publishedDays = (lastDays ?? series).emissions;

    throw noLateDataError(
      { name, delay: 'Some technologies are published about four weeks late' },
      query,
      isRecent ? findPublication(publishedDays, firstRecentDay) : undefined,
    );
  }

  const generatedByDay = new Map(series.generation.map(({ day, total }) => [day, total]));
  const figures = addUp(emissions, generatedByDay);
  const missing = findGaps(query, series, lastDays && { firstDay: firstRecentDay, ...lastDays });
  const isDetailed = hasDetailedPoints(period, granularity);

  const pendingDays = isRecent ? findPendingDays((lastDays ?? series).generation, today) : [];
  const pendingPoints = findPointsWith(pendingDays, granularity);

  const isPartial = (day: string) =>
    pendingPoints.has(day) || missing.some((gap) => overlapsPoint(gap, day, granularity));

  const describePoint = (point: TechnologyPoint) => ({
    time: point.time,
    ...addUp([point], generatedByDay),
    ...(isDetailed && { technologies: Object.fromEntries(sumByTechnology([point])) }),
    ...(isPartial(point.day) && { partial: true as const }),
  });

  return {
    ...query,
    unit: 'tCO2 eq.',
    intensityUnit: 'tCO2 eq./MWh',
    ...figures,
    technologies: Object.fromEntries(
      sumByTechnology(emissions).map(([technology, tonnes]) => [
        technology,
        { emissions: tonnes, percentage: toPercentage(tonnes, figures.total) },
      ]),
    ),
    points: emissions.map((point) => describePoint(point)),
    missing,
  };
});
