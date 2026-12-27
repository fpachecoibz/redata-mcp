import { addMadridOffset } from '../shared/hours.ts';
import { sumIfComplete, sumPublished, sumWithoutRounding } from '../shared/numbers.ts';
import type { Period } from '../shared/period.schema.ts';
import { addDays } from '../shared/periods.ts';
import type {
  ByDirection,
  PricedEnergy,
  ServicesFigures,
  ServicesPoint,
} from './published-services.ts';

/**
 * Figure and how much it counts in an average.
 */
type WeightedFigure = Readonly<{
  /**
   * The figure, absent when it is not published.
   */
  figure: number | undefined;

  /**
   * How much it counts.
   */
  weight: number;
}>;

const averageIfComplete = (parts: readonly WeightedFigure[]) => {
  const totalWeight = sumWithoutRounding(parts.map(({ weight }) => weight));

  if (totalWeight === 0 || parts.some(({ figure }) => figure === undefined)) {
    return undefined;
  }

  return sumWithoutRounding(parts.map(({ figure = 0, weight }) => figure * weight)) / totalWeight;
};

const joinEnergy = (parts: ReadonlyArray<PricedEnergy | undefined>): PricedEnergy | undefined => {
  const energy = sumPublished(parts.map((part) => part?.energy));

  const price = averageIfComplete(
    parts.flatMap((part) => (part?.energy ? [{ figure: part.price, weight: part.energy }] : [])),
  );

  return energy === undefined ? undefined : { energy, price };
};

const joinEnergyWithoutPrice = (
  parts: ReadonlyArray<PricedEnergy | undefined>,
): PricedEnergy | undefined => {
  const energy = sumPublished(parts.map((part) => part?.energy));

  return energy === undefined ? undefined : { energy, price: undefined };
};

const joinDirections = <Figure, Joined>(
  parts: ReadonlyArray<ByDirection<Figure>>,
  join: (figures: ReadonlyArray<Figure | undefined>) => Joined | undefined,
): ByDirection<Joined> => ({
  upward: join(parts.map(({ upward }) => upward)),
  downward: join(parts.map(({ downward }) => downward)),
});

const startOfDay = (day: string) => Date.parse(addMadridOffset(`${day}T00:00`));

const hourInMilliseconds = 3_600_000;

const countHours = ({ start, end }: Period) =>
  (startOfDay(addDays(end, 1)) - startOfDay(start)) / hourInMilliseconds;

const joinSeveral = (points: readonly ServicesPoint[]): ServicesFigures => {
  const hours = points.map(({ elapsed }) => countHours(elapsed));

  const averageOverHours = (figures: ReadonlyArray<number | undefined>) =>
    averageIfComplete(figures.map((figure, index) => ({ figure, weight: hours[index] ?? 0 })));

  const listOf = <Name extends keyof ServicesFigures>(name: Name) =>
    points.map(({ figures }) => figures[name]);

  return {
    totalEnergy: sumIfComplete(listOf('totalEnergy')),
    totalChange: undefined,
    balancing: joinDirections(listOf('balancing'), sumIfComplete),
    constraints: joinDirections(listOf('constraints'), sumIfComplete),
    dailySchedule: joinDirections(listOf('dailySchedule'), joinEnergyWithoutPrice),
    realTime: joinDirections(listOf('realTime'), joinEnergy),
    reservePower: joinDirections(listOf('reservePower'), averageOverHours),
    reservePrice: undefined,
    secondaryEnergy: joinDirections(listOf('secondaryEnergy'), joinEnergy),
    tertiaryEnergy: joinDirections(listOf('tertiaryEnergy'), joinEnergy),
    deviations: joinEnergy(listOf('deviations')),
    deviationPrices: { upward: undefined, downward: undefined },
    additionalReserve: joinEnergy(listOf('additionalReserve')),
  };
};

/**
 * Joins the figures of the points of a period: adds up their energy, and averages the prices by
 * energy and the power by hours. What cannot be averaged exactly is left out.
 *
 * @param points - Points with data.
 * @returns The figures of all of them together, which for a single point are its own.
 */
export const joinPoints = (points: readonly ServicesPoint[]): ServicesFigures => {
  const [first, ...others] = points;

  return first && others.length === 0 ? first.figures : joinSeveral(points);
};
