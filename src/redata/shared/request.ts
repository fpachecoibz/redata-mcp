import { bodySchema } from './body.schema.ts';
import type { Body } from './body.schema.ts';
import { errorSchema } from './error.schema.ts';
import type { Granularity } from './granularity.schema.ts';
import { addMadridOffset } from './hours.ts';
import { findLifetime, recall, remember } from './memory.ts';
import type { Period } from './period.schema.ts';
import { firstDayOf } from './periods.ts';
import type { Region } from './region.schema.ts';
import { scopesDecidedByUncheckedGeoIds } from './scopes.ts';
import { notAvailable, sendWithinCall } from './send.ts';
import type { Answer } from './send.ts';
import type { Values } from './values.schema.ts';

const noDataCause = 'No hay datos';

const isNoData = (body: unknown) => {
  const { data } = errorSchema.safeParse(body);

  return data?.errors.some(({ description }) => description.startsWith(noDataCause)) ?? false;
};

const unexpected =
  'The data source (REData) gave an unexpected answer. The problem is not in the request, and changing it will not help.';

const parseIfJson = (text: string): unknown => {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
};

/**
 * Series of values of a widget.
 */
export type Indicator = Readonly<{
  /**
   * Code of the indicator.
   */
  id: string;

  /**
   * When REData last recalculated the first month of the points, even if they go on to another, in
   * ISO 8601 with the Madrid offset.
   */
  lastUpdate: string | undefined;

  /**
   * Values over time, in order.
   */
  points: ReadonlyArray<
    Readonly<{
      /**
       * First day of the point in Madrid, as YYYY-MM-DD.
       */
      day: string;

      /**
       * Start of the point, in ISO 8601 with the Madrid offset.
       */
      time: string;

      /**
       * The figure, in the unit of the indicator.
       */
      value: number;
    }>
  >;

  /**
   * All-time records of winter and summer, usually outside the period, empty except in the widgets of
   * peaks.
   */
  records: Readonly<Record<'winter' | 'summer', Indicator['points']>>;
}>;

const hasOffset = (datetime: string) => /(?:Z|[+-]\d{2}:\d{2})$/.test(datetime);

const toTime = (datetime: string) =>
  hasOffset(datetime) ? datetime.replace(/\.\d+/, '') : addMadridOffset(datetime.slice(0, 16));

const toPoints = (values: Values): Indicator['points'] =>
  values.map(({ datetime, value }) => ({
    day: datetime.slice(0, 10),
    time: toTime(datetime),
    value,
  }));

const takeOutOfGroups = ({ included }: Body) =>
  included.flatMap((item) => ('id' in item ? [item] : item.attributes.content));

/**
 * What a widget is asked for.
 */
type WidgetQuery = Readonly<{
  /**
   * Part of Spain the data is about, absent for the widgets that have only one.
   */
  region?: Region;

  /**
   * Range of days the data covers.
   */
  period: Period;

  /**
   * Size of each point.
   */
  granularity: Granularity | 'hour';
}>;

const leaveOutDaysNotAskedFor = (
  points: Indicator['points'],
  { period, granularity }: WidgetQuery,
) => {
  const { start, end } = period;
  const firstPossibleDay = granularity === 'year' ? firstDayOf(start, granularity) : start;

  return points.filter(({ day }) => day >= firstPossibleDay && day <= end);
};

const readIndicators = (url: URL, { status, text }: Answer): readonly Indicator[] => {
  const body = parseIfJson(text);

  if (status === 502 && isNoData(body)) {
    return [];
  }

  if (status === 403 || status === 429 || status >= 500) {
    throw new Error(notAvailable);
  }

  const { data } = bodySchema.safeParse(body);

  if (status !== 200 || !data) {
    console.error(
      `Unexpected answer from REData: ${status} to ${url.href}\n${text.slice(0, 1000)}`,
    );

    throw new Error(unexpected);
  }

  return takeOutOfGroups(data).map(({ id, attributes }) => ({
    id,
    lastUpdate: attributes['last-update'],
    points: toPoints(attributes.values),
    records: {
      winter: toPoints(attributes.maxValueWinter ?? []),
      summer: toPoints(attributes.maxValueSummer ?? []),
    },
  }));
};

/**
 * Requests a widget whose points can be of days before the period, such as the record in force at the
 * end of it, with a single request, or none if its answer is still remembered.
 *
 * @param widget - Path of the widget: its category and its name.
 * @param query - Region, period and granularity to ask for.
 * @returns The indicators of the widget that have data, if any, with every point that REData gives.
 * @throws {Error} If REData fails, or cannot take the request and answer it before the deadline of
 * the call.
 */
export const requestIndicatorsOfAnyDay = async (
  widget: string,
  query: WidgetQuery,
): Promise<readonly Indicator[]> => {
  const { region, period, granularity } = query;
  const scope = region && scopesDecidedByUncheckedGeoIds[region];

  const url = new URL(`https://apidatos.ree.es/es/datos/${widget}`);

  url.searchParams.set('start_date', `${period.start}T00:00`);
  url.searchParams.set('end_date', `${period.end}T23:59`);
  url.searchParams.set('time_trunc', granularity);

  if (scope) {
    url.searchParams.set('geo_trunc', 'electric_system');
    url.searchParams.set('geo_limit', scope.geoLimit);
    url.searchParams.set('geo_ids', scope.geoIds);
  }

  const remembered = recall(url.href);

  if (remembered) {
    return readIndicators(url, remembered);
  }

  const lifetime = findLifetime(period.end);

  return sendWithinCall(url, (answer) => {
    const indicators = readIndicators(url, answer);

    remember(url.href, answer, lifetime);

    return indicators;
  });
};

/**
 * Requests a widget to REData, with a single request, or none if its answer is still remembered.
 *
 * @param widget - Path of the widget: its category and its name.
 * @param query - Region, period and granularity of the data.
 * @returns The indicators of the widget that have data, if any, with the points of the period.
 * @throws {Error} If REData fails, or cannot take the request and answer it before the deadline of
 * the call.
 */
export const requestIndicators = async (
  widget: string,
  query: WidgetQuery,
): Promise<readonly Indicator[]> => {
  const indicators = await requestIndicatorsOfAnyDay(widget, query);

  return indicators.map(({ id, lastUpdate, points, records }) => ({
    id,
    lastUpdate,
    points: leaveOutDaysNotAskedFor(points, query),
    records,
  }));
};
