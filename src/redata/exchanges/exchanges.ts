import { hasDetailedPoints } from '../shared/detail.ts';
import type { Granularity } from '../shared/granularity.schema.ts';
import { checkPeriod } from '../shared/limits.ts';
import { sum } from '../shared/numbers.ts';
import type { Period } from '../shared/period.schema.ts';
import { getToday } from '../shared/periods.ts';
import type { CountryOrAll } from './country-or-all.schema.ts';
import { countrySchema } from './country.schema.ts';
import type { Exchanges } from './exchanges.schema.ts';
import { requestFlows } from './flows.ts';
import type { Flow } from './flows.ts';
import { findGaps, isPartial } from './gaps.ts';
import { explainPublication, findFirstRecentDay, requestPublication } from './publication.ts';
import type { Publication } from './publication.ts';

/**
 * Country, period and granularity of the exchanges to get.
 */
export type ExchangesQuery = Readonly<{
  /**
   * Country on the other side of the border, or all of them.
   */
  country: CountryOrAll;

  /**
   * Range of days the exchanges cover.
   */
  period: Period;

  /**
   * Size of each point.
   */
  granularity: Granularity;
}>;

const addUp = (flows: readonly Flow[]) => {
  const sumOf = (direction: Flow['direction']) => {
    const values = flows.filter((flow) => flow.direction === direction).map(({ value }) => value);

    return values.length > 0 ? sum(values) : undefined;
  };

  const imports = sumOf('imports');
  const exports = sumOf('exports');
  const netImports =
    imports === undefined || exports === undefined ? undefined : sum([imports, -exports]);

  return { imports, exports, netImports };
};

const addUpByCountry = (flows: readonly Flow[]) =>
  Object.fromEntries(
    [...Map.groupBy(flows, ({ country }) => country)].map(([country, flowsOfCountry]) => [
      country,
      addUp(flowsOfCountry),
    ]),
  );

const groupByPoint = (flows: readonly Flow[]) => {
  const times = new Map(flows.map(({ day, time }) => [day, time]));
  const flowsByDay = Map.groupBy(flows, ({ day }) => day);

  return [...times]
    .map(([day, time]) => ({ day, time, flowsOfPoint: flowsByDay.get(day) ?? [] }))
    .toSorted((a, b) => a.day.localeCompare(b.day));
};

const firstReliableDay = '2011-01-01';

const firstDays: Readonly<Record<Granularity, string>> = {
  day: '2011-01-01',
  month: '1990-01-01',
  year: '1990-01-01',
};

const noDataError = (query: ExchangesQuery, publication: Publication | undefined) => {
  const { country, period, granularity } = query;
  const noData = `There is no exchange data for "${country}" from ${period.start} to ${period.end}`;
  const isPending = publication !== undefined && period.start >= publication.firstPendingDay;

  return new Error(
    isPending
      ? `${noData} yet. ${explainPublication(publication, granularity)}`
      : `${noData}. Use other dates.`,
  );
};

/**
 * Gets the electricity that crossed the borders of Spain over a period.
 *
 * @param query - Country, period and granularity.
 * @returns The exchanges, in MWh.
 * @throws {Error} If the period is not supported, there is no data, or REData fails.
 */
export const getExchanges = async (query: ExchangesQuery): Promise<Exchanges> => {
  const { country, period, granularity } = query;
  const today = getToday();

  checkPeriod(period, granularity, today, {
    name: 'Exchange data',
    firstDay: firstDays[granularity],
    isDaily: period.start >= firstDays.day,
  });

  const countries = country === 'all' ? countrySchema.options : [country];
  const firstRecentDay = findFirstRecentDay(today);
  const isRecent = period.end >= firstRecentDay;
  const mayHideDaysNotPublished = isRecent && granularity !== 'day';

  const [flowsByCountry, publication] = await Promise.all([
    Promise.all(countries.map((asked) => requestFlows(asked, period, granularity))),
    mayHideDaysNotPublished ? requestPublication(today) : undefined,
  ]);

  const flows = flowsByCountry.flat();

  if (flows.length === 0) {
    throw noDataError(
      query,
      isRecent ? (publication ?? (await requestPublication(today))) : undefined,
    );
  }

  const missing = countries.flatMap((asked) =>
    findGaps(
      asked,
      flows.filter((flow) => flow.country === asked),
      { period, granularity, firstRecentDay, firstPendingDay: publication?.firstPendingDay },
    ),
  );

  const isAll = country === 'all';
  const isDetailed = isAll && hasDetailedPoints(period, granularity);

  const describePoint = (day: string, time: string, flowsOfPoint: readonly Flow[]) => ({
    time,
    ...addUp(flowsOfPoint),
    ...(isDetailed && { countries: addUpByCountry(flowsOfPoint) }),
    ...(isPartial(day, granularity, missing) && { partial: true as const }),
  });

  return {
    ...query,
    unit: 'MWh',
    ...(period.start < firstReliableDay && { approximate: true }),
    total: addUp(flows),
    ...(isAll && { countries: addUpByCountry(flows) }),
    points: groupByPoint(flows).map(({ day, time, flowsOfPoint }) =>
      describePoint(day, time, flowsOfPoint),
    ),
    missing,
  };
};
