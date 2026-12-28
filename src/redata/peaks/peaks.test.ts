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

import { getPeaks } from '../index.ts';
import type { Period } from '../index.ts';

const toValues = (values: Readonly<Record<string, number>>) =>
  Object.entries(values).map(([datetime, value]) => ({ value, datetime }));

const bodyWith = (id: string, values: Readonly<Record<string, number>>, lastUpdate?: string) => ({
  included: [{ id, attributes: { 'last-update': lastUpdate, values: toValues(values) } }],
});

/**
 * Peaks of the winter and of the summer.
 */
type Seasons = Readonly<{
  /**
   * Peaks of the winter.
   */
  winter: Readonly<Record<string, number>>;

  /**
   * Peaks of the summer.
   */
  summer: Readonly<Record<string, number>>;
}>;

const yearlyBodyWith = (id: string, { winter, summer }: Seasons, records: Seasons) => ({
  included: [
    {
      id,
      attributes: {
        values: toValues(winter),
        maxValueWinter: toValues(records.winter),
        maxValueSummer: toValues(records.summer),
      },
    },
    { id, attributes: { values: toValues(summer) } },
  ],
});

const respondWith = (
  bodies: Readonly<Record<string, unknown>>,
  beforeAnswer: () => Promise<void> = async () => {},
) => {
  const requestedUrls: string[] = [];

  spyOn(globalThis, 'fetch').mockImplementation(
    Object.assign(
      async (input: string | URL | Request) => {
        const url = new URL(input instanceof Request ? input.url : input);
        const body = bodies[url.pathname.replace('/es/datos/', '')];

        requestedUrls.push(decodeURIComponent(url.href));

        if (body === undefined) {
          throw new Error(`Unexpected request to ${url.href}.`);
        }

        await beforeAnswer();

        return Response.json(body);
      },
      { preconnect: () => {} },
    ),
  );

  return requestedUrls;
};

const urlOf = (widget: string, { start, end }: Period, granularity: string, scope = '') =>
  `https://apidatos.ree.es/es/datos/${widget}?start_date=${start}T00:00&end_date=${end}T23:59&time_trunc=${granularity}${scope}`;

const canaryIslands = '&geo_trunc=electric_system&geo_limit=canarias&geo_ids=8742';

const nextDayOf = (day: string) =>
  new Date(Date.parse(day) + 86_400_000).toISOString().slice(0, 10);

const joinRangesInARow = (urls: readonly string[]) => {
  const ranges = urls
    .map((url) => new URL(url).searchParams)
    .map((parameters) => ({
      start: parameters.get('start_date')?.slice(0, 10) ?? '',
      end: parameters.get('end_date')?.slice(0, 10) ?? '',
    }))
    .toSorted((a, b) => a.start.localeCompare(b.start));

  const joined: Period[] = [];

  for (const range of ranges) {
    const last = joined.at(-1);

    if (last && nextDayOf(last.end) === range.start) {
      joined.splice(-1, 1, { start: last.start, end: range.end });
    } else {
      joined.push(range);
    }
  }

  return joined;
};

const isAboutDays = (url: string) => url.includes('time_trunc=day');

const firstDaysOfMonthOf2026 = (month: string, length: number) =>
  Object.fromEntries(
    Array.from({ length }, (_, index) => {
      const day = `${month}-${String(index + 1).padStart(2, '0')}`;
      const offset = day > '2026-03-29' && day <= '2026-10-25' ? '+02:00' : '+01:00';

      return [`${day}T00:00:00.000${offset}`, 400000.5];
    }),
  );

const noPeaks = { winter: {}, summer: {} };

describe('getPeaks', () => {
  beforeEach(() => {
    setSystemTime(new Date('2026-12-25T12:00:00+01:00'));
  });

  afterEach(() => {
    mock.restore();
    setSystemTime();
  });

  describe('of a period', () => {
    test('asks for the peaks of Spain by month, and for each of its days once', async () => {
      const requestedUrls = respondWith({
        'demanda/potencia-maxima-instantanea': bodyWith('1606', {
          '2025-01-15T20:57:00.000+01:00': 40070,
        }),
        'demanda/demanda-maxima-horaria': bodyWith('1608', {
          '2025-01-17T01:00:00.000+01:00': 55440.175,
        }),
        'demanda/evolucion': bodyWith('10297', { '2025-01-15T00:00:00.000+01:00': 800000.5 }),
      });

      const period = { start: '2024-07-01', end: '2026-06-30' };

      await getPeaks({ metric: 'demand', region: 'spain', period });

      expect(requestedUrls.filter((url) => !isAboutDays(url)).toSorted()).toEqual([
        urlOf('demanda/demanda-maxima-horaria', period, 'month'),
        urlOf('demanda/potencia-maxima-instantanea', period, 'month'),
      ]);

      const urlsOfDays = requestedUrls.filter(isAboutDays);

      expect(urlsOfDays.filter((url) => !url.includes('/demanda/evolucion?'))).toEqual([]);
      expect(urlsOfDays.filter((url) => url.includes('geo_'))).toEqual([]);
      expect(joinRangesInARow(urlsOfDays)).toEqual([period]);
    });

    test('asks for the days up to today when the period goes on after it', async () => {
      const requestedUrls = respondWith({
        'demanda/demanda-maxima-horaria': bodyWith('1608', {
          '2026-08-05T20:00:00.000+02:00': 1397.459,
        }),
        'demanda/evolucion': bodyWith('10297', { '2026-08-05T00:00:00.000+02:00': 29828.141 }),
      });

      const period = { start: '2026-01-01', end: '2027-12-31' };

      await getPeaks({ metric: 'demand', region: 'canary_islands', period });

      const urlsOfDays = requestedUrls.filter(isAboutDays);

      expect(requestedUrls.filter((url) => !isAboutDays(url))).toEqual([
        urlOf('demanda/demanda-maxima-horaria', period, 'month', canaryIslands),
      ]);
      expect(urlsOfDays.filter((url) => !url.endsWith(canaryIslands))).toEqual([]);
      expect(joinRangesInARow(urlsOfDays)).toEqual([{ start: '2026-01-01', end: '2026-12-25' }]);
    });

    test('sends all the requests at once, without waiting for any answer', async () => {
      const { promise: held, resolve: release } = Promise.withResolvers<void>();

      const requestedUrls = respondWith(
        {
          'demanda/potencia-maxima-instantanea': bodyWith('1606', {}),
          'demanda/demanda-maxima-horaria': bodyWith('1608', {}),
          'demanda/evolucion': bodyWith('10297', { '2025-01-15T00:00:00.000+01:00': 800000.5 }),
        },
        async () => held,
      );

      const answer = getPeaks({
        metric: 'demand',
        region: 'spain',
        period: { start: '2024-07-01', end: '2026-06-30' },
      });
      const urlsBeforeAnyAnswer = [...requestedUrls];

      release();
      await answer;

      expect(urlsBeforeAnyAnswer).toEqual(requestedUrls);
    });

    test.each([
      ['mainland', '&geo_trunc=electric_system&geo_limit=peninsular&geo_ids=8741'],
      ['spain', ''],
    ] as const)(
      'returns the highest power and the highest hour of the mainland for %s, and its own highest day',
      async (region, scopeOfDays) => {
        const requestedUrls = respondWith({
          'demanda/potencia-maxima-instantanea': bodyWith('1606', {
            '2026-03-04T20:30:00.000+01:00': 36500,
          }),
          'demanda/demanda-maxima-horaria': bodyWith('1608', {
            '2026-03-04T01:00:00.000+01:00': 59930.287,
          }),
          'demanda/evolucion': bodyWith('10297', { '2026-03-04T00:00:00.000+01:00': 700000.5 }),
        });

        const period = { start: '2026-03-01', end: '2026-03-31' };
        const { power, hour, day } = await getPeaks({ metric: 'demand', region, period });

        expect(requestedUrls.toSorted()).toEqual([
          urlOf('demanda/demanda-maxima-horaria', period, 'month'),
          urlOf('demanda/evolucion', period, 'day', scopeOfDays),
          urlOf('demanda/potencia-maxima-instantanea', period, 'month'),
        ]);
        expect(power).toEqual({
          region: 'mainland',
          time: '2026-03-04T20:30:00+01:00',
          power: 36500,
          unit: 'MW',
        });
        expect(hour).toEqual({
          region: 'mainland',
          time: '2026-03-04T01:00:00+01:00',
          energy: 59930.287,
          unit: 'MWh',
        });
        expect(day).toEqual({
          region,
          time: '2026-03-04T00:00:00+01:00',
          energy: 700000.5,
          unit: 'MWh',
        });
      },
    );

    test('returns the highest hour of the mainland in a period before 2016', async () => {
      respondWith({
        'demanda/potencia-maxima-instantanea': bodyWith('1606', {
          '2012-02-13T20:21:00.000+01:00': 43527,
        }),
        'demanda/demanda-maxima-horaria': bodyWith('1608', {
          '2012-02-08T20:00:00.000+01:00': 43010.5,
        }),
        'demanda/evolucion': bodyWith('10297', { '2012-02-08T00:00:00.000+01:00': 890000.5 }),
      });

      const { hour } = await getPeaks({
        metric: 'demand',
        region: 'mainland',
        period: { start: '2012-02-01', end: '2012-02-29' },
      });

      expect(hour).toMatchObject({ time: '2012-02-08T20:00:00+01:00', energy: 43010.5 });
    });

    test('asks for the hours of an island system by month, and takes the highest of two in one month', async () => {
      const requestedUrls = respondWith({
        'demanda/demanda-maxima-horaria': bodyWith('1608', {
          '2025-12-31T19:00:00.000+01:00': 1397.459,
          '2025-12-04T20:00:00.000+01:00': 1380.25,
        }),
        'demanda/evolucion': bodyWith('10297', { '2025-12-31T00:00:00.000+01:00': 26000.5 }),
      });

      const period = { start: '2025-12-01', end: '2025-12-31' };
      const { hour } = await getPeaks({ metric: 'demand', region: 'canary_islands', period });

      expect(requestedUrls.toSorted()).toEqual([
        urlOf('demanda/demanda-maxima-horaria', period, 'month', canaryIslands),
        urlOf('demanda/evolucion', period, 'day', canaryIslands),
      ]);
      expect(hour).toEqual({
        region: 'canary_islands',
        time: '2025-12-31T19:00:00+01:00',
        energy: 1397.459,
        unit: 'MWh',
      });
    });

    test('asks for the hours of an island system from 2016 when the period starts before', async () => {
      const requestedUrls = respondWith({
        'demanda/demanda-maxima-horaria': bodyWith('1608', {
          '2016-02-15T20:00:00.000+01:00': 1290.5,
        }),
        'demanda/evolucion': bodyWith('10297', { '2015-11-10T00:00:00.000+01:00': 24000.5 }),
      });

      const period = { start: '2015-11-01', end: '2016-02-29' };

      await getPeaks({ metric: 'demand', region: 'canary_islands', period });

      expect(requestedUrls.filter((url) => !isAboutDays(url))).toEqual([
        urlOf(
          'demanda/demanda-maxima-horaria',
          { start: '2016-01-01', end: '2016-02-29' },
          'month',
          canaryIslands,
        ),
      ]);
      expect(joinRangesInARow(requestedUrls.filter(isAboutDays))).toEqual([period]);
    });

    test('finds the renewable peak among the days of the period', async () => {
      const requestedUrls = respondWith({
        'generacion/evolucion-renovable-no-renovable': bodyWith('10299', {
          '2026-06-29T00:00:00.000+02:00': 546476.107,
          '2026-07-01T00:00:00.000+02:00': 598113.684,
        }),
      });

      const period = { start: '2026-06-01', end: '2026-07-31' };

      const { day } = await getPeaks({ metric: 'renewable_generation', region: 'spain', period });

      expect(requestedUrls.filter((url) => !isAboutDays(url))).toEqual([]);
      expect(joinRangesInARow(requestedUrls)).toEqual([period]);
      expect(day).toMatchObject({ time: '2026-07-01T00:00:00+02:00', energy: 598113.684 });
    });

    test.each([
      ['spain', ''],
      ['mainland', '&geo_trunc=electric_system&geo_limit=peninsular&geo_ids=8741'],
      ['canary_islands', canaryIslands],
    ] as const)(
      'finds the emission-free peak of %s among its own days, and asks for nothing else',
      async (region, scope) => {
        const requestedUrls = respondWith({
          'generacion/evolucion-estructura-generacion-emisiones-asociadas': bodyWith('1', {
            '2026-03-04T00:00:00.000+01:00': 700000.5,
            '2026-03-05T00:00:00.000+01:00': 650000.25,
          }),
        });

        const period = { start: '2026-03-01', end: '2026-03-31' };
        const { day } = await getPeaks({ metric: 'emission_free_generation', region, period });

        expect(requestedUrls).toEqual([
          urlOf(
            'generacion/evolucion-estructura-generacion-emisiones-asociadas',
            period,
            'day',
            scope,
          ),
        ]);
        expect(day).toEqual({
          region,
          time: '2026-03-04T00:00:00+01:00',
          energy: 700000.5,
          unit: 'MWh',
        });
      },
    );

    test('returns a power already reached today, and marks the period as partial', async () => {
      respondWith({
        'demanda/potencia-maxima-instantanea': bodyWith('1606', {
          '2026-12-25T11:30:00.000+01:00': 42000,
        }),
        'demanda/demanda-maxima-horaria': bodyWith('1608', {}),
        'demanda/evolucion': bodyWith('10297', { '2026-12-23T00:00:00.000+01:00': 700000.5 }),
      });

      const { power, partial } = await getPeaks({
        metric: 'demand',
        region: 'spain',
        period: { start: '2026-12-01', end: '2026-12-25' },
      });

      expect(power).toMatchObject({ time: '2026-12-25T11:30:00+01:00', power: 42000 });
      expect(partial).toBe(true);
    });

    test('returns a published zero as the peak when no day is higher', async () => {
      respondWith({
        'generacion/evolucion-renovable-no-renovable': bodyWith('10299', {
          '2024-03-01T00:00:00.000+01:00': 0,
          '2024-03-02T00:00:00.000+01:00': 0,
        }),
      });

      const { day } = await getPeaks({
        metric: 'renewable_generation',
        region: 'ceuta',
        period: { start: '2024-03-01', end: '2024-03-31' },
      });

      expect(day).toEqual({
        region: 'ceuta',
        time: '2024-03-01T00:00:00+01:00',
        energy: 0,
        unit: 'MWh',
      });
    });

    describe('that has ended, with a figure for its last day', () => {
      const daysOfDecember = Object.fromEntries(
        Array.from({ length: 31 }, (_, index) => [
          `2026-12-${String(index + 1).padStart(2, '0')}T00:00:00.000+01:00`,
          700000.5,
        ]),
      );

      test.each([
        ['demand', 'marks it as partial', 'was not over', '2026-12-31T18:29:30.000+01:00', true],
        ['demand', 'does not mark it', 'was over', '2027-01-01T08:12:20.000+01:00', undefined],
        [
          'renewable_generation',
          'marks it as partial',
          'was not over',
          '2026-12-31T18:29:30.000+01:00',
          true,
        ],
        [
          'renewable_generation',
          'does not mark it',
          'was over',
          '2027-01-01T08:12:20.000+01:00',
          undefined,
        ],
        [
          'emission_free_generation',
          'marks it as partial',
          'was not over',
          '2026-12-31T18:29:30.000+01:00',
          true,
        ],
        [
          'emission_free_generation',
          'does not mark it',
          'was over',
          '2027-01-01T08:12:20.000+01:00',
          undefined,
        ],
      ] as const)(
        'for %s, %s when that day %s at the last update of REData',
        async (metric, _mark, _state, lastUpdate, expected) => {
          setSystemTime(new Date('2027-01-01T12:00:00+01:00'));
          respondWith({
            'demanda/potencia-maxima-instantanea': bodyWith('1606', {}),
            'demanda/demanda-maxima-horaria': bodyWith('1608', {}),
            'demanda/evolucion': bodyWith('10297', daysOfDecember, lastUpdate),
            'generacion/evolucion-renovable-no-renovable': bodyWith(
              '10299',
              daysOfDecember,
              lastUpdate,
            ),
            'generacion/evolucion-estructura-generacion-emisiones-asociadas': bodyWith(
              '1',
              daysOfDecember,
              lastUpdate,
            ),
          });

          const { partial } = await getPeaks({
            metric,
            region: 'spain',
            period: { start: '2026-12-01', end: '2026-12-31' },
          });

          expect(partial).toBe(expected);
        },
      );
    });
  });

  describe('of each month or year', () => {
    test.each([
      ['month', { start: '2024-07-01', end: '2026-06-30' }],
      ['year', { start: '2022-01-01', end: '2026-12-25' }],
    ] as const)(
      'asks for the peaks of Spain by %s once, and for each of its days once, without waiting for any answer',
      async (granularity, period) => {
        const { promise: held, resolve: release } = Promise.withResolvers<void>();

        const requestedUrls = respondWith(
          {
            'demanda/potencia-maxima-instantanea': bodyWith('1606', {}),
            'demanda/demanda-maxima-horaria': bodyWith('1608', {}),
            'demanda/evolucion': bodyWith('10297', { '2025-01-15T00:00:00.000+01:00': 800000.5 }),
          },
          async () => held,
        );

        const answer = getPeaks({ metric: 'demand', region: 'spain', period, granularity });
        const urlsBeforeAnyAnswer = [...requestedUrls];

        release();
        await answer;

        const urlsOfDays = urlsBeforeAnyAnswer.filter(isAboutDays);

        expect(urlsBeforeAnyAnswer).toEqual(requestedUrls);
        expect(urlsBeforeAnyAnswer.filter((url) => !isAboutDays(url)).toSorted()).toEqual([
          urlOf('demanda/demanda-maxima-horaria', period, granularity),
          urlOf('demanda/potencia-maxima-instantanea', period, granularity),
        ]);
        expect(urlsOfDays.filter((url) => !url.includes('/demanda/evolucion?'))).toEqual([]);
        expect(joinRangesInARow(urlsOfDays)).toEqual([period]);
      },
    );

    test('returns the hours of an island system only in the years since 2016', async () => {
      const requestedUrls = respondWith({
        'demanda/demanda-maxima-horaria': yearlyBodyWith(
          '1608',
          {
            winter: {
              '2016-12-31T19:00:00.000+01:00': 1290.5,
              '2017-10-05T20:00:00.000+02:00': 1320.25,
            },
            summer: {
              '2016-09-06T13:00:00.000+02:00': 1350.75,
              '2017-08-07T13:00:00.000+02:00': 1310.5,
            },
          },
          noPeaks,
        ),
        'demanda/evolucion': bodyWith('10297', {
          '2015-08-10T00:00:00.000+02:00': 26000.5,
          '2016-09-06T00:00:00.000+02:00': 27000.25,
          '2017-08-07T00:00:00.000+02:00': 26500.75,
        }),
      });

      const { hour, points } = await getPeaks({
        metric: 'demand',
        region: 'canary_islands',
        period: { start: '2015-01-01', end: '2017-12-31' },
        granularity: 'year',
      });

      expect(requestedUrls.filter((url) => !isAboutDays(url))).toEqual([
        urlOf(
          'demanda/demanda-maxima-horaria',
          { start: '2016-01-01', end: '2017-12-31' },
          'year',
          canaryIslands,
        ),
      ]);
      expect(hour).toMatchObject({ time: '2016-09-06T13:00:00+02:00', energy: 1350.75 });
      expect(points).toEqual([
        {
          time: '2015-01-01T00:00:00+01:00',
          day: { time: '2015-08-10T00:00:00+02:00', energy: 26000.5 },
        },
        {
          time: '2016-01-01T00:00:00+01:00',
          hour: { time: '2016-09-06T13:00:00+02:00', energy: 1350.75 },
          day: { time: '2016-09-06T00:00:00+02:00', energy: 27000.25 },
        },
        {
          time: '2017-01-01T00:00:00+01:00',
          hour: { time: '2017-10-05T20:00:00+02:00', energy: 1320.25 },
          day: { time: '2017-08-07T00:00:00+02:00', energy: 26500.75 },
        },
      ]);
    });

    test('leaves out the peaks of a month that have no figure', async () => {
      respondWith({
        'demanda/potencia-maxima-instantanea': bodyWith('1606', {
          '2024-01-09T20:56:00.000+01:00': 38272,
        }),
        'demanda/demanda-maxima-horaria': bodyWith('1608', {
          '2024-02-05T20:00:00.000+01:00': 35000.5,
        }),
        'demanda/evolucion': bodyWith('10297', { '2024-03-04T00:00:00.000+01:00': 700000.5 }),
      });

      const { points } = await getPeaks({
        metric: 'demand',
        region: 'spain',
        period: { start: '2024-01-01', end: '2024-05-31' },
        granularity: 'month',
      });

      expect(points).toEqual([
        {
          time: '2024-01-01T00:00:00+01:00',
          power: { time: '2024-01-09T20:56:00+01:00', power: 38272 },
        },
        {
          time: '2024-02-01T00:00:00+01:00',
          hour: { time: '2024-02-05T20:00:00+01:00', energy: 35000.5 },
        },
        {
          time: '2024-03-01T00:00:00+01:00',
          day: { time: '2024-03-04T00:00:00+01:00', energy: 700000.5 },
        },
      ]);
    });

    test.each([
      ['a day that was not over at the last update', '2026-12-30T18:29:30.000+01:00', 31, true],
      ['a recent day not published yet', '2027-01-01T08:12:20.000+01:00', 30, true],
      [
        'nothing left, although an older month lacks a day',
        '2027-01-01T08:12:20.000+01:00',
        31,
        undefined,
      ],
    ] as const)(
      'marks only the last month as partial when it has %s',
      async (_case, lastUpdate, daysOfDecember, expected) => {
        setSystemTime(new Date('2027-01-01T12:00:00+01:00'));
        respondWith({
          'generacion/evolucion-renovable-no-renovable': bodyWith(
            '10299',
            {
              ...firstDaysOfMonthOf2026('2026-09', 29),
              ...firstDaysOfMonthOf2026('2026-10', 31),
              ...firstDaysOfMonthOf2026('2026-11', 30),
              ...firstDaysOfMonthOf2026('2026-12', daysOfDecember),
            },
            lastUpdate,
          ),
        });

        const { points, partial } = await getPeaks({
          metric: 'renewable_generation',
          region: 'spain',
          period: { start: '2026-09-01', end: '2026-12-31' },
          granularity: 'month',
        });

        expect(points?.map((point) => point.partial)).toEqual([
          undefined,
          undefined,
          undefined,
          expected,
        ]);
        expect(partial).toBe(expected);
      },
    );
  });

  describe('without a period', () => {
    test('asks for the records of Spain since last year, also on 1 January, all of the mainland', async () => {
      setSystemTime(new Date('2027-01-01T12:00:00+01:00'));

      const requestedUrls = respondWith({
        'demanda/potencia-maxima-instantanea': yearlyBodyWith('1606', noPeaks, {
          winter: { '2007-12-17T18:53:00.000+01:00': 45450 },
          summer: { '2010-07-19T13:26:00.000+02:00': 41318 },
        }),
        'demanda/demanda-maxima-horaria': yearlyBodyWith('1608', noPeaks, {
          winter: { '2026-03-04T01:00:00.000+01:00': 59930.287 },
          summer: { '2026-07-15T02:00:00.000+02:00': 53550.923 },
        }),
        'demanda/demanda-maxima-diaria': yearlyBodyWith('1607', noPeaks, {
          winter: { '2007-12-18T00:00:00.000+01:00': 905949 },
          summer: { '2006-07-20T00:00:00.000+02:00': 821819 },
        }),
      });

      const { power, hour, day } = await getPeaks({ metric: 'demand', region: 'spain' });

      const lastTwoYears = { start: '2026-01-01', end: '2027-01-01' };

      expect(requestedUrls.toSorted()).toEqual([
        urlOf('demanda/demanda-maxima-diaria', lastTwoYears, 'year'),
        urlOf('demanda/demanda-maxima-horaria', lastTwoYears, 'year'),
        urlOf('demanda/potencia-maxima-instantanea', lastTwoYears, 'year'),
      ]);
      expect(power).toMatchObject({ region: 'mainland', power: 45450 });
      expect(hour).toMatchObject({ region: 'mainland', energy: 59930.287 });
      expect(day).toMatchObject({ region: 'mainland', energy: 905949 });
    });

    test('sends the requests of the records at once, without waiting for any answer', async () => {
      const { promise: held, resolve: release } = Promise.withResolvers<void>();

      const records = {
        winter: { '2007-12-17T18:53:00.000+01:00': 45450 },
        summer: { '2010-07-19T13:26:00.000+02:00': 41318 },
      };

      const requestedUrls = respondWith(
        {
          'demanda/potencia-maxima-instantanea': yearlyBodyWith('1606', noPeaks, records),
          'demanda/demanda-maxima-horaria': yearlyBodyWith('1608', noPeaks, records),
          'demanda/demanda-maxima-diaria': yearlyBodyWith('1607', noPeaks, records),
        },
        async () => held,
      );

      const answer = getPeaks({ metric: 'demand', region: 'mainland' });
      const widgetsBeforeAnyAnswer = requestedUrls.map((url) => new URL(url).pathname);

      release();
      await answer;

      expect(widgetsBeforeAnyAnswer.toSorted()).toEqual([
        '/es/datos/demanda/demanda-maxima-diaria',
        '/es/datos/demanda/demanda-maxima-horaria',
        '/es/datos/demanda/potencia-maxima-instantanea',
      ]);
    });

    test('tells the records of winter and summer apart by their field, not by their date', async () => {
      respondWith({
        'demanda/demanda-maxima-horaria': yearlyBodyWith('1608', noPeaks, {
          winter: { '2024-06-01T21:00:00.000+02:00': 41.5 },
          summer: { '2024-05-31T21:00:00.000+02:00': 40.25 },
        }),
        'demanda/demanda-maxima-diaria': yearlyBodyWith('1607', noPeaks, {
          winter: { '2024-06-01T00:00:00.000+02:00': 750.5 },
          summer: { '2024-05-31T00:00:00.000+02:00': 740.25 },
        }),
      });

      const { hour, day } = await getPeaks({ metric: 'demand', region: 'melilla' });

      expect(hour).toMatchObject({ winter: { energy: 41.5 }, summer: { energy: 40.25 } });
      expect(day).toMatchObject({ winter: { energy: 750.5 }, summer: { energy: 740.25 } });
    });

    test('returns the records of an island system as REData publishes them, whatever the peaks of the last years are', async () => {
      const requestedUrls = respondWith({
        'demanda/demanda-maxima-horaria': yearlyBodyWith('1608', noPeaks, {
          winter: { '2007-11-08T19:00:00.000+01:00': 1496 },
          summer: { '2026-09-24T20:00:00.000+02:00': 1510.331 },
        }),
        'demanda/demanda-maxima-diaria': yearlyBodyWith(
          '1607',
          {
            winter: { '2026-10-01T00:00:00.000+02:00': 28900.5 },
            summer: { '2026-08-05T00:00:00.000+02:00': 33500.25 },
          },
          {
            winter: { '2023-10-10T00:00:00.000+02:00': 28845.739 },
            summer: { '2006-06-06T00:00:00.000+02:00': 33490 },
          },
        ),
      });

      const answer = await getPeaks({ metric: 'demand', region: 'canary_islands' });

      const lastTwoYears = { start: '2025-01-01', end: '2026-12-25' };

      expect(requestedUrls.toSorted()).toEqual([
        urlOf('demanda/demanda-maxima-diaria', lastTwoYears, 'year', canaryIslands),
        urlOf('demanda/demanda-maxima-horaria', lastTwoYears, 'year', canaryIslands),
      ]);
      expect(answer).toEqual({
        metric: 'demand',
        region: 'canary_islands',
        basis: 'metered',
        hour: {
          region: 'canary_islands',
          time: '2026-09-24T20:00:00+02:00',
          energy: 1510.331,
          unit: 'MWh',
          winter: { time: '2007-11-08T19:00:00+01:00', energy: 1496 },
          summer: { time: '2026-09-24T20:00:00+02:00', energy: 1510.331 },
        },
        day: {
          region: 'canary_islands',
          time: '2006-06-06T00:00:00+02:00',
          energy: 33490,
          unit: 'MWh',
          winter: { time: '2023-10-10T00:00:00+02:00', energy: 28845.739 },
          summer: { time: '2006-06-06T00:00:00+02:00', energy: 33490 },
        },
      });
    });

    test.each([
      ['spain', 'mainland', ''],
      ['mainland', 'mainland', ''],
      ['canary_islands', 'canary_islands', canaryIslands],
      ['ceuta', 'ceuta', '&geo_trunc=electric_system&geo_limit=ceuta&geo_ids=8744'],
    ] as const)(
      'returns the emission-free record in force today for %s, that of %s, however old it is and without winter or summer',
      async (region, regionOfRecord, scope) => {
        const requestedUrls = respondWith({
          'generacion/maxima-sin-emisiones-historico': bodyWith('1738', {
            '2019-12-12T00:00:00.000+01:00': 3194.5224,
          }),
        });

        const answer = await getPeaks({ metric: 'emission_free_generation', region });

        expect(requestedUrls).toEqual([
          urlOf(
            'generacion/maxima-sin-emisiones-historico',
            { start: '2025-01-01', end: '2026-12-25' },
            'year',
            scope,
          ),
        ]);
        expect(answer).toEqual({
          metric: 'emission_free_generation',
          region,
          day: {
            region: regionOfRecord,
            time: '2019-12-12T00:00:00+01:00',
            energy: 3194.522,
            unit: 'MWh',
          },
        });
      },
    );

    test.each([
      ['spain', '1823', ''],
      ['mainland', '1609', '&geo_trunc=electric_system&geo_limit=peninsular&geo_ids=8741'],
      ['balearic_islands', '1609', '&geo_trunc=electric_system&geo_limit=baleares&geo_ids=8743'],
    ] as const)('asks for the renewable records of %s', async (region, id, scope) => {
      const requestedUrls = respondWith({
        'generacion/maxima-renovable': yearlyBodyWith(id, noPeaks, {
          winter: { '2024-05-29T00:00:00.000+02:00': 2986.768 },
          summer: { '2024-07-06T00:00:00.000+02:00': 3194.522 },
        }),
      });

      const answer = await getPeaks({ metric: 'renewable_generation', region });

      expect(requestedUrls).toEqual([
        urlOf(
          'generacion/maxima-renovable',
          { start: '2025-01-01', end: '2026-12-25' },
          'year',
          scope,
        ),
      ]);
      expect(answer).toEqual({
        metric: 'renewable_generation',
        region,
        day: {
          region,
          time: '2024-07-06T00:00:00+02:00',
          energy: 3194.522,
          unit: 'MWh',
          winter: { time: '2024-05-29T00:00:00+02:00', energy: 2986.768 },
          summer: { time: '2024-07-06T00:00:00+02:00', energy: 3194.522 },
        },
      });
    });
  });
});
