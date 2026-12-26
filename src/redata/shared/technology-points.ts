import { sum } from './numbers.ts';
import type { IndicatorInParts } from './request-in-parts.ts';
import { technologySchema } from './technology.schema.ts';
import type { Technology } from './technology.schema.ts';

/**
 * Figures of a point, by technology.
 */
export type TechnologyPoint = Readonly<{
  /**
   * First day of the point, as YYYY-MM-DD.
   */
  day: string;

  /**
   * Start of the point, in ISO 8601 with the Madrid offset.
   */
  time: string;

  /**
   * Figure of all the technologies together, as REData gives it.
   */
  total: number;

  /**
   * Whether it is of a day that was not over at the last update of REData, which only the points by
   * day tell.
   */
  isUnfinished: boolean;

  /**
   * Figure of each technology that has data in the point.
   */
  parts: ReadonlyArray<
    Readonly<{
      /**
       * The technology.
       */
      technology: Technology;

      /**
       * Its figure.
       */
      value: number;
    }>
  >;
}>;

/**
 * Codes of the indicators of a widget with figures by technology.
 */
type WidgetCodes = Readonly<{
  /**
   * Code of the total.
   */
  total: string;

  /**
   * Code of each technology that the widget has.
   */
  technologies: Readonly<Partial<Record<Technology, string>>>;
}>;

/**
 * Joins the indicators of a widget into points.
 *
 * @param indicators - Indicators of the widget.
 * @param codes - Codes of the total and of each technology.
 * @returns The points that have a total, in the order of REData.
 */
export const joinByPoint = (
  indicators: readonly IndicatorInParts[],
  codes: WidgetCodes,
): readonly TechnologyPoint[] => {
  const pointsOf = (code: string | undefined) =>
    indicators.find(({ id }) => id === code)?.points ?? [];

  const possiblyLateSeries = technologySchema.options.map((technology) => ({
    technology,
    values: new Map(pointsOf(codes.technologies[technology]).map(({ day, value }) => [day, value])),
  }));

  return pointsOf(codes.total).map(({ day, time, value, isUnfinished }) => ({
    day,
    time,
    total: value,
    isUnfinished,
    parts: possiblyLateSeries.flatMap(({ technology, values }) => {
      const part = values.get(day);

      return part === undefined ? [] : [{ technology, value: part }];
    }),
  }));
};

/**
 * Adds up the figures of each technology.
 *
 * @param points - Points to add up.
 * @returns Each technology with data in some point, and its sum.
 */
export const sumByTechnology = (
  points: readonly TechnologyPoint[],
): ReadonlyArray<readonly [Technology, number]> => {
  const parts = points.flatMap((point) => point.parts);

  return technologySchema.options.flatMap((technology) => {
    const values = parts.filter((part) => part.technology === technology).map(({ value }) => value);

    return values.length > 0 ? [[technology, sum(values)] as const] : [];
  });
};
