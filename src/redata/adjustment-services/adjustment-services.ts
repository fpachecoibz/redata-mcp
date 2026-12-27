import { asCall } from '../shared/call.ts';
import { checkPeriod } from '../shared/limits.ts';
import { findMissing, getToday, splitByPoint, takeStartedPoints } from '../shared/periods.ts';
import { findFirstUnfinishedDay } from '../shared/publication.ts';
import type { AdjustmentServices } from './adjustment-services.schema.ts';
import { describeFigures, hasFigures } from './describe-figures.ts';
import { noServicesError } from './publication.ts';
import { requestServices } from './published-services.ts';
import type { AdjustmentServicesQuery, ServicesPoint } from './published-services.ts';
import { joinPoints } from './summary.ts';

const requestStartedPoints = async (query: AdjustmentServicesQuery, today: string) => {
  const { period, granularity } = query;
  const startedPeriod = takeStartedPoints(period, granularity, today);

  return startedPeriod ? requestServices({ period: startedPeriod, granularity }, today) : [];
};

const listMonths = ({ elapsed }: ServicesPoint) =>
  splitByPoint(elapsed, 'month').map(({ start }) => ({ day: start }));

const mayLackDays = ({ elapsed }: ServicesPoint, today: string) =>
  elapsed.end >= findFirstUnfinishedDay(today);

const describePoint = (point: ServicesPoint, today: string) => ({
  time: point.time,
  ...describeFigures(point.figures),
  ...(mayLackDays(point, today) && { partial: true as const }),
});

/**
 * Gets the energy that the adjustment services moved over a period, and its price.
 *
 * @param query - Period and granularity.
 * @returns The energy, in MWh, and the price, in €/MWh, of each service.
 * @throws {Error} If the period is not supported, there is no data, or REData fails.
 */
export const getAdjustmentServices = asCall(
  async (query: AdjustmentServicesQuery): Promise<AdjustmentServices> => {
    const { period, granularity } = query;
    const today = getToday();

    checkPeriod(period, granularity, today, {
      name: 'The data on the adjustment services',
      firstDay: '2014-01-01',
      isDaily: false,
      maxYears: 3,
    });

    const publishedPoints = await requestStartedPoints(query, today);
    const points = publishedPoints.filter(({ figures }) => hasFigures(figures));

    if (points.length === 0) {
      throw noServicesError(query, today);
    }

    const missing = findMissing(
      period,
      'month',
      points.flatMap((point) => listMonths(point)),
    );

    const isPartial = missing.length > 0 || points.some((point) => mayLackDays(point, today));

    return {
      region: 'mainland',
      ...query,
      energyUnit: 'MWh',
      priceUnit: '€/MWh',
      powerUnit: 'MW',
      summary: {
        ...describeFigures(joinPoints(points)),
        ...(isPartial && { partial: true }),
      },
      points: points.map((point) => describePoint(point, today)),
      missing,
    };
  },
);
