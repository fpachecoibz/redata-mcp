import { asCall } from '../shared/call.ts';
import { hasDetailedPoints } from '../shared/detail.ts';
import type { Granularity } from '../shared/granularity.schema.ts';
import { checkPeriod } from '../shared/limits.ts';
import type { Period } from '../shared/period.schema.ts';
import { getToday } from '../shared/periods.ts';
import { noLateDataError } from '../shared/publication.ts';
import type { CountryOrAll } from './country-or-all.schema.ts';
import { countrySchema } from './country.schema.ts';
import type { ExchangeKind } from './exchange-kind.schema.ts';
import type { Exchanges } from './exchanges.schema.ts';
import { addUp, addUpByCountry } from './figures.ts';
import { requestFlows } from './flows.ts';
import type { Flow } from './flows.ts';
import { findGaps, isPartial } from './gaps.ts';
import type { LineOrAll } from './line-or-all.schema.ts';
import { addUpByLine } from './line-totals.ts';
import { borderLines, requestFlowsByLine, requestFlowsOfLine } from './lines.ts';
import { requestPhysicalPublication, requestPublication } from './publication.ts';

/**
 * Country, kind, power line, period and granularity of the exchanges to get.
 */
export type ExchangesQuery = Readonly<{
  /**
   * Country on the other side of the border, or all of them, which with one line stands for the
   * country of the line.
   */
  country: CountryOrAll;

  /**
   * What the figures measure, the physical exchanges by default.
   */
  kind?: ExchangeKind;

  /**
   * Power line that the exchanges go through, or all those with the country, absent for the exchanges
   * of the borders alone.
   */
  line?: LineOrAll | undefined;

  /**
   * Range of days the exchanges cover.
   */
  period: Period;

  /**
   * Size of each point.
   */
  granularity: Granularity;
}>;

/**
 * What sets a kind of exchanges apart when a query is checked.
 */
type DataSeries = Readonly<{
  /**
   * Name of the data, to start a sentence with.
   */
  title: string;

  /**
   * Name of the data, to go in the middle of a sentence.
   */
  name: string;

  /**
   * How late it is published, to start a sentence with.
   */
  delay: string;

  /**
   * First day with data, as YYYY-MM-DD.
   */
  firstDays: Readonly<Record<Granularity, string>>;
}>;

const dataSeries: Readonly<Record<ExchangeKind, DataSeries>> = {
  physical: {
    title: 'Exchange data',
    name: 'exchange data',
    delay: 'Exchanges are published about two weeks late',
    firstDays: { day: '2011-01-01', month: '1990-01-01', year: '1990-01-01' },
  },
  scheduled: {
    title: 'Scheduled exchange data',
    name: 'scheduled exchange data',
    delay: 'Scheduled exchanges are published up to today',
    firstDays: { day: '2014-01-01', month: '2014-01-01', year: '2014-01-01' },
  },
};

const findCountry = ({ country, kind, line }: ExchangesQuery): CountryOrAll => {
  if (!line) {
    return country;
  }

  if (kind === 'scheduled') {
    throw new Error(
      'There are no scheduled exchanges by line. Use kind "physical", or leave "line" out.',
    );
  }

  if (line === 'all') {
    if (country === 'all') {
      throw new Error(
        'With "all" as "line", "country" must be one country: "france", "portugal", "morocco" or "andorra".',
      );
    }

    return country;
  }

  const { country: countryOfLine } = borderLines[line];

  if (country !== 'all' && country !== countryOfLine) {
    throw new Error(
      `The line "${line}" is with "${countryOfLine}", not with "${country}". Use "${countryOfLine}" as "country", or leave it out.`,
    );
  }

  return countryOfLine;
};

const groupByPoint = (flows: readonly Flow[]) => {
  const times = new Map(flows.map(({ day, time }) => [day, time]));
  const flowsByDay = Map.groupBy(flows, ({ day }) => day);

  return [...times]
    .map(([day, time]) => ({ day, time, flowsOfPoint: flowsByDay.get(day) ?? [] }))
    .toSorted((a, b) => a.day.localeCompare(b.day));
};

/**
 * Gets the electricity that Spain exchanged with other countries over a period.
 *
 * @param query - Country, kind, power line, period and granularity.
 * @returns The exchanges, in MWh.
 * @throws {Error} If the query is not supported, there is no data, or REData fails.
 */
export const getExchanges = asCall(async (query: ExchangesQuery): Promise<Exchanges> => {
  const { kind = 'physical', line, period, granularity } = query;
  const country = findCountry(query);
  const { title, name, delay, firstDays } = dataSeries[kind];
  const today = getToday();

  checkPeriod(period, granularity, today, {
    name: title,
    firstDay: firstDays[granularity],
    isDaily: period.start >= firstDays.day,
  });

  const oneLine = line === 'all' ? undefined : line;
  const isAll = country === 'all';
  const countries = isAll ? countrySchema.options : [country];

  const [flowsByRequest, flowsByLine, { firstRecentDay, reached, pendingDays }] = await Promise.all(
    [
      Promise.all(
        oneLine
          ? [requestFlowsOfLine(oneLine, period, granularity)]
          : countries.map((asked) => requestFlows(kind, asked, period, granularity)),
      ),
      line === 'all' && !isAll ? requestFlowsByLine(country, period, granularity) : undefined,
      requestPublication(kind, period, granularity, today),
    ],
  );

  const flows = flowsByRequest.flat();

  if (flows.length === 0) {
    throw noLateDataError(
      { name: `${name} for "${oneLine ?? country}"`, delay },
      query,
      reached ??
        (period.end >= firstRecentDay ? await requestPhysicalPublication(today) : undefined),
    );
  }

  const expected = {
    period,
    granularity,
    firstRecentDay,
    firstPendingDay: reached?.firstPendingDay,
  };

  const missing = countries.flatMap((asked) =>
    findGaps(
      asked,
      flows.filter((flow) => flow.country === asked),
      expected,
    ),
  );

  const isDetailed = isAll && hasDetailedPoints(period, granularity);

  const describePoint = (day: string, time: string, flowsOfPoint: readonly Flow[]) => ({
    time,
    ...addUp(flowsOfPoint),
    ...(isDetailed && { countries: addUpByCountry(flowsOfPoint) }),
    ...(isPartial(day, granularity, missing, pendingDays) && { partial: true as const }),
  });

  return {
    country,
    ...(kind === 'scheduled' && { kind }),
    ...(line && { line }),
    ...(oneLine && { name: borderLines[oneLine].name }),
    period,
    granularity,
    unit: 'MWh',
    total: addUp(flows),
    ...(isAll && { countries: addUpByCountry(flows) }),
    ...(flowsByLine && { lines: addUpByLine(flowsByLine, expected) }),
    points: groupByPoint(flows).map(({ day, time, flowsOfPoint }) =>
      describePoint(day, time, flowsOfPoint),
    ),
    missing,
  };
});
