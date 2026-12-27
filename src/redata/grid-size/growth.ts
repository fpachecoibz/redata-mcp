import { sum, toPercentage } from '../shared/numbers.ts';
import type { GridSize } from './grid-size.schema.ts';
import { lineVoltageSchema } from './line-voltage.schema.ts';
import type { LengthPoint } from './published-lengths.ts';

const subtract = (last: number | undefined, first: number | undefined) =>
  last === undefined || first === undefined ? undefined : sum([last, -first]);

/**
 * Calculates how much the grid grew between the first and the last year.
 *
 * @param points - Lengths of the years with data, in order.
 * @returns The growth in kilometers and in %, or nothing when there are not two years to compare.
 */
export const calculateGrowth = (points: readonly LengthPoint[]): GridSize['growth'] => {
  const [first] = points;
  const last = points.at(-1);

  if (!first || !last || first === last) {
    return undefined;
  }

  const length = subtract(last.length, first.length);

  return {
    length,
    percentage:
      length === undefined || first.length === undefined
        ? undefined
        : toPercentage(length, first.length),
    voltages: Object.fromEntries(
      lineVoltageSchema.options.flatMap((voltage) => {
        const growth = subtract(last.voltages[voltage], first.voltages[voltage]);

        return growth === undefined ? [] : [[voltage, growth] as const];
      }),
    ),
  };
};
