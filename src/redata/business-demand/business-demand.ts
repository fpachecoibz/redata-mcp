import { asCall } from '../shared/call.ts';
import { addMadridOffset } from '../shared/hours.ts';
import { checkPeriod } from '../shared/limits.ts';
import {
  findMissing,
  findStartOf12Months,
  firstDayOf,
  getToday,
  lastDayOf,
} from '../shared/periods.ts';
import { findFirstRecentDay, findPublication, noLateDataError } from '../shared/publication.ts';
import { listMonths } from '../shared/series.ts';
import type { BusinessDemandGranularity } from './business-demand-granularity.schema.ts';
import type { BusinessDemand } from './business-demand.schema.ts';
import { requestFiguresOfLast12Months, requestFiguresOfPoints } from './published-figures.ts';
import type { BusinessDemandQuery, SectorFigures } from './published-figures.ts';

const name = 'data on the electricity demand of businesses';

const firstDays: Readonly<Record<BusinessDemandGranularity, string>> = {
  month: '2011-01-01',
  year: '2012-01-01',
};

const describePoint = ({ day, sectors }: SectorFigures, granularity: BusinessDemandGranularity) => {
  const lastDay = lastDayOf(day, 'month');
  const isPartial = lastDay !== lastDayOf(day, granularity);

  return {
    time: addMadridOffset(`${firstDayOf(day, granularity)}T00:00`),
    ...sectors,
    ...(isPartial && { partial: true as const, lastDay }),
  };
};

const describeLast12Months = ({ day, sectors }: SectorFigures) => {
  const end = lastDayOf(day, 'month');

  return { period: { start: findStartOf12Months(end), end }, ...sectors };
};

const noFiguresError = (
  query: BusinessDemandQuery,
  publishedMonths: readonly SectorFigures[],
  today: string,
) => {
  const firstRecentDay = findFirstRecentDay(today);
  const isRecent = query.period.end >= firstRecentDay;
  const lastDays = publishedMonths.map(({ day }) => ({ day: lastDayOf(day, 'month') }));

  return noLateDataError(
    { name, delay: 'Each month is published around the 23rd of the next one' },
    query,
    isRecent ? findPublication(lastDays, firstRecentDay) : undefined,
  );
};

/**
 * Gets how the electricity use of businesses evolved over a period, by sector.
 *
 * @param query - Period and granularity.
 * @returns The index of each sector and its change on a year earlier.
 * @throws {Error} If the period is not supported, there is no data, or REData fails.
 */
export const getBusinessDemand = asCall(
  async (query: BusinessDemandQuery): Promise<BusinessDemand> => {
    const { period, granularity } = query;
    const today = getToday();

    checkPeriod(period, granularity, today, {
      name: `The ${name}`,
      firstDay: firstDays[granularity],
      isDaily: false,
    });

    const [points, monthsWithLast12] = await Promise.all([
      requestFiguresOfPoints(query, today),
      requestFiguresOfLast12Months(period, today),
    ]);

    if (points.length === 0) {
      throw noFiguresError(query, monthsWithLast12, today);
    }

    const last12Months = monthsWithLast12.at(-1);

    return {
      region: 'mainland',
      period,
      granularity,
      indexBase: '2021 = 100',
      changeUnit: '%',
      last12Months: last12Months && describeLast12Months(last12Months),
      points: points.map((point) => describePoint(point, granularity)),
      missing: findMissing(period, 'month', listMonths(points, granularity)),
    };
  },
);
