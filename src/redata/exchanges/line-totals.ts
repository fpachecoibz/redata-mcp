import type { Exchanges } from './exchanges.schema.ts';
import { addUp } from './figures.ts';
import type { Flow } from './flows.ts';
import { findGaps } from './gaps.ts';
import type { ExpectedDays } from './gaps.ts';
import type { Line } from './line.schema.ts';
import { borderLines } from './lines.ts';

/**
 * Total of each power line in the answer.
 */
type LineTotals = NonNullable<Exchanges['lines']>;

const countCarried = ({ imports = 0, exports = 0 }: LineTotals[number]) => imports + exports;

/**
 * Adds up the electricity that went through each power line with a country.
 *
 * @param flowsByLine - Figures of each line.
 * @param expected - Days that the figures should cover.
 * @returns The lines with some figure, from the one that carried the most in both directions
 * together. Those that lack a figure for some day are partial.
 */
export const addUpByLine = (
  flowsByLine: ReadonlyMap<Line, readonly Flow[]>,
  expected: ExpectedDays,
): LineTotals => {
  const describeLine = (line: Line, flows: readonly Flow[]) => {
    const { country, name } = borderLines[line];
    const lacksDays = findGaps(country, flows, expected).length > 0;

    return { line, name, ...addUp(flows), ...(lacksDays && { partial: true as const }) };
  };

  return [...flowsByLine]
    .filter(([, flows]) => flows.length > 0)
    .map(([line, flows]) => describeLine(line, flows))
    .toSorted((a, b) => countCarried(b) - countCarried(a));
};
