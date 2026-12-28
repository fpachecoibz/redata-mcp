import { asCall } from '../shared/call.ts';
import type { Granularity } from '../shared/granularity.schema.ts';
import { addMadridOffset } from '../shared/hours.ts';
import { checkPeriod } from '../shared/limits.ts';
import { sum, sumWithoutRounding } from '../shared/numbers.ts';
import { firstDayOf, getToday, lastDayOf, overlapsPoint } from '../shared/periods.ts';
import { noLateDataError } from '../shared/publication.ts';
import { findGaps } from './gaps.ts';
import { gridSystemSchema } from './grid-system.schema.ts';
import { requestPublication } from './publication.ts';
import { requestPieces } from './published-losses.ts';
import type { Piece } from './published-losses.ts';
import type { TransmissionLossesQuery } from './requests.ts';
import { takeComparable } from './systems.ts';
import type { TransmissionLosses } from './transmission-losses.schema.ts';

const roundToTwoDecimals = (value: number) => Math.round(value * 100) / 100;

const addUp = (pieces: readonly Piece[]) => {
  const comparable = pieces.flatMap(({ systems }) => takeComparable(systems));
  const lost = sumWithoutRounding(comparable.map(({ losses }) => losses));
  const demanded = sumWithoutRounding(comparable.map(({ demand }) => demand));

  return {
    losses: sum(pieces.map(({ losses }) => losses)),
    ...(demanded !== 0 && { percentage: roundToTwoDecimals((lost / demanded) * 100) }),
  };
};

const findMax = (points: TransmissionLosses['points']) => {
  const wholePoints = points.filter(({ partial }) => !partial);
  const [firstPoint] = wholePoints;

  return (
    firstPoint &&
    wholePoints.reduce((max, point) => (point.losses > max.losses ? point : max), firstPoint)
  );
};

const firstDays: Readonly<Record<Granularity, string>> = {
  day: '2014-01-01',
  month: '2006-01-01',
  year: '2006-01-01',
};

/**
 * Gets the electricity lost in the transmission grid of a region over a period.
 *
 * @param query - Region, period and granularity.
 * @returns The losses, in MWh, and their percentage of the demand.
 * @throws {Error} If the period is not supported, there is no data, or REData fails.
 */
export const getTransmissionLosses = asCall(
  async (query: TransmissionLossesQuery): Promise<TransmissionLosses> => {
    const { region, period, granularity } = query;
    const today = getToday();
    const name = `data on transmission losses for "${region}"`;

    checkPeriod(period, granularity, today, {
      name: `The ${name}`,
      firstDay: firstDays[granularity],
      isDaily: period.start >= firstDays.day,
    });

    const pieces = await requestPieces(query, today);

    if (pieces.length === 0) {
      throw noLateDataError(
        {
          name,
          delay:
            'Losses are published about two weeks late, and those of the Canary Islands about two months late',
        },
        query,
        await requestPublication(query, today),
      );
    }

    const systems = region === 'spain' ? gridSystemSchema.options : [region];
    const missing = systems.flatMap((system) => findGaps(period, system, pieces));

    const isPartial = (day: string) =>
      lastDayOf(day, granularity) >= today ||
      missing.some((gap) => overlapsPoint(gap, day, granularity));

    const describePoint = (day: string, piecesOfPoint: readonly Piece[]) => ({
      time: addMadridOffset(`${day}T00:00`),
      ...addUp(piecesOfPoint),
      ...(isPartial(day) && { partial: true as const }),
    });

    const piecesByPoint = Map.groupBy(pieces, ({ days }) => firstDayOf(days.start, granularity));

    const points = [...piecesByPoint].map(([day, piecesOfPoint]) =>
      describePoint(day, piecesOfPoint),
    );

    const isPartialTotal = missing.length > 0 || points.some(({ partial }) => partial);
    const max = findMax(points);

    return {
      ...query,
      unit: 'MWh',
      total: { ...addUp(pieces), ...(isPartialTotal && { partial: true }) },
      ...(max && { max }),
      points,
      missing,
    };
  },
);
