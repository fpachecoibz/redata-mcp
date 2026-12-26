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

import { getPriceBreakdown } from '../index.ts';

/**
 * Prices and energy of a month or a year, by the id of the indicator.
 */
type Prices = Readonly<Record<string, number>>;

const finalPrice = 'Precio total';

const energy = 'Energía de cierre';

const adjustments = 'Ajustes';

const cost = 'Coste de servicios de ajuste';

const pricesPath = '/es/datos/mercados/componentes-precio-energia-cierre-desglose';

const costsPath = '/es/datos/mercados/coste-servicios-ajuste';

/**
 * What REData publishes, by month as YYYY-MM or by year as YYYY.
 */
type Published = Readonly<{
  /**
   * Prices and energy of each month, by the id of the indicator.
   */
  months?: Readonly<Record<string, Prices>>;

  /**
   * Prices and energy of each year, by the id of the indicator.
   */
  years?: Readonly<Record<string, Prices>>;

  /**
   * Cost of the adjustment services in each month.
   */
  costs?: Readonly<Record<string, number>>;

  /**
   * When the prices were last recalculated, in ISO 8601.
   */
  lastUpdate?: string;
}>;

const startOf = (point: string) => {
  const [year, month = '01'] = point.split('-');
  const isSummerTime = month >= '04' && month <= '10';

  return `${year}-${month}-01T00:00:00.000${isSummerTime ? '+02:00' : '+01:00'}`;
};

const indicatorOf = (
  id: string,
  points: Readonly<Record<string, Prices>>,
  lastUpdate: string | undefined,
) => ({
  id,
  attributes: {
    'last-update': lastUpdate,
    values: Object.entries(points).flatMap(([point, { [id]: value }]) =>
      value === undefined ? [] : [{ value, datetime: startOf(point) }],
    ),
  },
});

const respondWith = (
  { months = {}, years = {}, costs = {}, lastUpdate }: Published,
  beforeAnswer = async () => {},
) => {
  const requestedUrls: URL[] = [];

  const costsById = Object.fromEntries(
    Object.entries(costs).map(([month, value]) => [month, { [cost]: value }]),
  );

  const findPublished = ({ pathname, searchParams }: URL) => {
    if (pathname === costsPath) {
      return costsById;
    }

    return searchParams.get('time_trunc') === 'year' ? years : months;
  };

  spyOn(globalThis, 'fetch').mockImplementation(
    Object.assign(
      async (input: string | URL | Request) => {
        const url = new URL(input instanceof Request ? input.url : input);
        const start = url.searchParams.get('start_date') ?? '';
        const end = url.searchParams.get('end_date') ?? '';

        requestedUrls.push(url);

        await beforeAnswer();

        const found = Object.fromEntries(
          Object.entries(findPublished(url)).filter(
            ([point]) => startOf(point) >= start && startOf(point) <= end,
          ),
        );

        const ids = [...new Set(Object.values(found).flatMap((prices) => Object.keys(prices)))];
        const content = ids.map((id) => indicatorOf(id, found, lastUpdate));

        return content.length > 0
          ? Response.json({
              included: url.pathname === costsPath ? content : [{ attributes: { content } }],
            })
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

const isDayAfter = (start: string, end: string) =>
  Date.parse(start.slice(0, 10)) - Date.parse(end.slice(0, 10)) === 86_400_000;

const countDays = ({ searchParams }: URL) => {
  const [start, end] = ['start_date', 'end_date'].map((name) =>
    Date.parse((searchParams.get(name) ?? '').slice(0, 10)),
  );

  return ((end ?? 0) - (start ?? 0)) / 86_400_000 + 1;
};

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

const monthsOf = (year: string) =>
  Array.from({ length: 12 }, (_, index) => `${year}-${String(index + 1).padStart(2, '0')}`);

const sameCostUntil = (lastMonth: string, value: number) =>
  Object.fromEntries(
    monthsOf(lastMonth.slice(0, 4))
      .filter((month) => month <= lastMonth)
      .map((month) => [month, value]),
  );

describe('getPriceBreakdown', () => {
  beforeEach(() => {
    setSystemTime(new Date('2026-12-25T12:00:00+01:00'));
  });

  afterEach(() => {
    mock.restore();
    setSystemTime();
  });

  describe('when it asks REData', () => {
    const prices: Prices = { [finalPrice]: 100, [energy]: 1000 };

    const published: Published = {
      months: { '2024-01': prices, '2026-11': prices },
      years: { '2022': prices, '2026': prices },
    };

    test.each([
      [
        'month',
        { start: '2024-01-01', end: '2025-12-31' },
        { start: '2024-01-01T00:00', end: '2025-12-31T23:59' },
      ],
      [
        'year',
        { start: '2021-01-01', end: '2025-12-31' },
        { start: '2021-01-01T00:00', end: '2025-12-31T23:59' },
      ],
      [
        'month',
        { start: '2026-01-01', end: '2027-02-28' },
        { start: '2026-01-01T00:00', end: '2026-11-30T23:59' },
      ],
      [
        'year',
        { start: '2026-01-01', end: '2026-12-31' },
        { start: '2026-01-01T00:00', end: '2026-11-30T23:59' },
      ],
    ] as const)(
      'asks for the prices by %s and the costs by month, only of finished months, for %p',
      async (granularity, period, range) => {
        const requestedUrls = respondWith(published);

        await getPriceBreakdown({ period, granularity });

        expect(joinRangesByWidget(requestedUrls)).toEqual({
          [`${pricesPath}?time_trunc=${granularity}`]: [range],
          [`${costsPath}?time_trunc=month`]: [range],
        });
      },
    );

    test.each([
      ['a quarter', 'month', { start: '2024-01-01', end: '2025-12-31' }, 92],
      ['a year', 'year', { start: '2022-01-01', end: '2026-12-31' }, 366],
    ] as const)(
      'asks for the costs of up to %s in each request, by %s for %p',
      async (_length, granularity, period, maxDays) => {
        const requestedUrls = respondWith(published);

        await getPriceBreakdown({ period, granularity });

        const daysOfEachRequest = requestedUrls
          .filter(({ pathname }) => pathname === costsPath)
          .map((url) => countDays(url));

        expect(Math.max(...daysOfEachRequest)).toBeLessThanOrEqual(maxDays);
      },
    );

    test('gives the costs of the months that have one when REData has none for the rest', async () => {
      respondWith({
        months: { '2026-01': prices, '2026-11': prices },
        costs: { '2026-01': 100 },
      });

      const { points } = await getPriceBreakdown({
        period: { start: '2026-01-01', end: '2026-11-30' },
        granularity: 'month',
      });

      expect(points.map(({ adjustmentServices }) => adjustmentServices.cost)).toEqual([
        100,
        undefined,
      ]);
    });

    test('sends all the requests at once, without waiting for any answer', async () => {
      const { promise: held, resolve: release } = Promise.withResolvers<void>();
      const requestedUrls = respondWith(published, async () => held);

      const answer = getPriceBreakdown({
        period: { start: '2022-01-01', end: '2026-12-31' },
        granularity: 'year',
      });
      const urlsBeforeAnyAnswer = [...requestedUrls];

      release();
      await answer;

      expect(urlsBeforeAnyAnswer).toEqual(requestedUrls);
    });
  });

  test('gives by year the yearly prices and energy that REData publishes', async () => {
    respondWith({
      years: {
        '2025': {
          '961': 67.53,
          '964': -0.13,
          '962': 9.85,
          '967': 2.11,
          '963': 3.97,
          '1365': -0.18,
          '968': 0.44,
          '969': -0.07,
          '1292': -0.09,
          '971': 0.05,
          [adjustments]: 16.080_000_000_000_002,
          '970': 0.19,
          [finalPrice]: 83.67,
          [energy]: 242_156_824.117,
        },
      },
      costs: sameCostUntil('2025-12', 100_000.25),
    });

    const { points } = await getPriceBreakdown({
      period: { start: '2025-01-01', end: '2025-12-31' },
      granularity: 'year',
    });

    expect(points).toMatchObject([
      {
        time: '2025-01-01T00:00:00+01:00',
        finalPrice: 83.67,
        components: {
          dayAhead: 67.53,
          intraday: -0.13,
          technicalConstraints: 13.82,
          secondaryReserve: 2.11,
          otherAdjustments: 0.15,
          capacityPayments: 0.19,
        },
        energy: 242_156_824.117,
      },
    ]);
  });

  describe('with the adjustment services', () => {
    test('gives the price that REData publishes for all of them, and its share of the final price', async () => {
      respondWith({
        months: { '2026-10': { '884': 10, '889': 5, [adjustments]: 25.29, [finalPrice]: 192 } },
      });

      const { points } = await getPriceBreakdown({
        period: { start: '2026-10-01', end: '2026-10-31' },
        granularity: 'month',
      });

      expect(points[0]).toMatchObject({
        components: { technicalConstraints: 10, secondaryReserve: 5 },
        adjustmentServices: { price: 25.29, percentage: 13.2 },
      });
    });

    test('gives the cost that REData publishes for a month', async () => {
      respondWith({
        months: { '2026-10': { [adjustments]: 25.29, [finalPrice]: 192, [energy]: 1000 } },
        costs: { '2026-10': 455_708_475.948_78 },
      });

      const { points } = await getPriceBreakdown({
        period: { start: '2026-10-01', end: '2026-10-31' },
        granularity: 'month',
      });

      expect(points[0]?.adjustmentServices.cost).toBe(455_708_476);
    });

    test('adds up the cost of the months of a year', async () => {
      respondWith({
        years: { '2025': { [adjustments]: 16.08, [finalPrice]: 83.67, [energy]: 1000 } },
        costs: sameCostUntil('2025-12', 100.25),
      });

      const { points } = await getPriceBreakdown({
        period: { start: '2025-01-01', end: '2025-12-31' },
        granularity: 'year',
      });

      expect(points[0]?.adjustmentServices.cost).toBe(1203);
    });
  });

  test('takes each code of a month to its component, and keeps the negative ones', async () => {
    respondWith({
      months: {
        '2026-10': {
          '883': 168.45,
          '886': -0.35,
          '884': 18.23,
          '885': 3.03,
          '889': 4.84,
          '1362': -0.89,
          '890': 0.66,
          '891': -0.69,
          '1289': -0.01,
          '893': 0.12,
          [adjustments]: 25.29,
          '892': 0.13,
          [finalPrice]: 192,
          [energy]: 19_171_580.814,
        },
      },
      costs: { '2026-10': 455_708_475.948_78 },
    });

    const { points } = await getPriceBreakdown({
      period: { start: '2026-10-01', end: '2026-10-31' },
      granularity: 'month',
    });

    expect(points).toEqual([
      {
        time: '2026-10-01T00:00:00+02:00',
        finalPrice: 192,
        components: {
          dayAhead: 168.45,
          intraday: -0.35,
          technicalConstraints: 21.26,
          secondaryReserve: 4.84,
          otherAdjustments: -0.81,
          capacityPayments: 0.13,
        },
        adjustmentServices: { price: 25.29, percentage: 13.2, cost: 455_708_476 },
        energy: 19_171_580.814,
      },
    ]);
  });

  test.each([
    ['below zero', { '10406': -0.71 }, -0.71],
    ['of zero', { '10406': 0 }, 0],
    ['as absent when REData does not publish it', {}, undefined],
  ])('gives a gas price cap %s', async (_case, published, gasCap) => {
    respondWith({ months: { '2023-02': { ...published, [finalPrice]: 142.91 } } });

    const { points } = await getPriceBreakdown({
      period: { start: '2023-02-01', end: '2023-02-28' },
      granularity: 'month',
    });

    expect(points[0]?.components.gasCap).toBe(gasCap);
  });

  test('gives only the final price of a month for which REData publishes nothing else', async () => {
    respondWith({ months: { '2026-11': { [finalPrice]: 191.69 } } });

    const { points, missing } = await getPriceBreakdown({
      period: { start: '2026-11-01', end: '2026-11-30' },
      granularity: 'month',
    });

    expect(points).toEqual([
      {
        time: '2026-11-01T00:00:00+01:00',
        finalPrice: 191.69,
        components: {},
        adjustmentServices: {},
      },
    ]);
    expect(missing).toEqual([]);
  });

  describe('when it summarizes the period', () => {
    test('gives the figures of the point when there is only one, also without its energy', async () => {
      respondWith({
        years: { '2025': { '961': 67.53, [finalPrice]: 83.67 } },
        costs: sameCostUntil('2025-12', 100),
      });

      const { summary, points } = await getPriceBreakdown({
        period: { start: '2025-01-01', end: '2025-12-31' },
        granularity: 'year',
      });

      const figures = {
        finalPrice: 83.67,
        components: { dayAhead: 67.53 },
        adjustmentServices: { cost: 1200 },
      };

      expect(summary).toEqual(figures);
      expect(points).toEqual([{ time: '2025-01-01T00:00:00+01:00', ...figures }]);
    });

    test('averages the points by their energy, and adds up their energy and their cost', async () => {
      respondWith({
        years: {
          '2023': { '961': 100, [adjustments]: 10, [finalPrice]: 110, [energy]: 1000.5 },
          '2024': { '961': 200, [adjustments]: 20, [finalPrice]: 220, [energy]: 3001.5 },
        },
        costs: { ...sameCostUntil('2023-12', 100), ...sameCostUntil('2024-12', 200) },
      });

      const { summary } = await getPriceBreakdown({
        period: { start: '2023-01-01', end: '2024-12-31' },
        granularity: 'year',
      });

      expect(summary).toEqual({
        finalPrice: 192.5,
        components: { dayAhead: 175 },
        adjustmentServices: { price: 17.5, percentage: 9.1, cost: 3600 },
        energy: 4002,
      });
    });

    test('counts a component as zero in the points without it', async () => {
      respondWith({
        months: {
          '2023-02': { '10406': 40, [finalPrice]: 140, [energy]: 1000 },
          '2023-03': { [finalPrice]: 100, [energy]: 3000 },
        },
      });

      const { summary } = await getPriceBreakdown({
        period: { start: '2023-02-01', end: '2023-03-31' },
        granularity: 'month',
      });

      expect(summary).toMatchObject({ finalPrice: 110, components: { gasCap: 10 } });
    });

    test('leaves out the cost when a point has none', async () => {
      const month: Prices = { [finalPrice]: 100, [energy]: 1000 };

      respondWith({
        months: { '2026-10': month, '2026-11': month },
        costs: { '2026-10': 100 },
      });

      const { summary, points } = await getPriceBreakdown({
        period: { start: '2026-10-01', end: '2026-11-30' },
        granularity: 'month',
      });

      expect(points[0]?.adjustmentServices.cost).toBe(100);
      expect(summary?.finalPrice).toBe(100);
      expect(summary?.adjustmentServices.cost).toBeUndefined();
    });

    test('gives no summary when a point has no energy to weight it by', async () => {
      respondWith({
        months: {
          '2026-10': { [finalPrice]: 192, [energy]: 1000 },
          '2026-11': { [finalPrice]: 191.69 },
        },
      });

      const { summary, points } = await getPriceBreakdown({
        period: { start: '2026-10-01', end: '2026-11-30' },
        granularity: 'month',
      });

      expect(points.map((point) => point.finalPrice)).toEqual([192, 191.69]);
      expect(summary).toBeUndefined();
    });
  });

  describe('with a year that can lack months', () => {
    const year: Prices = { '961': 67, [finalPrice]: 86.75, [energy]: 1000 };

    test('marks the year in progress as partial, with only its last months missing', async () => {
      respondWith({
        years: { '2025': year, '2026': year },
        costs: { ...sameCostUntil('2025-12', 100), ...sameCostUntil('2026-11', 100) },
      });

      const { summary, points, missing } = await getPriceBreakdown({
        period: { start: '2025-01-01', end: '2026-12-31' },
        granularity: 'year',
      });

      expect(points[0]).not.toHaveProperty('partial');
      expect(points[1]).toMatchObject({ partial: true, adjustmentServices: { cost: 1100 } });
      expect(summary?.partial).toBe(true);
      expect(missing).toEqual([{ start: '2026-12-01', end: '2026-12-31' }]);
    });

    test.each([
      ['2027-01-05', '2026-09-21T13:36:30.000+02:00'],
      ['2027-01-13', '2027-01-12T18:00:00.000+01:00'],
      ['2027-01-31', '2027-01-30T18:00:00.000+01:00'],
    ])(
      'gives a finished year as partial, without December, while it is not published on %s',
      async (today, lastUpdate) => {
        setSystemTime(new Date(`${today}T12:00:00+01:00`));
        respondWith({
          years: { '2026': year },
          costs: sameCostUntil('2026-11', 100),
          lastUpdate,
        });

        const { points, missing } = await getPriceBreakdown({
          period: { start: '2026-01-01', end: '2026-12-31' },
          granularity: 'year',
        });

        expect(points[0]).toMatchObject({ partial: true, adjustmentServices: { cost: 1100 } });
        expect(missing).toEqual([{ start: '2026-12-01', end: '2026-12-31' }]);
      },
    );

    test.each([
      ['2026-12-25', '2026', [{ start: '2026-12-01', end: '2026-12-31' }]],
      ['2027-02-05', '2027', [{ start: '2027-02-01', end: '2027-12-31' }]],
    ])(
      'lists as missing on %s only the last months of %s when no cost is published',
      async (today, lastYear, lastMonths) => {
        setSystemTime(new Date(`${today}T12:00:00+01:00`));
        respondWith({ years: { [lastYear]: year } });

        const { points, missing } = await getPriceBreakdown({
          period: { start: `${lastYear}-01-01`, end: `${lastYear}-12-31` },
          granularity: 'year',
        });

        expect(points[0]).toMatchObject({ finalPrice: 86.75, partial: true });
        expect(points[0]?.adjustmentServices.cost).toBeUndefined();
        expect(missing).toEqual(lastMonths);
      },
    );

    test.each([
      [
        'marks as partial a finished year calculated before its last month was published',
        '2026-09-21T13:36:30.000+02:00',
        true,
      ],
      [
        'gives as whole a finished year calculated once its last month was published',
        '2027-02-20T18:00:00.000+01:00',
        undefined,
      ],
    ] as const)('%s', async (_case, lastUpdate, partial) => {
      setSystemTime(new Date('2027-03-01T12:00:00+01:00'));
      respondWith({
        years: { '2026': year },
        costs: sameCostUntil('2026-12', 100),
        lastUpdate,
      });

      const { summary, points, missing } = await getPriceBreakdown({
        period: { start: '2026-01-01', end: '2026-12-31' },
        granularity: 'year',
      });

      expect(points[0]?.partial).toBe(partial);
      expect(summary?.partial).toBe(partial);
      expect(missing).toEqual([]);
    });

    test('lists a year that REData does not publish as missing', async () => {
      respondWith({ years: { '2024': year }, costs: sameCostUntil('2024-12', 100) });

      const { summary, points, missing } = await getPriceBreakdown({
        period: { start: '2024-01-01', end: '2025-12-31' },
        granularity: 'year',
      });

      expect(points).toHaveLength(1);
      expect(summary?.partial).toBe(true);
      expect(missing).toEqual([{ start: '2025-01-01', end: '2025-12-31' }]);
    });

    test.each([
      ['a finished year', '2025', '2025-12', '2025-05', []],
      ['a finished year', '2025', '2025-12', '2025-12', []],
      [
        'the year in progress',
        '2026',
        '2026-11',
        '2026-05',
        [{ start: '2026-12-01', end: '2026-12-31' }],
      ],
    ])(
      'leaves out the cost of %s, %s with costs until %s, when %s has none, which is not missing',
      async (_case, itsYear, lastMonth, monthWithoutCost, missingMonths) => {
        const costs = Object.fromEntries(
          Object.entries(sameCostUntil(lastMonth, 100)).filter(
            ([month]) => month !== monthWithoutCost,
          ),
        );

        respondWith({ years: { [itsYear]: year }, costs });

        const { points, missing } = await getPriceBreakdown({
          period: { start: `${itsYear}-01-01`, end: `${itsYear}-12-31` },
          granularity: 'year',
        });

        expect(points[0]?.finalPrice).toBe(86.75);
        expect(points[0]?.adjustmentServices.cost).toBeUndefined();
        expect(missing).toEqual(missingMonths);
      },
    );
  });
});
