import { z } from 'zod';

import { checkQuery } from './limits.ts';
import {
  granularitySchema,
  isCommunity,
  missingSchema,
  periodSchema,
  regionSchema,
  timeSchema,
} from './model.ts';
import type { Query } from './model.ts';
import { sum } from './numbers.ts';
import { findMissing, getToday, lastDayOf } from './periods.ts';
import { findPendingDay, noDataError } from './publication.ts';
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
        time: timeSchema,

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
  missing: missingSchema,
});

/**
 * Electricity consumed in a region over a period.
 */
export type Demand = Readonly<z.infer<typeof demandSchema>>;

/**
 * Region, period and granularity of the demand to get.
 */
export type DemandQuery = Query;

const series = {
  name: 'Demand',
  communityStart: { month: '2011-01-01', year: '2011-01-01' },
} as const;

const requestPoints = async (query: Query) => {
  const demandId = isCommunity(query.region) ? '10339' : '10297';
  const indicators = await requestIndicators('demanda/evolucion', query);

  return indicators.find(({ id }) => id === demandId)?.points ?? [];
};

/**
 * Gets the electricity consumed in a region over a period.
 *
 * @param query - Region, period and granularity.
 * @returns The demand, in MWh.
 * @throws {Error} If the query is not supported, there is no data, or REData fails.
 */
export const getDemand = async (query: DemandQuery): Promise<Demand> => {
  const { period, granularity } = query;
  // Read before the requests, because a point that was in progress then is not complete.
  const today = getToday();

  checkQuery(query, today, series);

  const [points, pendingDay] = await Promise.all([
    requestPoints(query),
    findPendingDay(query, today, requestPoints),
  ]);

  if (points.length === 0) {
    throw noDataError(query, 'demand');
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
