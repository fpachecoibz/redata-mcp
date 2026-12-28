import type { Period } from './period.schema.ts';

const madridHour = new Intl.DateTimeFormat('en-US', {
  timeZone: 'Europe/Madrid',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  hourCycle: 'h23',
  timeZoneName: 'longOffset',
});

const toMadridHour = (instant: Date) => {
  const { year, month, day, hour, timeZoneName } = Object.fromEntries(
    madridHour.formatToParts(instant).map(({ type, value }) => [type, value]),
  );

  return `${year}-${month}-${day}T${hour}:00:00${timeZoneName?.replace('GMT', '')}`;
};

const winterOffset = '+01:00';

/**
 * Adds the Madrid offset to a moment that comes without it.
 *
 * @param localTime - Moment in Madrid, in ISO 8601 and without seconds, such as `2026-09-01T00:00`.
 * @returns The same moment, in ISO 8601 with the Madrid offset. The hour that happens twice when the
 * clock changes is taken as the second one.
 */
export const addMadridOffset = (localTime: string) => {
  const instantWithinTheHour = new Date(`${localTime}${winterOffset}`);

  return `${localTime}:00${toMadridHour(instantWithinTheHour).slice(-winterOffset.length)}`;
};

/**
 * Replaces the offset of an hour when Madrid does not have it at that local hour, for the data that
 * comes with the right local hour and a wrong offset.
 *
 * @param time - Start of the hour, in ISO 8601 with an offset.
 * @returns The same local hour, in ISO 8601 with the Madrid offset. The two hours that share it when
 * the clock goes back stay apart, because Madrid has both offsets.
 */
export const correctOffset = (time: string) =>
  toMadridHour(new Date(time)) === time ? time : addMadridOffset(time.slice(0, 16));

/**
 * Gets the day that a moment belongs to.
 *
 * @param time - Moment, in ISO 8601 with the Madrid offset.
 * @returns The day in Madrid, as YYYY-MM-DD.
 */
export const dayOf = (time: string) => time.slice(0, 10);

const hourInMilliseconds = 3_600_000;

const largestMadridOffset = 2 * hourInMilliseconds;

/**
 * Lists the hours of a period, which are 23 or 25 on the days when the clock changes.
 *
 * @param period - Range of days to list.
 * @returns The start of each hour, in order, in ISO 8601 with the Madrid offset.
 */
export const listHours = (period: Period) => {
  const { start, end } = period;
  const first = Date.parse(start) - largestMadridOffset;
  const last = Date.parse(`${end}T23:00Z`);
  const count = (last - first) / hourInMilliseconds + 1;

  return Array.from({ length: count }, (_, index) =>
    toMadridHour(new Date(first + index * hourInMilliseconds)),
  ).filter((hour) => dayOf(hour) >= start && dayOf(hour) <= end);
};

/**
 * Run of hours in a row.
 */
type Run = {
  /**
   * Start of the first hour, in ISO 8601 with the Madrid offset.
   */
  firstHour: string;

  /**
   * Start of the last hour, included, in the same format.
   */
  lastHour: string;
};

/**
 * Finds the runs of hours in a row that meet a condition.
 *
 * @param hours - Hours to look at, in order and with none left out.
 * @param meetsCondition - Tells whether an hour meets it.
 * @returns The runs, in order.
 */
export const findRuns = (hours: readonly string[], meetsCondition: (hour: string) => boolean) => {
  const runs: Run[] = [];
  let run: Run | undefined;

  for (const hour of hours) {
    if (!meetsCondition(hour)) {
      run = undefined;
    } else if (run) {
      run.lastHour = hour;
    } else {
      run = { firstHour: hour, lastHour: hour };
      runs.push(run);
    }
  }

  return runs;
};

/**
 * Gets the hour that a moment belongs to.
 *
 * @param time - Moment, in ISO 8601 with the Madrid offset.
 * @returns The start of the hour, in the same format.
 */
export const hourOf = (time: string) => time.replace(/:\d{2}:\d{2}/, ':00:00');

/**
 * Gets the hour in progress.
 *
 * @returns Its start, in ISO 8601 with the Madrid offset.
 */
export const getCurrentHour = () => toMadridHour(new Date());
