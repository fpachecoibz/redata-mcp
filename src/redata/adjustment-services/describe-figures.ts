import { ifPublished, roundToCents, sum } from '../shared/numbers.ts';
import type { ByDirection, PricedEnergy, ServicesFigures } from './published-services.ts';

const roundToTenths = (figure: number) => Math.round(figure * 10) / 10 + 0;

const roundEnergy = (energy: number) => sum([energy]);

const describePricedEnergy = ({ energy, price }: PricedEnergy) => ({
  energy: roundEnergy(energy),
  price: ifPublished(price, roundToCents),
});

const describeDirections = <Figure, Description>(
  { upward, downward }: ByDirection<Figure>,
  describe: (figure: Figure) => Description,
) =>
  upward === undefined && downward === undefined
    ? undefined
    : { upward: ifPublished(upward, describe), downward: ifPublished(downward, describe) };

const isUsed = ({ upward, downward }: ByDirection<number>) =>
  [upward, downward].some((figure) => figure !== undefined && figure !== 0);

const describeService = (service: ByDirection<PricedEnergy>) =>
  isUsed({ upward: service.upward?.energy, downward: service.downward?.energy })
    ? describeDirections(service, describePricedEnergy)
    : undefined;

const describeTotal = ({ totalEnergy, totalChange }: ServicesFigures) =>
  totalEnergy === undefined && totalChange === undefined
    ? undefined
    : {
        energy: ifPublished(totalEnergy, roundEnergy),
        change: ifPublished(totalChange, roundToTenths),
      };

const describeConstraints = ({ constraints, ...figures }: ServicesFigures) => {
  const dailySchedule = describeService(figures.dailySchedule);
  const realTime = describeService(figures.realTime);

  return isUsed(constraints) || dailySchedule || realTime
    ? { energy: describeDirections(constraints, roundEnergy), dailySchedule, realTime }
    : undefined;
};

const describeReserve = ({ reservePower, reservePrice }: ServicesFigures) =>
  isUsed(reservePower)
    ? {
        power: {
          upward: ifPublished(reservePower.upward, roundToTenths),
          downward: ifPublished(reservePower.downward, roundToTenths),
        },
        price: ifPublished(reservePrice, roundToCents),
      }
    : undefined;

const describeDeviations = ({ deviations, deviationPrices }: ServicesFigures) =>
  deviations?.energy
    ? {
        energy: roundEnergy(deviations.energy),
        averagePrice: ifPublished(deviations.price, roundToCents),
        upwardPrice: ifPublished(deviationPrices.upward, roundToCents),
        downwardPrice: ifPublished(deviationPrices.downward, roundToCents),
      }
    : undefined;

/**
 * Puts figures in the shape of the domain model, rounded and without the services that moved no
 * energy.
 *
 * @param figures - Figures of a point, or of several together.
 * @returns The figures, by service.
 */
export const describeFigures = (figures: ServicesFigures) => ({
  total: describeTotal(figures),
  balancing: describeDirections(figures.balancing, roundEnergy),
  services: {
    technicalConstraints: describeConstraints(figures),
    secondaryReserve: describeReserve(figures),
    secondaryEnergy: describeService(figures.secondaryEnergy),
    tertiaryEnergy: describeService(figures.tertiaryEnergy),
    deviationManagement: describeDeviations(figures),
    additionalReserve: figures.additionalReserve?.energy
      ? describePricedEnergy(figures.additionalReserve)
      : undefined,
  },
});

/**
 * Tells whether the figures of a point have something to give.
 *
 * @param figures - Figures of the point.
 * @returns Whether some service moved energy, or there is a figure of all of them together.
 */
export const hasFigures = (figures: ServicesFigures) => {
  const { total, balancing, services } = describeFigures(figures);

  return [total, balancing, ...Object.values(services)].some((figure) => figure !== undefined);
};
