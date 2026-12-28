import { dayOf, hourOf } from '../shared/hours.ts';
import type { Period } from '../shared/period.schema.ts';
import { addDays } from '../shared/periods.ts';
import { adviseEarlierPeriod } from '../shared/publication.ts';
import { requestRealTimeDemand } from '../shared/real-time-demand.ts';

const requestLastHour = async (today: string) => {
  const { forecast } = await requestRealTimeDemand({ start: today, end: addDays(today, 1) });
  const last = forecast.at(-1);

  return last && hourOf(last.time);
};

/**
 * Creates the error for a period with no data at all, after asking how far the forecast reaches when
 * the period is still to come.
 *
 * @param period - Range of days with no data.
 * @param today - Current day.
 * @returns The error, to be thrown.
 * @throws {Error} If REData fails.
 */
export const requestNoDataError = async (period: Period, today: string) => {
  const { start, end } = period;

  if (end < today) {
    return new Error(
      `There is no data on the demand of Spain or its forecast from ${start} to ${end}. Use other dates.`,
    );
  }

  const noForecast = `There is no demand forecast from ${start} to ${end} yet`;
  const lastHour = start > today ? await requestLastHour(today) : undefined;

  return new Error(
    lastHour
      ? `${noForecast}. It only reaches some hours ahead of now: the last hour with a forecast is ${lastHour}. ${adviseEarlierPeriod(dayOf(lastHour), 'day')}`
      : `${noForecast}, and none for today, ${today}, either. Try again later, or use earlier dates.`,
  );
};
