import {
  afterEach,
  beforeEach,
  describe,
  expect,
  mock,
  setSystemTime,
  spyOn,
  test,
} from 'bun:test';

import { getEmissions } from '../index.ts';
import type { Period } from '../index.ts';

/**
 * Values of each indicator, by the start of the point.
 */
type Indicators = Readonly<Record<string, Readonly<Record<string, number>>>>;

const bodyWith = (indicators: Indicators) => ({
  included: Object.entries(indicators).map(([id, values]) => ({
    id,
    attributes: {
      values: Object.entries(values).map(([datetime, value]) => ({ value, datetime })),
    },
  })),
});

const emissionsWidget = '/es/datos/generacion/no-renovables-detalle-emisiones-CO2';
const generationWidget = '/es/datos/generacion/estructura-generacion';

const rangeOf = ({ searchParams }: URL): Period => ({
  start: searchParams.get('start_date')?.replace('T00:00', '') ?? '',
  end: searchParams.get('end_date')?.replace('T23:59', '') ?? '',
});

const respondFrom = (findIndicators: (widget: string, range: Period) => Indicators) => {
  const urls: URL[] = [];

  spyOn(globalThis, 'fetch').mockImplementation(
    Object.assign(
      async (input: string | URL | Request) => {
        const url = new URL(input instanceof Request ? input.url : input);

        urls.push(url);

        return Response.json(bodyWith(findIndicators(url.pathname, rangeOf(url))));
      },
      { preconnect: () => {} },
    ),
  );

  return urls;
};

const respondWith = (emissions: Indicators, generation: Indicators) =>
  respondFrom((widget) => (widget === emissionsWidget ? emissions : generation));

const rangesOf = (urls: readonly URL[], widget: string, granularity: string) =>
  urls
    .filter(
      ({ pathname, searchParams }) =>
        pathname === widget && searchParams.get('time_trunc') === granularity,
    )
    .map(rangeOf);

const nextDayOf = (day: string) =>
  new Date(Date.parse(day) + 86_400_000).toISOString().slice(0, 10);

const joinRangesInARow = (ranges: readonly Period[]) => {
  const joined: Period[] = [];

  for (const range of ranges.toSorted((a, b) => a.start.localeCompare(b.start))) {
    const last = joined.at(-1);

    if (last && nextDayOf(last.end) === range.start) {
      joined.splice(-1, 1, { start: last.start, end: range.end });
    } else {
      joined.push(range);
    }
  }

  return joined;
};

const january = { start: '2024-01-01', end: '2024-01-31' };
const januaryStart = '2024-01-01T00:00:00.000+01:00';

describe('getEmissions', () => {
  beforeEach(() => {
    setSystemTime(new Date('2026-12-24T12:00:00+01:00'));
  });

  afterEach(() => {
    mock.restore();
    setSystemTime();
  });

  test.each([
    ['mainland', 'peninsular', '8741'],
    ['canary_islands', 'canarias', '8742'],
    ['balearic_islands', 'baleares', '8743'],
    ['ceuta', 'ceuta', '8744'],
    ['melilla', 'melilla', '8745'],
  ] as const)(
    'asks for the emissions and the generation of %s with its geographic parameters',
    async (region, geoLimit, geoIds) => {
      const values = { [januaryStart]: 1000.5 };
      const urls = respondWith({ 'tCO2 eq.': values }, { '10296': values });

      await getEmissions({ region, period: january, granularity: 'month' });

      const query = `start_date=2024-01-01T00%3A00&end_date=2024-01-31T23%3A59&time_trunc=month&geo_trunc=electric_system&geo_limit=${geoLimit}&geo_ids=${geoIds}`;

      expect(urls.map(({ href }) => href).toSorted()).toEqual([
        `https://apidatos.ree.es${generationWidget}?${query}`,
        `https://apidatos.ree.es${emissionsWidget}?${query}`,
      ]);
    },
  );

  test('asks for Spain without geographic parameters', async () => {
    const values = { [januaryStart]: 1000.5 };
    const urls = respondWith({ 'tCO2 eq.': values }, { '10296': values });

    await getEmissions({ region: 'spain', period: january, granularity: 'month' });

    const query = 'start_date=2024-01-01T00%3A00&end_date=2024-01-31T23%3A59&time_trunc=month';

    expect(urls.map(({ href }) => href).toSorted()).toEqual([
      `https://apidatos.ree.es${generationWidget}?${query}`,
      `https://apidatos.ree.es${emissionsWidget}?${query}`,
    ]);
  });

  test('names the 8 technologies that emit', async () => {
    respondWith(
      {
        '10315': { [januaryStart]: 1 },
        '10316': { [januaryStart]: 2 },
        '10357': { [januaryStart]: 3 },
        '1583': { [januaryStart]: 4 },
        '1584': { [januaryStart]: 5 },
        '1587': { [januaryStart]: 6 },
        '10317': { [januaryStart]: 7 },
        '10318': { [januaryStart]: 72 },
        'tCO2 eq.': { [januaryStart]: 100 },
        MWh: { [januaryStart]: 0.1 },
      },
      { '10296': { [januaryStart]: 1000 } },
    );

    const { technologies } = await getEmissions({
      region: 'mainland',
      period: january,
      granularity: 'month',
    });

    expect(technologies).toEqual({
      coal: { emissions: 1, percentage: 1 },
      fuel_and_gas: { emissions: 2, percentage: 2 },
      internal_combustion: { emissions: 3, percentage: 3 },
      gas_turbine: { emissions: 4, percentage: 4 },
      steam_turbine: { emissions: 5, percentage: 5 },
      combined_cycle: { emissions: 6, percentage: 6 },
      cogeneration: { emissions: 7, percentage: 7 },
      non_renewable_waste: { emissions: 72, percentage: 72 },
    });
  });

  test('puts in order the days that REData gives out of order', async () => {
    const totals = {
      '2026-12-11T00:00:00.000+01:00': 89388.234,
      '2026-12-13T00:00:00.000+01:00': 106036.895,
      '2026-12-12T00:00:00.000+01:00': 83668.71,
    };

    respondWith({ 'tCO2 eq.': totals }, { '10296': totals });

    const { points } = await getEmissions({
      region: 'mainland',
      period: { start: '2026-12-11', end: '2026-12-13' },
      granularity: 'day',
    });

    expect(points.map(({ time, total }) => [time, total])).toEqual([
      ['2026-12-11T00:00:00+01:00', 89388.234],
      ['2026-12-12T00:00:00+01:00', 83668.71],
      ['2026-12-13T00:00:00+01:00', 106036.895],
    ]);
  });

  describe('the coal of Spain', () => {
    const day = '2026-11-27T00:00:00.000+01:00';
    const period = { start: '2026-11-27', end: '2026-11-27' };

    const withoutCoal = {
      '1583': { [day]: 2460.539 },
      '1584': { [day]: 6773.09 },
      '1587': { [day]: 86644.329 },
      '10317': { [day]: 16152.021 },
      '10318': { [day]: 828.332 },
      'tCO2 eq.': { [day]: 119295.247 },
    };

    const generation = {
      '10289': { [day]: 6705.142 },
      '1450': { [day]: 2196.911 },
      '1451': { [day]: 10304.032 },
      '1454': { [day]: 225550.238 },
      '10293': { [day]: 45023.074 },
      '10294': { [day]: 3451.384 },
      '10296': { [day]: 863717.618 },
    };

    test('comes as published, whatever the other technologies leave of the total', async () => {
      respondWith({ ...withoutCoal, '10315': { [day]: 120.5 } }, generation);

      const { total, technologies, points, missing } = await getEmissions({
        region: 'spain',
        period,
        granularity: 'day',
      });

      expect(total).toBe(119295.247);
      expect(technologies.coal).toEqual({ emissions: 120.5, percentage: 0.1 });
      expect(points[0]?.technologies?.coal).toBe(120.5);
      expect(missing).toEqual([]);
    });

    test('is listed as missing in a day when it generated and has no figure', async () => {
      respondWith(withoutCoal, generation);

      const { total, technologies, points, missing } = await getEmissions({
        region: 'spain',
        period,
        granularity: 'day',
      });

      expect(total).toBe(119295.247);
      expect(technologies).not.toHaveProperty('coal');
      expect(points[0]?.partial).toBe(true);
      expect(missing).toEqual([{ technology: 'coal', start: '2026-11-27', end: '2026-11-27' }]);
    });
  });

  describe('for periods of several years', () => {
    test('asks for each of five years once, and gives the points in order', async () => {
      const values = {
        '2018-01-01T00:00:00.000+01:00': 18,
        '2019-01-01T00:00:00.000+01:00': 19,
        '2020-01-01T00:00:00.000+01:00': 20,
        '2021-01-01T00:00:00.000+01:00': 21,
        '2022-01-01T00:00:00.000+01:00': 22,
      };
      const urls = respondWith({ 'tCO2 eq.': values }, { '10296': values });
      const period = { start: '2018-01-01', end: '2022-12-31' };

      const { points } = await getEmissions({ region: 'mainland', period, granularity: 'year' });

      expect(joinRangesInARow(rangesOf(urls, emissionsWidget, 'year'))).toEqual([period]);
      expect(joinRangesInARow(rangesOf(urls, generationWidget, 'year'))).toEqual([period]);
      expect(points.map(({ total }) => total)).toEqual([18, 19, 20, 21, 22]);
    });

    test('asks for the five years of both widgets at once, without waiting for any answer', async () => {
      const { promise: held, resolve: release } = Promise.withResolvers<void>();
      const values = { '2018-01-01T00:00:00.000+01:00': 18 };
      const body = bodyWith({ 'tCO2 eq.': values, '10296': values });
      const requestedWidgets: string[] = [];

      spyOn(globalThis, 'fetch').mockImplementation(
        Object.assign(
          async (input: string | URL | Request) => {
            requestedWidgets.push(new URL(input instanceof Request ? input.url : input).pathname);
            await held;

            return Response.json(body);
          },
          { preconnect: () => {} },
        ),
      );

      const answer = getEmissions({
        region: 'mainland',
        period: { start: '2018-01-01', end: '2022-12-31' },
        granularity: 'year',
      });
      const widgetsBeforeAnyAnswer = [...requestedWidgets];

      release();
      await answer;

      expect(new Set(widgetsBeforeAnyAnswer)).toEqual(new Set([emissionsWidget, generationWidget]));
      expect(widgetsBeforeAnyAnswer).toEqual(requestedWidgets);
    });

    test('asks for each of 24 months of a system once, and gives the points in order', async () => {
      const values = {
        '2022-07-01T00:00:00.000+02:00': 7,
        '2023-01-01T00:00:00.000+01:00': 1,
        '2024-06-01T00:00:00.000+02:00': 6,
      };
      const urls = respondWith({ 'tCO2 eq.': values }, { '10296': values });
      const period = { start: '2022-07-01', end: '2024-06-30' };

      const { points } = await getEmissions({
        region: 'canary_islands',
        period,
        granularity: 'month',
      });

      expect(joinRangesInARow(rangesOf(urls, emissionsWidget, 'month'))).toEqual([period]);
      expect(joinRangesInARow(rangesOf(urls, generationWidget, 'month'))).toEqual([period]);
      expect(points.map(({ total }) => total)).toEqual([7, 1, 6]);
    });
  });

  test('adds up the parts of a year of Spain, all of them dated on 1 January', async () => {
    const start = '2024-01-01T00:00:00.000+01:00';
    const period = { start: '2024-01-01', end: '2024-12-31' };

    const urls = respondFrom((widget, range) => {
      const months = Number(range.end.slice(5, 7)) - Number(range.start.slice(5, 7)) + 1;

      return widget === emissionsWidget
        ? { '1587': { [start]: 100.5 * months }, 'tCO2 eq.': { [start]: 100.5 * months } }
        : { '1454': { [start]: 201 * months }, '10296': { [start]: 1005 * months } };
    });

    const { points, missing } = await getEmissions({
      region: 'spain',
      period,
      granularity: 'year',
    });

    expect(joinRangesInARow(rangesOf(urls, emissionsWidget, 'year'))).toEqual([period]);
    expect(joinRangesInARow(rangesOf(urls, generationWidget, 'year'))).toEqual([period]);
    expect(points).toEqual([
      {
        time: '2024-01-01T00:00:00+01:00',
        total: 1206,
        intensity: 0.1,
        technologies: { combined_cycle: 1206 },
      },
    ]);
    expect(missing).toEqual([]);
  });

  describe('for recent dates', () => {
    const firstDay = '2026-10-25T00:00:00.000+02:00';
    const lastDay = '2026-12-23T00:00:00.000+01:00';

    test('asks from 60 days ago when the period starts later, and leaves the days before it out', async () => {
      const days = { [firstDay]: 5, '2026-12-19T00:00:00.000+01:00': 6, [lastDay]: 7 };
      const urls = respondWith({ '1587': days, 'tCO2 eq.': days }, { '1454': days, '10296': days });

      const { total, intensity, technologies, points } = await getEmissions({
        region: 'melilla',
        period: { start: '2026-12-20', end: '2026-12-23' },
        granularity: 'day',
      });

      expect(joinRangesInARow(rangesOf(urls, emissionsWidget, 'day'))).toEqual([
        { start: '2026-10-25', end: '2026-12-23' },
      ]);
      expect({ total, intensity, technologies }).toEqual({
        total: 7,
        intensity: 1,
        technologies: { combined_cycle: { emissions: 7, percentage: 100 } },
      });
      expect(points.map(({ time }) => time)).toEqual(['2026-12-23T00:00:00+01:00']);
    });

    test('returns the emissions of Melilla when REData gives their total a last update that is not a date', async () => {
      setSystemTime(new Date('2026-12-25T12:00:00+01:00'));

      const november26 = '2026-11-26T00:00:00.000+01:00';
      const november27 = '2026-11-27T00:00:00.000+01:00';
      const technologies = bodyWith({
        '10357': { [november26]: 300.5 },
        '1583': { [november26]: 10.25, [november27]: 12.5 },
      });
      const total = {
        id: 'tCO2 eq.',
        attributes: {
          'last-update': '30.019',
          values: [
            { value: 310.75, datetime: november26 },
            { value: 12.5, datetime: november27 },
          ],
        },
      };
      const emissions = { included: [...technologies.included, total] };
      const generation = bodyWith({ '10296': { [november26]: 500, [november27]: 500 } });

      spyOn(globalThis, 'fetch').mockImplementation(
        Object.assign(
          async (input: string | URL | Request) => {
            const { pathname } = new URL(input instanceof Request ? input.url : input);

            return Response.json(pathname === emissionsWidget ? emissions : generation);
          },
          { preconnect: () => {} },
        ),
      );

      const answer = await getEmissions({
        region: 'melilla',
        period: { start: '2026-10-01', end: '2026-12-25' },
        granularity: 'day',
      });

      expect(answer.total).toBe(323.25);
      expect(answer.technologies).toEqual({
        internal_combustion: { emissions: 300.5, percentage: 93 },
        gas_turbine: { emissions: 22.75, percentage: 7 },
      });
      expect(answer.points.map((point) => [point.time, point.total])).toEqual([
        ['2026-11-26T00:00:00+01:00', 310.75],
        ['2026-11-27T00:00:00+01:00', 12.5],
      ]);
    });

    test.each([
      ['month', { start: '2026-12-01', end: '2026-12-31' }, '2026-10-01', '2026-12-24'],
      ['month', { start: '2026-01-01', end: '2026-12-31' }, '2026-01-01', '2026-12-24'],
      ['year', { start: '2026-01-01', end: '2026-12-31' }, '2026-01-01', '2026-12-24'],
      ['day', { start: '2026-01-01', end: '2026-12-31' }, '2026-01-01', '2026-12-24'],
    ] as const)(
      'asks by %s for %j from a day with data to today',
      async (granularity, period, start, end) => {
        const values = {
          '2026-01-01T00:00:00.000+01:00': 1,
          '2026-12-01T00:00:00.000+01:00': 2,
        };
        const urls = respondWith({ 'tCO2 eq.': values }, { '10296': values });

        await getEmissions({ region: 'ceuta', period, granularity });

        const range = [{ start, end }];

        expect(joinRangesInARow(rangesOf(urls, emissionsWidget, granularity))).toEqual(range);
        expect(joinRangesInARow(rangesOf(urls, generationWidget, granularity))).toEqual(range);
      },
    );

    test('asks for the last 60 days by day when the points are months', async () => {
      const values = { '2026-12-01T00:00:00.000+01:00': 2 };
      const urls = respondWith({ 'tCO2 eq.': values }, { '10296': values });

      await getEmissions({
        region: 'ceuta',
        period: { start: '2026-12-01', end: '2026-12-31' },
        granularity: 'month',
      });

      const lastDays = [{ start: '2026-10-25', end: '2026-12-24' }];

      expect(joinRangesInARow(rangesOf(urls, emissionsWidget, 'day'))).toEqual(lastDays);
      expect(joinRangesInARow(rangesOf(urls, generationWidget, 'day'))).toEqual(lastDays);
    });

    test.each([
      ['ceuta', '2027-03-01', '2026-12-31'],
      ['ceuta', '2027-03-02', '2027-01-01'],
      ['spain', '2026-11-15', '2026-09-16'],
    ] as const)(
      'asks for no range of %s on %s with only days after %s, 60 days ago',
      async (region, today, firstRecentDay) => {
        setSystemTime(new Date(`${today}T12:00:00+01:00`));

        const values = { '2026-01-01T00:00:00.000+01:00': 1 };
        const urls = respondWith({ 'tCO2 eq.': values }, { '10296': values });

        await getEmissions({
          region,
          period: { start: '2026-01-01', end: '2027-12-31' },
          granularity: 'month',
        });

        const ranges = rangesOf(urls, emissionsWidget, 'month');

        expect(joinRangesInARow(ranges)).toEqual([{ start: '2026-01-01', end: today }]);
        expect(ranges.filter(({ start }) => start > firstRecentDay)).toEqual([]);
      },
    );
  });
});
