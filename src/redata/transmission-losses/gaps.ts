import type { Period } from '../shared/period.schema.ts';
import { findMissing, splitByPoint } from '../shared/periods.ts';
import type { GridSystem } from './grid-system.schema.ts';
import type { Piece } from './published-losses.ts';
import type { TransmissionLosses } from './transmission-losses.schema.ts';

const listDays = ({ days }: Piece) =>
  splitByPoint(days, 'day').map(({ start }) => ({ day: start }));

/**
 * Finds the days of a period with no losses published of a system.
 *
 * @param period - Range of days to look at.
 * @param system - Electricity system to look for.
 * @param pieces - Pieces of the period with losses, in order.
 * @returns The days it lacks, in order, with those in a row joined.
 */
export const findGaps = (
  period: Period,
  system: GridSystem,
  pieces: readonly Piece[],
): TransmissionLosses['missing'] => {
  const piecesWithLosses = pieces.filter(({ systems }) =>
    systems.some((figures) => figures.system === system && figures.losses !== undefined),
  );

  return findMissing(period, 'day', piecesWithLosses.flatMap(listDays)).map(({ start, end }) => ({
    region: system,
    start,
    end,
  }));
};
