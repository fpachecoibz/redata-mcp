import { listHours } from '../shared/hours.ts';
import type { Period } from '../shared/period.schema.ts';
import { requestSpotByQuarter } from './hourly-prices.ts';
import { findMissingQuarters } from './missing.ts';
import type { Prices } from './prices.schema.ts';
import { findExtremes, summarizeSpot } from './summary.ts';

const listQuarters = (hours: readonly string[]) =>
  hours.flatMap((hour) =>
    ['00', '15', '30', '45'].map((minute) => hour.replace(':00:00', `:${minute}:00`)),
  );

const quarterInMilliseconds = 900_000;

const getStartOfCurrentQuarter = () => {
  const now = Date.now();

  return now - (now % quarterInMilliseconds);
};

/**
 * Finds the spot price of each quarter of an hour of a period, with one request.
 *
 * @param period - Range of days.
 * @param today - Current day.
 * @returns The part of the answer that depends on the prices, without the PVPC, which is set by hour.
 * @throws {Error} If REData fails.
 */
export const findPricesByQuarter = async (
  period: Period,
  today: string,
): Promise<Pick<Prices, 'current' | 'summary' | 'points' | 'missing'>> => {
  const startOfCurrentQuarter = getStartOfCurrentQuarter();
  const hours = listHours(period);
  const quarters = listQuarters(hours);
  const spot = await requestSpotByQuarter(period);

  const prices = quarters.flatMap((time) => {
    const price = spot.quarters.get(time);

    return price === undefined ? [] : [{ time, price }];
  });

  const points = prices.map(({ time, price }) => ({ time, spot: price }));
  const summary = summarizeSpot(hours, spot.hours, 'quarter_hour');
  const extremes = findExtremes(prices);

  return {
    current: points.find(({ time }) => Date.parse(time) === startOfCurrentQuarter),
    summary: {
      ...(summary && {
        spot: { ...summary, minQuarter: extremes?.min, maxQuarter: extremes?.max },
      }),
    },
    points,
    missing: findMissingQuarters(spot.quarters, quarters, today),
  };
};
