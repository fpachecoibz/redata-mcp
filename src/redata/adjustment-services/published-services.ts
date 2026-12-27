import type { Period } from '../shared/period.schema.ts';
import { lastDayOf, splitByPoint } from '../shared/periods.ts';
import { requestIndicators } from '../shared/request.ts';
import type { Indicator } from '../shared/request.ts';
import { listPoints, takeByDay } from '../shared/series.ts';
import type { AdjustmentServicesGranularity } from './adjustment-services-granularity.schema.ts';
import { readQuotient } from './quotient.ts';

/**
 * Period and granularity of the adjustment services to get.
 */
export type AdjustmentServicesQuery = Readonly<{
  /**
   * Range of days the services cover.
   */
  period: Period;

  /**
   * Size of each point.
   */
  granularity: AdjustmentServicesGranularity;
}>;

/**
 * Figure in each direction, absent when it is not published.
 */
export type ByDirection<Figure> = Readonly<{
  /**
   * Figure of generating more.
   */
  upward: Figure | undefined;

  /**
   * Figure of generating less.
   */
  downward: Figure | undefined;
}>;

/**
 * Energy that a service moved, and its average price.
 */
export type PricedEnergy = Readonly<{
  /**
   * Energy, in MWh and as a positive number.
   */
  energy: number;

  /**
   * Average price, in €/MWh, absent when there is none.
   */
  price: number | undefined;
}>;

/**
 * Energy and prices of the adjustment services in a month, a year or several of them, without
 * rounding and with the figures that REData does not publish absent.
 */
export type ServicesFigures = Readonly<{
  /**
   * Volume of all the services, in MWh.
   */
  totalEnergy: number | undefined;

  /**
   * Change of that volume on a year earlier, in %.
   */
  totalChange: number | undefined;

  /**
   * Balancing energy, in MWh.
   */
  balancing: ByDirection<number>;

  /**
   * Energy of all the technical constraints, in MWh.
   */
  constraints: ByDirection<number>;

  /**
   * Technical constraints of the daily schedule.
   */
  dailySchedule: ByDirection<PricedEnergy>;

  /**
   * Technical constraints in real time.
   */
  realTime: ByDirection<PricedEnergy>;

  /**
   * Power of the secondary reserve, in MW.
   */
  reservePower: ByDirection<number>;

  /**
   * Price of the secondary reserve, in €/MWh.
   */
  reservePrice: number | undefined;

  /**
   * Energy used from the secondary reserve.
   */
  secondaryEnergy: ByDirection<PricedEnergy>;

  /**
   * Tertiary energy.
   */
  tertiaryEnergy: ByDirection<PricedEnergy>;

  /**
   * Deviation management in both directions together.
   */
  deviations: PricedEnergy | undefined;

  /**
   * Price of the deviation management in each direction, in €/MWh.
   */
  deviationPrices: ByDirection<number>;

  /**
   * Additional upward power reserve.
   */
  additionalReserve: PricedEnergy | undefined;
}>;

/**
 * What REData publishes for a month or a year.
 */
export type ServicesPoint = Readonly<{
  /**
   * Start of the point, in ISO 8601 with the Madrid offset.
   */
  time: string;

  /**
   * Days of the point that have started.
   */
  elapsed: Period;

  /**
   * Figures of the point.
   */
  figures: ServicesFigures;
}>;

const slowWidgetsFromTheSlowest = [
  'volumen-energia-servicios-ajuste-variacion',
  'precios-restricciones',
  'energia-gestionada-servicios-ajuste',
  'energia-precios-regulacion-terciaria',
  'energia-precios-regulacion-secundaria',
  'energia-restricciones',
] as const;

const fastWidgets = [
  'banda-regulacion-secundaria',
  'energia-precios-ponderados-gestion-desvios',
  'reserva-potencia-adicional',
] as const;

const withPrice = (
  energy: number | undefined,
  price: number | undefined,
): PricedEnergy | undefined => (energy === undefined ? undefined : { energy, price });

const readFigures = (indicators: readonly Indicator[], day: string): ServicesFigures => {
  const findValue = (code: string) => takeByDay(indicators, code).get(day);

  const findDownward = (code: string) => {
    const value = findValue(code);

    return value === undefined ? undefined : -value;
  };

  const findQuotient = (code: string, energy: number | undefined) =>
    readQuotient(
      indicators
        .filter(({ id }) => id === code)
        .flatMap(({ points }) => points.filter((point) => point.day === day))
        .map(({ value }) => value),
      energy,
    );

  const findWithQuotient = (energy: number | undefined, code: string) =>
    withPrice(energy, findQuotient(code, energy));

  const deviationsEnergy = findValue('666+667');
  const deviationsAmount = findValue('714+715');
  const paidDeviationsEnergy = deviationsAmount === undefined ? undefined : deviationsEnergy;

  return {
    totalEnergy: findValue('10325'),
    totalChange: findValue('10325-lpd'),
    balancing: { upward: findValue('10323+1839'), downward: findDownward('10324+1840') },
    constraints: { upward: findValue('10321'), downward: findDownward('10322') },
    dailySchedule: {
      upward: withPrice(findValue('701'), findValue('10326')),
      downward: withPrice(findDownward('702'), findValue('10327')),
    },
    realTime: {
      upward: withPrice(findValue('720'), findValue('10340')),
      downward: withPrice(findDownward('721'), findValue('10341')),
    },
    reservePower: { upward: findValue('632'), downward: findDownward('633') },
    reservePrice: findValue('10388'),
    secondaryEnergy: {
      upward: findWithQuotient(findValue('680'), '718/680'),
      downward: findWithQuotient(findDownward('681'), '719/681'),
    },
    tertiaryEnergy: {
      upward: findWithQuotient(findValue('10395'), '716/10395'),
      downward: findWithQuotient(findDownward('10394'), '717/10394'),
    },
    deviations: withPrice(
      deviationsEnergy,
      deviationsAmount !== undefined && deviationsEnergy
        ? deviationsAmount / deviationsEnergy
        : undefined,
    ),
    deviationPrices: {
      upward: findQuotient('714/666', paidDeviationsEnergy),
      downward: findQuotient('715/667', paidDeviationsEnergy),
    },
    additionalReserve: findWithQuotient(findValue('627'), '711/627'),
  };
};

/**
 * Requests the energy and the prices of the adjustment services that REData publishes for each month
 * or year of a period.
 *
 * @param query - Period, of points that have started, and granularity.
 * @param today - Current day.
 * @returns The points with data, in order.
 * @throws {Error} If REData fails in any of the requests.
 */
export const requestServices = async (
  query: AdjustmentServicesQuery,
  today: string,
): Promise<readonly ServicesPoint[]> => {
  const { period, granularity } = query;
  const years = splitByPoint(period, 'year');

  const requests = [
    ...slowWidgetsFromTheSlowest.flatMap((widget) =>
      years.map((year) => ({ widget, period: year })),
    ),
    ...fastWidgets.map((widget) => ({ widget, period })),
  ];

  const answers = await Promise.all(
    requests.map(async (request) =>
      requestIndicators(`mercados/${request.widget}`, { period: request.period, granularity }),
    ),
  );

  const indicators = answers.flat();

  return listPoints(indicators).map(({ day, time }) => {
    const lastDay = lastDayOf(day, granularity);

    return {
      time,
      elapsed: { start: day, end: lastDay < today ? lastDay : today },
      figures: readFigures(indicators, day),
    };
  });
};
