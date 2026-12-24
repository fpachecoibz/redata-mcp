import { z } from 'zod';

import type { Query } from './model.ts';
import { scopes } from './scopes.ts';

// Missing data is absent, never null: both the indicators and the values with no data are left out.
/**
 * Body of a widget whose indicators are not in groups.
 */
const bodySchema = z.object({
  /**
   * Indicators of the widget.
   */
  included: z.array(
    z.object({
      /**
       * Code of the indicator.
       */
      id: z.string(),

      /**
       * Data of the indicator.
       */
      attributes: z.object({
        /**
         * Values over time, in order.
         */
        values: z.array(
          z.object({
            /**
             * The figure, in the unit of the indicator.
             */
            value: z.number(),

            /**
             * Start of the point, with milliseconds and the Madrid offset.
             */
            datetime: z.iso.datetime({ offset: true }),
          }),
        ),
      }),
    }),
  ),
});

/**
 * Body of a failed request.
 */
const errorSchema = z.object({
  /**
   * The error, alone in the list.
   */
  errors: z.array(
    z.object({
      // The title and the detail are the same in every error, so only this field tells them apart.
      /**
       * Cause of the error, in Spanish.
       */
      description: z.string(),
    }),
  ),
});

const isNoData = (body: unknown) => {
  const { data } = errorSchema.safeParse(body);

  return data?.errors.some(({ description }) => description.startsWith('No hay datos')) ?? false;
};

const notAvailable =
  'The data source (REData) is not available right now. The request is valid: try again in a few seconds.';

const tookTooLong =
  'The data source (REData) took too long to answer. The request is valid: try again, or use a shorter period.';

const unexpected =
  'The data source (REData) gave an unexpected answer. The problem is not in the request, and changing it will not help.';

// REData can take over 30 seconds, and MCP clients stop waiting for a tool after 60.
const timeout = 55_000;

const send = async (url: URL) => {
  const signal = AbortSignal.timeout(timeout);

  try {
    const response = await fetch(url, { signal });

    return { status: response.status, text: await response.text() };
  } catch (error) {
    throw new Error(signal.aborted ? tookTooLong : notAvailable, { cause: error });
  }
};

// The body of an error can be HTML.
const parseJson = (text: string): unknown => {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
};

/**
 * Series of values of a widget.
 */
type Indicator = Readonly<{
  /**
   * Code of the indicator.
   */
  id: string;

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
}>;

/**
 * Requests a widget to REData.
 *
 * @param widget - Path of the widget: its category and its name.
 * @param query - Region, period and granularity of the data.
 * @returns The indicators of the widget that have data, if any.
 */
export const requestIndicators = async (
  widget: string,
  query: Query,
): Promise<readonly Indicator[]> => {
  const { region, period, granularity } = query;
  const scope = scopes[region];

  const url = new URL(`https://apidatos.ree.es/es/datos/${widget}`);

  url.searchParams.set('start_date', `${period.start}T00:00`);
  url.searchParams.set('end_date', `${period.end}T23:59`);
  url.searchParams.set('time_trunc', granularity);

  if (scope) {
    url.searchParams.set('geo_trunc', 'electric_system');
    url.searchParams.set('geo_limit', scope.geoLimit);
    url.searchParams.set('geo_ids', scope.geoIds);
  }

  const { status, text } = await send(url);
  const body = parseJson(text);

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

  return data.included.map(({ id, attributes }) => ({
    id,
    // REData can give points outside the period: over long ranges by day, it adds those that are left
    // until the end of the month.
    points: attributes.values
      .map(({ datetime, value }) => ({
        day: datetime.slice(0, 10),
        time: datetime.replace(/\.\d+/, ''),
        value,
      }))
      .filter(({ day }) => day >= period.start && day <= period.end),
  }));
};
