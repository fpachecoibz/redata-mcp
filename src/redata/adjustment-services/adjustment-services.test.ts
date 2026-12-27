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

import { getAdjustmentServices } from '../index.ts';

/**
 * Figures of a month or a year, by the id of the indicator. An amount and an energy that REData does
 * not divide are two figures of the same indicator.
 */
type Figures = Readonly<Record<string, number | readonly [amount: number, energy: number]>>;

/**
 * Figures of each month, as YYYY-MM, or of each year, as YYYY.
 */
type FiguresByPoint = Readonly<Record<string, Figures>>;

const idsByWidget: Readonly<Record<string, readonly string[]>> = {
  'energia-gestionada-servicios-ajuste': ['10321', '10322', '10323+1839', '10324+1840'],
  'volumen-energia-servicios-ajuste-variacion': ['10325', '10325-lpd'],
  'energia-restricciones': ['701', '702', '720', '721'],
  'precios-restricciones': ['10326', '10327', '10340', '10341'],
  'banda-regulacion-secundaria': ['632', '633', '10388'],
  'energia-precios-regulacion-secundaria': ['680', '681', '718/680', '719/681'],
  'energia-precios-regulacion-terciaria': ['10395', '10394', '716/10395', '717/10394'],
  'reserva-potencia-adicional': ['627', '711/627'],
  'energia-precios-ponderados-gestion-desvios': ['714/666', '715/667', '714+715', '666+667'],
};

const widgetsInGroups = new Set([
  'precios-restricciones',
  'energia-precios-ponderados-gestion-desvios',
]);

const startOf = (point: string) => {
  const [year, month = '01'] = point.split('-');
  const isSummerTime = month >= '04' && month <= '10';

  return `${year}-${month}-01T00:00:00.000${isSummerTime ? '+02:00' : '+01:00'}`;
};

const valuesOf = (id: string, points: FiguresByPoint) => {
  const figures = Object.entries(points).map(([point, { [id]: figure = [] }]) => ({
    datetime: startOf(point),
    values: typeof figure === 'number' ? [figure] : figure,
  }));

  return [0, 1].flatMap((position) =>
    figures.flatMap(({ datetime, values }) =>
      values.slice(position, position + 1).map((value) => ({ value, datetime })),
    ),
  );
};

const respondWith = (published: FiguresByPoint, beforeAnswer = async () => {}) => {
  const requestedUrls: URL[] = [];

  spyOn(globalThis, 'fetch').mockImplementation(
    Object.assign(
      async (input: string | URL | Request) => {
        const url = new URL(input instanceof Request ? input.url : input);
        const widget = url.pathname.replace('/es/datos/mercados/', '');
        const ids = idsByWidget[widget];
        const start = url.searchParams.get('start_date') ?? '';
        const end = url.searchParams.get('end_date') ?? '';

        if (!ids) {
          throw new Error(`Unexpected request to ${url.href}.`);
        }

        requestedUrls.push(url);

        await beforeAnswer();

        const found = Object.fromEntries(
          Object.entries(published).filter(
            ([point]) => startOf(point) >= start && startOf(point) <= end,
          ),
        );

        const indicators = ids
          .map((id) => ({ id, attributes: { values: valuesOf(id, found) } }))
          .filter(({ attributes }) => attributes.values.length > 0);

        const groups = [{ attributes: { content: [] } }, { attributes: { content: indicators } }];

        return indicators.length > 0
          ? Response.json({ included: widgetsInGroups.has(widget) ? groups : indicators })
          : Response.json(
              { errors: [{ description: 'No hay datos para los filtros seleccionados.' }] },
              { status: 502 },
            );
      },
      { preconnect: () => {} },
    ),
  );

  return requestedUrls;
};

const getSummary = async (start: string, end: string) => {
  const { summary } = await getAdjustmentServices({ period: { start, end }, granularity: 'month' });

  return summary;
};

const yearOf = ({ searchParams }: URL, date: 'start_date' | 'end_date') =>
  searchParams.get(date)?.slice(0, 4);

const isDayAfter = (start: string, end: string) =>
  Date.parse(start.slice(0, 10)) - Date.parse(end.slice(0, 10)) === 86_400_000;

const joinRanges = (urls: readonly URL[]) => {
  const ranges = urls
    .map(({ searchParams }) => ({
      start: searchParams.get('start_date') ?? '',
      end: searchParams.get('end_date') ?? '',
    }))
    .toSorted((one, other) => one.start.localeCompare(other.start));

  const joined: { start: string; end: string }[] = [];

  for (const { start, end } of ranges) {
    const last = joined.at(-1);

    if (last && isDayAfter(start, last.end)) {
      last.end = end;
    } else {
      joined.push({ start, end });
    }
  }

  return joined;
};

const withoutDates = ({ pathname, searchParams }: URL) =>
  `${pathname}?${[...searchParams]
    .filter(([name]) => !name.endsWith('_date'))
    .map(([name, value]) => `${name}=${value}`)
    .join('&')}`;

const joinRangesByWidget = (urls: readonly URL[]) =>
  Object.fromEntries(
    [...Map.groupBy(urls, withoutDates)].map(([widget, itsUrls]) => [widget, joinRanges(itsUrls)]),
  );

const getServicesByMonth = async (start: string, end: string) => {
  const { points } = await getAdjustmentServices({ period: { start, end }, granularity: 'month' });

  return points.map(({ services }) => services);
};

describe('getAdjustmentServices', () => {
  beforeEach(() => {
    setSystemTime(new Date('2026-12-27T12:00:00+01:00'));
  });

  afterEach(() => {
    mock.restore();
    setSystemTime();
  });

  describe('when REData does not divide an amount by its energy', () => {
    test('gives no price for a month with energy and without its amount', async () => {
      respondWith({
        '2025-05': { '680': 63_597.4, '718/680': 63_597.4, '681': -71_278.7, '719/681': 71_278.7 },
      });

      const [may] = await getServicesByMonth('2025-05-01', '2025-05-31');

      expect(may?.secondaryEnergy).toEqual({
        upward: { energy: 63_597.4 },
        downward: { energy: 71_278.7 },
      });
    });

    test('divides the amount and the energy of the last month of a range with a month without its amount', async () => {
      respondWith({
        '2025-04': { '680': 76_084.1, '718/680': 45.602_779_292_914_02 },
        '2025-05': { '680': 63_597.4 },
        '2025-06': { '680': 87_905, '718/680': [4_535_535.48, 87_905] },
      });

      const services = await getServicesByMonth('2025-04-01', '2025-06-30');

      expect(services.map(({ secondaryEnergy }) => secondaryEnergy?.upward)).toEqual([
        { energy: 76_084.1, price: 45.6 },
        { energy: 63_597.4 },
        { energy: 87_905, price: 51.6 },
      ]);
    });

    test('divides the last months of a range with several without their amount', async () => {
      respondWith({
        '2025-01': { '10394': -500 },
        '2025-02': { '10394': -500 },
        '2025-03': { '10394': -100, '717/10394': [3000, 100] },
        '2025-04': { '10394': -200, '717/10394': [-8000, 200] },
      });

      const services = await getServicesByMonth('2025-01-01', '2025-04-30');

      expect(services.map(({ tertiaryEnergy }) => tertiaryEnergy?.downward?.price)).toEqual([
        undefined,
        undefined,
        30,
        -40,
      ]);
    });

    test('leaves out the service of a month with an amount and without its energy', async () => {
      respondWith({ '2025-05': { '10325': 1000, '716/10395': 202_936.67 } });

      const [may] = await getServicesByMonth('2025-05-01', '2025-05-31');

      expect(may).toEqual({});
    });

    test('gives no price of the deviation management in each direction without its amount', async () => {
      respondWith({ '2025-05': { '666+667': 3000, '714/666': 1000, '715/667': 2000 } });

      const [may] = await getServicesByMonth('2025-05-01', '2025-05-31');

      expect(may?.deviationManagement).toEqual({ energy: 3000 });
    });

    test('gives no price when the energy that comes with an amount is zero', async () => {
      respondWith({
        '2025-05': { '666+667': 200, '714+715': 6000, '714/666': [0, 0], '715/667': [6000, 200] },
      });

      const [may] = await getServicesByMonth('2025-05-01', '2025-05-31');

      expect(may?.deviationManagement).toEqual({
        energy: 200,
        averagePrice: 30,
        downwardPrice: 30,
      });
    });
  });

  describe('when a service moved no energy', () => {
    test('leaves out a service with no data, or with no energy', async () => {
      respondWith({
        '2026-09': {
          '10325': 4_997_890,
          '10323+1839': 784_666,
          '720': 0,
          '721': 0,
          '10340': 0,
          '680': 100,
          '718/680': 50,
          '666+667': 0,
          '714/666': 0,
          '715/667': 0,
          '627': 0,
        },
      });

      const { points } = await getAdjustmentServices({
        period: { start: '2026-09-01', end: '2026-09-30' },
        granularity: 'month',
      });

      expect(points).toEqual([
        {
          time: '2026-09-01T00:00:00+02:00',
          total: { energy: 4_997_890 },
          balancing: { upward: 784_666 },
          services: { secondaryEnergy: { upward: { energy: 100, price: 50 } } },
        },
      ]);
    });

    test('gives the price that REData publishes for a direction with no energy', async () => {
      respondWith({
        '2026-09': {
          '701': 0,
          '10326': 80,
          '702': -50,
          '10327': 60,
          '720': 100,
          '10340': 90,
          '721': 0,
          '10341': 12,
        },
      });

      const [september] = await getServicesByMonth('2026-09-01', '2026-09-30');

      expect(september).toEqual({
        technicalConstraints: {
          dailySchedule: { upward: { energy: 0, price: 80 }, downward: { energy: 50, price: 60 } },
          realTime: { upward: { energy: 100, price: 90 }, downward: { energy: 0, price: 12 } },
        },
      });
    });

    test('gives no price for a direction with no energy to divide its amount by', async () => {
      respondWith({
        '2026-09': { '10395': 100, '716/10395': 90, '10394': 0, '717/10394': 5000 },
      });

      const [september] = await getServicesByMonth('2026-09-01', '2026-09-30');

      expect(september).toEqual({
        tertiaryEnergy: { upward: { energy: 100, price: 90 }, downward: { energy: 0 } },
      });
    });
  });

  test('gives the prices of zero and below zero as REData publishes them', async () => {
    respondWith({
      '2026-09': { '720': 100, '10340': 0, '721': -40, '10341': -71.546, '681': -5, '719/681': 0 },
    });

    const [september] = await getServicesByMonth('2026-09-01', '2026-09-30');

    expect(september).toEqual({
      technicalConstraints: {
        realTime: { upward: { energy: 100, price: 0 }, downward: { energy: 40, price: -71.55 } },
      },
      secondaryEnergy: { downward: { energy: 5, price: 0 } },
    });
  });

  describe('when it summarizes several points', () => {
    test('adds up the energy, and averages by it the prices that can be averaged exactly', async () => {
      respondWith({
        '2026-08': {
          '10325': 1000.5,
          '10325-lpd': 10,
          '10323+1839': 100,
          '10324+1840': -50,
          '10321': 300,
          '10322': -60,
          '701': 200,
          '10326': 80,
          '702': -40,
          '10327': 50,
          '720': 100,
          '10340': 200,
          '721': -20,
          '10341': -10,
          '632': 600,
          '633': -500,
          '10388': 20,
          '680': 100,
          '718/680': 60,
          '681': -100,
          '719/681': 20,
          '10395': 300,
          '716/10395': 90,
          '10394': -100,
          '717/10394': 10,
          '666+667': 100,
          '714+715': 5000,
          '714/666': 55,
          '715/667': 45,
          '627': 50,
          '711/627': 10,
        },
        '2026-09': {
          '10325': 2000.25,
          '10325-lpd': 20,
          '10323+1839': 300,
          '10324+1840': -150,
          '10321': 700,
          '10322': -140,
          '701': 400,
          '10326': 100,
          '702': -80,
          '10327': 60,
          '720': 300,
          '10340': 100,
          '721': -60,
          '10341': -50,
          '632': 610,
          '633': -520,
          '10388': 30,
          '680': 300,
          '718/680': 100,
          '681': -300,
          '719/681': 40,
          '10395': 100,
          '716/10395': 50,
          '10394': -300,
          '717/10394': 30,
          '666+667': 300,
          '714+715': 21_000,
          '714/666': 75,
          '715/667': 60,
          '627': 150,
          '711/627': 20,
        },
      });

      expect(await getSummary('2026-08-01', '2026-09-30')).toEqual({
        total: { energy: 3000.75 },
        balancing: { upward: 400, downward: 200 },
        services: {
          technicalConstraints: {
            energy: { upward: 1000, downward: 200 },
            dailySchedule: { upward: { energy: 600 }, downward: { energy: 120 } },
            realTime: {
              upward: { energy: 400, price: 125 },
              downward: { energy: 80, price: -40 },
            },
          },
          secondaryReserve: { power: { upward: 604.9, downward: 509.8 } },
          secondaryEnergy: {
            upward: { energy: 400, price: 90 },
            downward: { energy: 400, price: 35 },
          },
          tertiaryEnergy: {
            upward: { energy: 400, price: 80 },
            downward: { energy: 400, price: 25 },
          },
          deviationManagement: { energy: 400, averagePrice: 65 },
          additionalReserve: { energy: 200, price: 17.5 },
        },
      });
    });

    test('averages the prices before rounding them', async () => {
      respondWith({
        '2026-08': { '720': 1, '10340': 10.001 },
        '2026-09': { '720': 3, '10340': 10.006 },
      });

      const { services } = await getSummary('2026-08-01', '2026-09-30');

      expect(services.technicalConstraints?.realTime?.upward).toEqual({ energy: 4, price: 10 });
    });

    test.each([
      ['with the hour that March loses', '2026-02', '2026-03', '2026-03-31', 474.9],
      ['with the hours of the month in progress so far', '2026-11', '2026-12', '2026-12-31', 526.3],
    ])(
      'averages the power of the reserve over the hours, %s',
      async (_case, first, last, end, power) => {
        respondWith({
          [first]: { '10325': 10, '632': 1000 },
          [last]: { '10325': 10, '632': 0 },
        });

        const { services } = await getSummary(`${first}-01`, end);

        expect(services.secondaryReserve).toEqual({ power: { upward: power } });
      },
    );

    test('leaves out a price when a month with energy has none', async () => {
      respondWith({
        '2025-04': { '680': 100, '718/680': 50, '681': -100, '719/681': 40 },
        '2025-05': { '680': 100, '718/680': 100, '681': -300, '719/681': 20 },
      });

      const { services } = await getSummary('2025-04-01', '2025-05-31');

      expect(services.secondaryEnergy).toEqual({
        upward: { energy: 200 },
        downward: { energy: 400, price: 25 },
      });
    });

    test('takes into account only the months in which a service moved energy', async () => {
      respondWith({
        '2019-10': { '10325': 10, '627': 100, '711/627': 5, '720': 10, '10340': 70 },
        '2019-11': { '10325': 10, '627': 300, '711/627': 9, '720': 0, '10340': 0 },
        '2019-12': { '10325': 10 },
      });

      const { services } = await getSummary('2019-10-01', '2019-12-31');

      expect(services).toEqual({
        technicalConstraints: { realTime: { upward: { energy: 10, price: 70 } } },
        additionalReserve: { energy: 400, price: 8 },
      });
    });

    test('averages a price without the months with no energy, whether they have a price or not', async () => {
      respondWith({
        '2026-08': { '720': 100, '10340': 90, '721': -50, '10341': 20 },
        '2026-09': { '720': 0, '721': 0, '10341': 12 },
        '2026-10': { '720': 300, '10340': 110, '721': -150, '10341': 40 },
      });

      const { services } = await getSummary('2026-08-01', '2026-10-31');

      expect(services.technicalConstraints?.realTime).toEqual({
        upward: { energy: 400, price: 105 },
        downward: { energy: 200, price: 35 },
      });
    });

    test('leaves out the energy of all the constraints in a direction that a month lacks', async () => {
      respondWith({
        '2026-08': { '10321': 300, '10322': -30, '701': 200, '720': 100 },
        '2026-09': { '10322': -50, '701': 400, '720': 300 },
      });

      const { services } = await getSummary('2026-08-01', '2026-09-30');

      expect(services.technicalConstraints).toEqual({
        energy: { downward: 80 },
        dailySchedule: { upward: { energy: 600 } },
        realTime: { upward: { energy: 400 } },
      });
    });

    test('leaves out the total, the balancing energy and the power that a month lacks', async () => {
      respondWith({
        '2026-08': { '10325': 10, '10323+1839': 5, '10324+1840': -5, '632': 600, '633': -500 },
        '2026-09': { '10324+1840': -5, '633': -500 },
      });

      expect(await getSummary('2026-08-01', '2026-09-30')).toEqual({
        balancing: { downward: 10 },
        services: { secondaryReserve: { power: { downward: 500 } } },
      });
    });
  });

  describe('when some data may not be published', () => {
    const volume: Figures = { '10325': 1000 };

    test.each([
      ['2026-12-27', 'month', '2026-12', '2026-12-01', '2026-12-31', true],
      ['2026-12-27', 'month', '2026-11', '2026-11-01', '2026-11-30', undefined],
      ['2027-01-10', 'month', '2026-12', '2026-12-01', '2026-12-31', true],
      ['2027-01-11', 'month', '2026-12', '2026-12-01', '2026-12-31', undefined],
      ['2026-12-27', 'year', '2026', '2026-01-01', '2026-12-31', true],
      ['2027-01-10', 'year', '2026', '2026-01-01', '2026-12-31', true],
      ['2027-01-11', 'year', '2026', '2026-01-01', '2026-12-31', undefined],
    ] as const)(
      'tells on %s whether the %s %s is partial, without anything missing',
      async (today, granularity, point, start, end, partial) => {
        setSystemTime(new Date(`${today}T12:00:00+01:00`));
        respondWith({ [point]: volume });

        const { summary, points, missing } = await getAdjustmentServices({
          period: { start, end },
          granularity,
        });

        expect(points[0]?.partial).toBe(partial);
        expect(summary.partial).toBe(partial);
        expect(missing).toEqual([]);
      },
    );

    test('lists the months without data, also those to come, and the summary is partial', async () => {
      respondWith({ '2026-08': volume, '2026-10': volume, '2026-11': volume, '2026-12': volume });

      const { summary, points, missing } = await getAdjustmentServices({
        period: { start: '2026-08-01', end: '2027-02-28' },
        granularity: 'month',
      });

      expect(points.map(({ time, partial }) => [time, partial])).toEqual([
        ['2026-08-01T00:00:00+02:00', undefined],
        ['2026-10-01T00:00:00+02:00', undefined],
        ['2026-11-01T00:00:00+01:00', undefined],
        ['2026-12-01T00:00:00+01:00', true],
      ]);
      expect(missing).toEqual([
        { start: '2026-09-01', end: '2026-09-30' },
        { start: '2027-01-01', end: '2027-02-28' },
      ]);
      expect(summary).toMatchObject({ total: { energy: 4000 }, partial: true });
    });

    test('marks the summary as partial when a finished month has no data', async () => {
      respondWith({ '2024-01': volume });

      const { summary, points, missing } = await getAdjustmentServices({
        period: { start: '2024-01-01', end: '2024-02-29' },
        granularity: 'month',
      });

      expect(summary.partial).toBe(true);
      expect(points[0]).not.toHaveProperty('partial');
      expect(missing).toEqual([{ start: '2024-02-01', end: '2024-02-29' }]);
    });

    test('lists by year the years without data and the months to come of the one in progress', async () => {
      setSystemTime(new Date('2026-10-15T12:00:00+02:00'));
      respondWith({ '2024': volume, '2026': volume });

      const { missing } = await getAdjustmentServices({
        period: { start: '2024-01-01', end: '2026-12-31' },
        granularity: 'year',
      });

      expect(missing).toEqual([
        { start: '2025-01-01', end: '2025-12-31' },
        { start: '2026-11-01', end: '2026-12-31' },
      ]);
    });

    test('lists as missing a month in which every service is at zero and there is nothing else', async () => {
      respondWith({ '2026-10': volume, '2026-11': { '666+667': 0, '714/666': 0, '715/667': 0 } });

      const { points, missing } = await getAdjustmentServices({
        period: { start: '2026-10-01', end: '2026-11-30' },
        granularity: 'month',
      });

      expect(points).toHaveLength(1);
      expect(missing).toEqual([{ start: '2026-11-01', end: '2026-11-30' }]);
    });
  });

  describe('when it asks REData', () => {
    const published: FiguresByPoint = {
      '2024-01': { '10325': 1000 },
      '2026-12': { '10325': 1000 },
      '2025': { '10325': 1000 },
    };

    test.each([
      ['month', { start: '2024-01-01', end: '2025-12-31' }, '2024-01-01T00:00', '2025-12-31T23:59'],
      ['year', { start: '2023-01-01', end: '2025-12-31' }, '2023-01-01T00:00', '2025-12-31T23:59'],
      ['month', { start: '2026-10-01', end: '2027-03-31' }, '2026-10-01T00:00', '2026-12-31T23:59'],
      ['month', { start: '2026-12-01', end: '2026-12-27' }, '2026-12-01T00:00', '2026-12-31T23:59'],
      ['year', { start: '2025-01-01', end: '2027-12-31' }, '2025-01-01T00:00', '2026-12-31T23:59'],
    ] as const)(
      'asks by %s for %p once in each widget, up to the point in progress',
      async (granularity, period, start, end) => {
        const requestedUrls = respondWith(published);

        await getAdjustmentServices({ period, granularity });

        expect(joinRangesByWidget(requestedUrls)).toEqual(
          Object.fromEntries(
            Object.keys(idsByWidget).map((widget) => [
              `/es/datos/mercados/${widget}?time_trunc=${granularity}`,
              [{ start, end }],
            ]),
          ),
        );
      },
    );

    test('asks the slow widgets for one calendar year at most in each request', async () => {
      const requestedUrls = respondWith(published);

      await getAdjustmentServices({
        period: { start: '2023-01-01', end: '2025-12-31' },
        granularity: 'year',
      });

      const widgetsAskedForSeveralYears = requestedUrls
        .filter((url) => yearOf(url, 'start_date') !== yearOf(url, 'end_date'))
        .map(({ pathname }) => pathname.replace('/es/datos/mercados/', ''));

      expect(widgetsAskedForSeveralYears.toSorted()).toEqual([
        'banda-regulacion-secundaria',
        'energia-precios-ponderados-gestion-desvios',
        'reserva-potencia-adicional',
      ]);
    });

    test('sends all the requests at once, without waiting for any answer', async () => {
      const { promise: held, resolve: release } = Promise.withResolvers<void>();
      const requestedUrls = respondWith(published, async () => held);

      const answer = getAdjustmentServices({
        period: { start: '2025-01-01', end: '2025-12-31' },
        granularity: 'year',
      });
      const urlsBeforeAnyAnswer = [...requestedUrls];

      release();
      await answer;

      expect(urlsBeforeAnyAnswer).toHaveLength(9);
      expect(requestedUrls).toHaveLength(9);
    });
  });
});
