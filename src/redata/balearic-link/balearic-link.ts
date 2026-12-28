import { asCall } from '../shared/call.ts';
import { requestDailyPublication } from '../shared/daily-publication.ts';
import type { Granularity } from '../shared/granularity.schema.ts';
import { checkPeriod, firstDayOfBalearicLink } from '../shared/limits.ts';
import { sum } from '../shared/numbers.ts';
import type { Period } from '../shared/period.schema.ts';
import { findMissing, findPointsWith, getToday } from '../shared/periods.ts';
import { findFirstUnfinishedDay, findPublication, noLateDataError } from '../shared/publication.ts';
import { requestIndicators } from '../shared/request.ts';
import type { BalearicLink } from './balearic-link.schema.ts';

/**
 * Period and granularity of the electricity sent to the Balearic Islands to get.
 */
export type BalearicLinkQuery = Readonly<{
  /**
   * Range of days the figures cover.
   */
  period: Period;

  /**
   * Size of each point.
   */
  granularity: Granularity;
}>;

const linkId = '1473';

const firstDays: Readonly<Record<Granularity, string>> = {
  day: firstDayOfBalearicLink,
  month: firstDayOfBalearicLink,
  year: '2011-01-01',
};

const requestLink = async (query: BalearicLinkQuery) => {
  const indicators = await requestIndicators('intercambios/enlace-baleares', query);

  return indicators.find(({ id }) => id === linkId)?.points ?? [];
};

/**
 * Gets the electricity that the mainland sent to the Balearic Islands over a period, minus the one it
 * received.
 *
 * @param query - Period and granularity.
 * @returns The electricity sent, in MWh.
 * @throws {Error} If the period is not supported, there is no data, or REData fails.
 */
export const getBalearicLink = asCall(async (query: BalearicLinkQuery): Promise<BalearicLink> => {
  const { period, granularity } = query;
  const today = getToday();

  checkPeriod(period, granularity, today, {
    name: 'Data on the link with the Balearic Islands',
    firstDay: firstDays[granularity],
    isDaily: period.start >= firstDays.day,
  });

  const [points, { daysWithData, pendingDays }] = await Promise.all([
    requestLink(query),
    requestDailyPublication('balearic_link', { period }, today),
  ]);

  if (points.length === 0) {
    throw noLateDataError(
      {
        name: 'data on the link with the Balearic Islands',
        delay: 'It is published up to today',
      },
      query,
      findPublication(
        daysWithData.map((day) => ({ day })),
        findFirstUnfinishedDay(today),
      ),
    );
  }

  const pendingPoints = findPointsWith(pendingDays, granularity);

  return {
    period,
    granularity,
    unit: 'MWh',
    total: sum(points.map(({ value }) => -value)),
    points: points.map(({ day, time, value }) => {
      const netToBalearicIslands = sum([-value]);

      return pendingPoints.has(day)
        ? { time, netToBalearicIslands, partial: true }
        : { time, netToBalearicIslands };
    }),
    missing: findMissing(period, granularity, points),
  };
});
