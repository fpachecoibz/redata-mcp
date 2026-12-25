import { dayOf, hourOf } from '../shared/hours.ts';
import { sum } from '../shared/numbers.ts';
import type { Period } from '../shared/period.schema.ts';
import { addDays } from '../shared/periods.ts';
import { noDataError } from '../shared/publication.ts';
import { requestIndicators } from '../shared/request.ts';
import type { Indicator } from '../shared/request.ts';

const firstDayWithSelfConsumption = '2025-12-11';

const findBasis = ({ start, end }: Period) => {
  if (start >= firstDayWithSelfConsumption) {
    return 'real_time_with_self_consumption';
  }

  if (end < firstDayWithSelfConsumption) {
    return 'real_time';
  }

  throw new Error(
    `By hour, the demand of "spain" includes an estimate of self-consumption since ${firstDayWithSelfConsumption}, so its figures from before and after are not comparable. Ask for them in two calls: ${start} to ${addDays(firstDayWithSelfConsumption, -1)}, and ${firstDayWithSelfConsumption} to ${end}.`,
  );
};

const requestMeasurements = async (period: Period) => {
  const indicators = await requestIndicators('demanda/demanda-tiempo-real', {
    period,
    granularity: 'hour',
  });

  return indicators.find(({ id }) => id === '2037')?.points ?? [];
};

const measurementsPerHour = 12;

const minMeasurementsForAverage = 6;

const findPoint = (time: string, powers: readonly number[], currentHour: string) => {
  if (time === currentHour) {
    return { time, demand: Math.round(sum(powers) / measurementsPerHour), partial: true as const };
  }

  return powers.length >= minMeasurementsForAverage
    ? { time, demand: Math.round(sum(powers) / powers.length) }
    : undefined;
};

const findCurrent = (measurements: Indicator['points'], today: string) => {
  const last = measurements.at(-1);

  return last?.day === today
    ? { time: last.time, power: last.value, unit: 'MW' as const }
    : undefined;
};

const noMeasurementsError = (period: Period, today: string) =>
  period.start === today
    ? new Error(
        `There is no demand data for "spain" on ${today} yet. By hour, it appears a few minutes after it happens. Try again in a few minutes, or use earlier dates.`,
      )
    : noDataError({ region: 'spain', period }, 'demand');

/**
 * Gets the demand of Spain by hour, from its real-time measurements.
 *
 * @param period - Range of days.
 * @param currentHour - Start of the hour in progress.
 * @returns The demand of each hour with data, in MWh, and the demand right now, in MW, when the
 * period includes today.
 * @throws {Error} If what the measurements include changes in the period, there are none, or REData
 * fails.
 */
export const getRealTimeDemand = async (period: Period, currentHour: string) => {
  const basis = findBasis(period);
  const today = dayOf(currentHour);
  const measurements = await requestMeasurements(period);
  const measurementsByHour = Map.groupBy(measurements, ({ time }) => hourOf(time));

  const points = [...measurementsByHour]
    .map(([hour, found]) =>
      findPoint(
        hour,
        found.map(({ value }) => value),
        currentHour,
      ),
    )
    .filter((point) => point !== undefined);

  if (points.length === 0) {
    throw noMeasurementsError(period, today);
  }

  return { basis, current: findCurrent(measurements, today), points } as const;
};
