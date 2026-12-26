import { sumWithoutRounding } from '../shared/numbers.ts';
import type { Period } from '../shared/period.schema.ts';
import { firstDayOf, lastDayOf, splitByPoint } from '../shared/periods.ts';
import type { Point } from '../shared/periods.ts';
import { requestIndicatorsInParts } from '../shared/request-in-parts.ts';
import type { IndicatorInParts } from '../shared/request-in-parts.ts';
import { requestIndicators } from '../shared/request.ts';
import type { Indicator } from '../shared/request.ts';
import type { PriceBreakdownGranularity } from './price-breakdown-granularity.schema.ts';
import type { PriceBreakdown } from './price-breakdown.schema.ts';
import { canLackMonths, findFirstPendingMonth } from './publication.ts';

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
 * Part of the final price.
 */
type Component = keyof PriceBreakdown['points'][number]['components'];

/**
 * Finds a figure of every part of the final price.
 *
 * @param findFigure - Finds the figure of a part, if it has one.
 * @returns The figures, by part.
 */
export const mapComponents = (findFigure: (component: Component) => number | undefined) => ({
  dayAhead: findFigure('dayAhead'),
  intraday: findFigure('intraday'),
  technicalConstraints: findFigure('technicalConstraints'),
  secondaryReserve: findFigure('secondaryReserve'),
  otherAdjustments: findFigure('otherAdjustments'),
  capacityPayments: findFigure('capacityPayments'),
  gasCap: findFigure('gasCap'),
});

/**
 * Prices, energy and cost of a month, a year or several of them, without rounding and with the
 * figures that REData does not publish absent.
 */
export type PriceFigures = Readonly<{
  /**
   * Final price, in €/MWh.
   */
  finalPrice: number;

  /**
   * Parts of the final price, in €/MWh.
   */
  components: Readonly<ReturnType<typeof mapComponents>>;

  /**
   * Price of all the adjustment services, in €/MWh.
   */
  adjustmentsPrice: number | undefined;

  /**
   * Cost of all the adjustment services, in €.
   */
  adjustmentsCost: number | undefined;

  /**
   * Electricity that the final price was paid for, in MWh.
   */
  energy: number | undefined;
}>;

/**
 * Figures that REData publishes for a month or a year.
 */
export type PricePoint = PriceFigures &
  Readonly<{
    /**
     * First day of the point, as YYYY-MM-DD.
     */
    day: string;

    /**
     * Start of the point, in ISO 8601 with the Madrid offset.
     */
    time: string;

    /**
     * Whether it is a year whose prices can cover only some of its months.
     */
    isPartial: boolean;

    /**
     * Months of the point that are published.
     */
    months: readonly Point[];
  }>;

const componentCodes: Readonly<
  Record<PriceBreakdownGranularity, Readonly<Record<Component, readonly string[]>>>
> = {
  month: {
    dayAhead: ['883'],
    intraday: ['886'],
    technicalConstraints: ['884', '885'],
    secondaryReserve: ['889'],
    otherAdjustments: ['1362', '890', '891', '1289', '893'],
    capacityPayments: ['892'],
    gasCap: ['10406'],
  },
  year: {
    dayAhead: ['961'],
    intraday: ['964'],
    technicalConstraints: ['962', '963'],
    secondaryReserve: ['967'],
    otherAdjustments: ['1365', '968', '969', '1292', '971'],
    capacityPayments: ['970'],
    gasCap: ['10406'],
  },
};

const addUpPublished = (values: ReadonlyArray<number | undefined>) => {
  const published = values.filter((value) => value !== undefined);

  return published.length > 0 ? sumWithoutRounding(published) : undefined;
};

const findIndicator = (indicators: readonly Indicator[], code: string) =>
  indicators.find(({ id }) => id === code);

const listMonths = (day: string, granularity: PriceBreakdownGranularity): readonly Point[] =>
  splitByPoint({ start: day, end: lastDayOf(day, granularity) }, 'month').map(({ start }) => ({
    day: start,
  }));

const toPoints = (
  prices: readonly Indicator[],
  monthlyCosts: readonly IndicatorInParts[],
  granularity: PriceBreakdownGranularity,
  today: string,
): readonly PricePoint[] => {
  const costs = monthlyCosts.find(({ id }) => id === 'Coste de servicios de ajuste')?.points ?? [];
  const finalPrices = findIndicator(prices, 'Precio total');
  const updatedOn = finalPrices?.lastUpdate?.slice(0, 10) ?? today;

  return (finalPrices?.points ?? []).map(({ day, time, value: finalPrice }) => {
    const findValue = (code: string) =>
      findIndicator(prices, code)?.points.find((point) => point.day === day)?.value;

    const costsOfPoint = costs.filter((cost) => firstDayOf(cost.day, granularity) === day);
    const firstPendingMonth = findFirstPendingMonth(costsOfPoint, today);
    const allMonths = listMonths(day, granularity);

    const months = allMonths.filter((month) => month.day === day || month.day < firstPendingMonth);

    return {
      day,
      time,
      isPartial:
        granularity === 'year' &&
        (months.length < allMonths.length || canLackMonths(day, updatedOn)),
      months,
      finalPrice,
      components: mapComponents((component) =>
        addUpPublished(componentCodes[granularity][component].map((code) => findValue(code))),
      ),
      adjustmentsPrice: findValue('Ajustes'),
      adjustmentsCost:
        costsOfPoint.length === months.length
          ? sumWithoutRounding(costsOfPoint.map(({ value }) => value))
          : undefined,
      energy: findValue('Energía de cierre'),
    };
  });
};

/**
 * Requests the prices, the energy and the cost of the adjustment services that REData publishes for
 * each month or year of a period.
 *
 * @param query - Period, of finished months, and granularity.
 * @param today - Current day.
 * @returns The points that have a final price, in order.
 * @throws {Error} If REData fails in any of the requests.
 */
export const requestPrices = async (
  query: PriceBreakdownQuery,
  today: string,
): Promise<readonly PricePoint[]> => {
  const { period, granularity } = query;
  const parts = granularity === 'year' ? splitByPoint(period, 'year') : [period];

  const [monthlyCosts, ...pricesByPart] = await Promise.all([
    requestIndicatorsInParts('mercados/coste-servicios-ajuste', { period, granularity: 'month' }),
    ...parts.map(async (part) =>
      requestIndicators('mercados/componentes-precio-energia-cierre-desglose', {
        period: part,
        granularity,
      }),
    ),
  ]);

  return pricesByPart.flatMap((prices) => toPoints(prices, monthlyCosts, granularity, today));
};
