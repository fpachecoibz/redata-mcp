import { sumWithoutRounding } from '../shared/numbers.ts';
import type { Period } from '../shared/period.schema.ts';
import { splitByPoint } from '../shared/periods.ts';
import { requestIndicators } from '../shared/request.ts';
import type { Indicator } from '../shared/request.ts';
import type { PriceBreakdownGranularity } from './price-breakdown-granularity.schema.ts';
import type { PriceBreakdown } from './price-breakdown.schema.ts';

/**
 * Period and granularity of the price breakdown to get.
 */
export type PriceBreakdownQuery = Readonly<{
  /**
   * Range of days the breakdown covers.
   */
  period: Period;

  /**
   * Size of each point.
   */
  granularity: PriceBreakdownGranularity;
}>;

/**
 * Part of the final price that REData publishes.
 */
type PublishedComponent = Exclude<keyof PriceBreakdown['summary']['components'], 'difference'>;

/**
 * Prices and energy of a month, as they are published.
 */
export type MonthlyPrices = Readonly<{
  /**
   * First day of the month, as YYYY-MM-DD.
   */
  day: string;

  /**
   * Final price, in €/MWh.
   */
  finalPrice: number;

  /**
   * Published parts of the final price, in €/MWh, with 0 for those that REData leaves out.
   */
  components: Readonly<Record<PublishedComponent, number>>;

  /**
   * Electricity that the final price was paid for, in MWh.
   */
  energy: number;
}>;

const codesByMonth: Readonly<Record<PublishedComponent, readonly string[]>> = {
  dayAhead: ['883'],
  intraday: ['886'],
  technicalConstraints: ['884', '885'],
  secondaryReserve: ['889'],
  otherAdjustments: ['1362', '890', '891', '1289', '893'],
  capacityPayments: ['892'],
  gasCap: ['10406'],
};

const toMonths = (indicators: readonly Indicator[]): readonly MonthlyPrices[] => {
  const pointsOf = (indicatorId: string) =>
    indicators.find(({ id }) => id === indicatorId)?.points ?? [];

  const energyByDay = new Map(pointsOf('Energía de cierre').map(({ day, value }) => [day, value]));

  return pointsOf('Precio total').flatMap(({ day, value: finalPrice }) => {
    const energy = energyByDay.get(day);

    if (energy === undefined) {
      return [];
    }

    const priceOf = (component: PublishedComponent) =>
      sumWithoutRounding(
        codesByMonth[component]
          .flatMap(pointsOf)
          .filter((point) => point.day === day)
          .map(({ value }) => value),
      );

    const components = {
      dayAhead: priceOf('dayAhead'),
      intraday: priceOf('intraday'),
      technicalConstraints: priceOf('technicalConstraints'),
      secondaryReserve: priceOf('secondaryReserve'),
      otherAdjustments: priceOf('otherAdjustments'),
      capacityPayments: priceOf('capacityPayments'),
      gasCap: priceOf('gasCap'),
    };

    return [{ day, finalPrice, components, energy }];
  });
};

/**
 * Requests the prices of each month of a period, whatever the size of the points.
 *
 * @param query - Period, of whole and finished months, and granularity asked for.
 * @returns The months published, in order.
 * @throws {Error} If REData fails in any of the requests.
 */
export const requestMonthlyPrices = async (
  query: PriceBreakdownQuery,
): Promise<readonly MonthlyPrices[]> => {
  const { period, granularity } = query;
  const parts = granularity === 'year' ? splitByPoint(period, 'year') : [period];

  const monthsByPart = await Promise.all(
    parts.map(async (part) =>
      toMonths(
        await requestIndicators('mercados/componentes-precio-energia-cierre-desglose', {
          period: part,
          granularity: 'month',
        }),
      ),
    ),
  );

  return monthsByPart.flat();
};
