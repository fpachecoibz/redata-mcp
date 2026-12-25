import { sum } from '../shared/numbers.ts';
import type { TechnologyPoint } from '../shared/technology-points.ts';

const isCoal = ({ technology }: TechnologyPoint['parts'][number]) => technology === 'coal';

/**
 * Corrects the coal of Spain with what the other technologies leave of the total, which is right
 * even when REData leaves the coal out or gives it wrong, as it does by day when the range has days
 * with and without internal combustion.
 *
 * @param emissions - Emissions of Spain.
 * @param generation - Generation of Spain in the same points.
 * @returns The emissions, with the coal corrected in the points where it generated electricity.
 */
export const correctNationalCoal = (
  emissions: readonly TechnologyPoint[],
  generation: readonly TechnologyPoint[],
): readonly TechnologyPoint[] => {
  const daysWithCoal = new Set(
    generation
      .filter(({ parts }) => parts.some((part) => isCoal(part) && part.value > 0))
      .map(({ day }) => day),
  );

  return emissions.map((point) => {
    const { day, time, total, parts } = point;
    const otherParts = parts.filter((part) => !isCoal(part));
    const coal = sum([total, ...otherParts.map(({ value }) => -value)]);
    const isMissingFromTotalToo = coal <= 0 && !parts.some(isCoal);

    return !daysWithCoal.has(day) || isMissingFromTotalToo
      ? point
      : { day, time, total, parts: [{ technology: 'coal', value: coal }, ...otherParts] };
  });
};
