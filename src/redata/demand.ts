import { z } from 'zod';

import { checkLength, checkRegion, checkWholePoints } from './limits.ts';
import { granularitySchema, isCommunity, periodSchema, regionSchema } from './model.ts';
import type { Community, Query, Region } from './model.ts';
import { findMissing, getLastYear, getToday, lastDayOf } from './periods.ts';
import { requestIndicators } from './request.ts';

/**
 * Electricity consumed in a region over a period.
 */
export const demandSchema = z.object({
  /**
   * Part of Spain that consumed it.
   */
  region: regionSchema,

  /**
   * Range of days asked for.
   */
  period: periodSchema,

  /**
   * Size of each point.
   */
  granularity: granularitySchema,

  /**
   * Unit of `total` and `demand`.
   */
  unit: z.literal('MWh').describe('Unit of "total" and "demand".'),

  /**
   * Sum of the points.
   */
  total: z
    .number()
    .describe(
      'Electricity consumed in all the points together. It does not include what is in "missing".',
    ),

  /**
   * Demand over time, in order.
   */
  points: z
    .array(
      z.object({
        /**
         * Start of the point, in ISO 8601 with the Madrid offset.
         */
        time: z.iso
          .datetime({ offset: true })
          .describe('Start of the point, in ISO 8601 with the Madrid offset.'),

        /**
         * Electricity consumed in the point.
         */
        demand: z.number().describe('Electricity consumed in the point.'),

        /**
         * Present when the point does not have all its data yet.
         */
        partial: z
          .literal(true)
          .optional()
          .describe(
            'Present when the point does not have all its data yet, such as the current month. Its demand, and the total, will grow.',
          ),
      }),
    )
    .describe('Demand over time, in order.'),

  /**
   * Parts of the period with no data.
   */
  missing: z
    .array(periodSchema)
    .describe(
      'Parts of the period with no data, such as future dates or months not published yet. Empty when nothing is missing.',
    ),
});

/**
 * Electricity consumed in a region over a period.
 */
export type Demand = Readonly<z.infer<typeof demandSchema>>;

/**
 * Region, period and granularity of the demand to get.
 */
export type DemandQuery = Query;

// First day with data by month and by year. Daily data and communities start on 2011-01-01.
const firstDays: Readonly<Record<Exclude<Region, Community>, string>> = {
  spain: '2007-01-01',
  mainland: '1990-01-01',
  canary_islands: '2006-01-01',
  balearic_islands: '2006-01-01',
  ceuta: '2007-01-01',
  melilla: '2007-01-01',
};

// For any region but Spain, REData answers an earlier start with the same error as when it is down.
// For Spain the error is clear, but this one gives the date to use.
const checkStart = ({ region, period, granularity }: Query) => {
  const firstDay = granularity === 'day' || isCommunity(region) ? '2011-01-01' : firstDays[region];

  if (period.start < firstDay) {
    throw new Error(
      `Demand for "${region}" with granularity "${granularity}" starts on ${firstDay}. Use that date or a later one as "start".`,
    );
  }
};

const requestPoints = async (query: Query) => {
  const demandId = isCommunity(query.region) ? '10339' : '10297';
  const indicators = await requestIndicators('demanda/evolucion', query);

  return indicators.find(({ id }) => id === demandId)?.points ?? [];
};

// Finds the first day whose data may not be there yet. The points that reach it are partial.
const findPendingDay = async ({ region, period, granularity }: Query, today: string) => {
  const lastYear = getLastYear(today);
  const coversLastYear = period.start <= lastYear.start && period.end >= lastYear.end;

  if (!isCommunity(region) || granularity !== 'year' || !coversLastYear) {
    return today;
  }

  // Communities are published months late. Until then, REData gives a year that is over with the sum
  // of its published months, and only the months tell.
  const months = await requestPoints({ region, period: lastYear, granularity: 'month' });
  const [pending] = findMissing(lastYear, 'month', months);

  return pending?.start ?? today;
};

// Adding decimals leaves noise beyond the three that REData gives.
const sum = (values: readonly number[]) =>
  Math.round(values.reduce((total, value) => total + value, 0) * 1000) / 1000;

/**
 * Gets the electricity consumed in a region over a period.
 *
 * @param query - Region, period and granularity.
 * @returns The demand, in MWh.
 * @throws {Error} If the query is not supported, there is no data, or REData fails.
 */
export const getDemand = async (query: DemandQuery): Promise<Demand> => {
  const { region, period, granularity } = query;
  // Read before the requests, because a point that was in progress then is not complete.
  const today = getToday();

  checkRegion(query);
  checkWholePoints(query, today);
  checkStart(query);
  checkLength(query);

  const [points, pendingDay] = await Promise.all([
    requestPoints(query),
    findPendingDay(query, today),
  ]);

  if (points.length === 0) {
    const reason = isCommunity(region)
      ? ' It may not be published yet: autonomous communities are published a few months late.'
      : '';

    throw new Error(
      `There is no demand data for "${region}" from ${period.start} to ${period.end}.${reason} Use earlier dates.`,
    );
  }

  return {
    ...query,
    unit: 'MWh',
    total: sum(points.map(({ value }) => value)),
    points: points.map(({ day, time, value }) =>
      lastDayOf(day, granularity) >= pendingDay
        ? { time, demand: value, partial: true }
        : { time, demand: value },
    ),
    missing: findMissing(period, granularity, points),
  };
};
