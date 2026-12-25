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
import type { PriceBreakdown } from '../index.ts';

type Month = Readonly<Record<string, number>>;

type Months = Readonly<Record<string, Month>>;

const finalPrice = 'Precio total';

const energy = 'Energía de cierre';

const groups = {
  Mercados: ['883', '886'],
  Ajustes: ['884', '885', '889', '1362', '890', '891', '1289', '893', 'Ajustes'],
  Pagos: ['892', '10406'],
  [finalPrice]: [finalPrice],
  [energy]: [energy],
};

const startOf = (month: string) => {
  const isSummerTime = month.slice(5) >= '04' && month.slice(5) <= '10';

  return `${month}-01T00:00:00.000${isSummerTime ? '+02:00' : '+01:00'}`;
};

const indicatorOf = (id: string, months: Months) => ({
  id,
  attributes: {
    values: Object.entries(months).flatMap(([month, { [id]: value }]) =>
      value === undefined ? [] : [{ value, datetime: startOf(month) }],
    ),
  },
});

const bodyWith = (months: Months) => ({
  included: Object.entries(groups).map(([id, codes]) => ({
    id,
    attributes: {
      content: codes
        .map((code) => indicatorOf(code, months))
        .filter(({ attributes }) => attributes.values.length > 0),
    },
  })),
});

const respondWithMonths = (months: Months, beforeAnswer = async () => {}) => {
  const requestedUrls: string[] = [];

  spyOn(globalThis, 'fetch').mockImplementation(
    Object.assign(
      async (input: string | URL | Request) => {
        const url = new URL(input instanceof Request ? input.url : input);
        const firstMonth = url.searchParams.get('start_date')?.slice(0, 7) ?? '';
        const lastMonth = url.searchParams.get('end_date')?.slice(0, 7) ?? '';

        requestedUrls.push(decodeURIComponent(url.href));

        await beforeAnswer();

        const found = Object.entries(months).filter(
          ([month]) => month >= firstMonth && month <= lastMonth,
        );

        return found.length > 0
          ? Response.json(bodyWith(Object.fromEntries(found)))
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

const urlOf = (firstDay: string, lastDay: string) =>
  `https://apidatos.ree.es/es/datos/mercados/componentes-precio-energia-cierre-desglose?start_date=${firstDay}T00:00&end_date=${lastDay}T23:59&time_trunc=month`;

const october2026: Month = {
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
  Ajustes: 25.29,
  '892': 0.13,
  [finalPrice]: 192,
  [energy]: 19_171_580.814,
};

const addUpComponents = (breakdown: PriceBreakdown['summary'] | undefined) => {
  const parts = Object.values(breakdown?.components ?? {}).filter((part) => part !== undefined);

  return Number(parts.reduce((total, part) => total + part, 0).toFixed(2));
};

describe('getPriceBreakdown', () => {
  beforeEach(() => {
    setSystemTime(new Date('2026-12-25T12:00:00+01:00'));
  });

  afterEach(() => {
    mock.restore();
    setSystemTime();
  });

  describe('when it asks REData', () => {
    const month: Month = { '883': 100, [finalPrice]: 100, [energy]: 1000 };

    test('asks for 24 months at once, in the only scope', async () => {
      const requestedUrls = respondWithMonths({ '2024-01': month, '2025-12': month });

      await getPriceBreakdown({
        period: { start: '2024-01-01', end: '2025-12-31' },
        granularity: 'month',
      });

      expect(requestedUrls).toEqual([urlOf('2024-01-01', '2025-12-31')]);
    });

    test('asks for the months of each year of five, before the first answer', async () => {
      const allSent = Promise.withResolvers<undefined>();
      let sent = 0;

      const requestedUrls = respondWithMonths(
        {
          '2022-01': month,
          '2023-01': month,
          '2024-01': month,
          '2025-01': month,
          '2026-01': month,
        },
        async () => {
          sent += 1;

          if (sent === 5) {
            allSent.resolve(undefined);
          }

          await allSent.promise;
        },
      );

      const { points } = await getPriceBreakdown({
        period: { start: '2022-01-01', end: '2026-12-31' },
        granularity: 'year',
      });

      expect(requestedUrls.toSorted()).toEqual([
        urlOf('2022-01-01', '2022-12-31'),
        urlOf('2023-01-01', '2023-12-31'),
        urlOf('2024-01-01', '2024-12-31'),
        urlOf('2025-01-01', '2025-12-31'),
        urlOf('2026-01-01', '2026-11-30'),
      ]);
      expect(points.map(({ time }) => time)).toEqual([
        '2022-01-01T00:00:00+01:00',
        '2023-01-01T00:00:00+01:00',
        '2024-01-01T00:00:00+01:00',
        '2025-01-01T00:00:00+01:00',
        '2026-01-01T00:00:00+01:00',
      ]);
    });

    test('does not ask for the month in progress, nor for those to come', async () => {
      const requestedUrls = respondWithMonths({ '2026-10': october2026 });

      await getPriceBreakdown({
        period: { start: '2026-10-01', end: '2027-02-28' },
        granularity: 'month',
      });

      expect(requestedUrls).toEqual([urlOf('2026-10-01', '2026-11-30')]);
    });
  });

  test('takes each code to its component, and keeps the negative ones', async () => {
    respondWithMonths({ '2026-10': october2026 });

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
          difference: -1.52,
        },
        adjustmentServices: { price: 25.29, percentage: 13.2, cost: 484_849_279 },
        energy: 19_171_580.814,
      },
    ]);
  });

  test('averages the months of a year by their energy', async () => {
    respondWithMonths({
      '2022-01': { '883': 100, '884': 2, [finalPrice]: 102, [energy]: 1000 },
      '2022-02': { '883': 200, '884': 6, [finalPrice]: 206, [energy]: 3000 },
    });

    const { points } = await getPriceBreakdown({
      period: { start: '2022-01-01', end: '2022-12-31' },
      granularity: 'year',
    });

    expect(points).toMatchObject([
      {
        time: '2022-01-01T00:00:00+01:00',
        finalPrice: 180,
        components: { dayAhead: 175, technicalConstraints: 5 },
        adjustmentServices: { price: 5, percentage: 2.8 },
        energy: 4000,
      },
    ]);
  });

  test('adds up the cost of each month instead of multiplying the average of the year', async () => {
    respondWithMonths({
      '2022-01': { '883': 100, '884': 10.01, [finalPrice]: 110.01, [energy]: 1000 },
      '2022-02': { '883': 100, '884': 20.02, [finalPrice]: 120.02, [energy]: 3000 },
    });

    const { points } = await getPriceBreakdown({
      period: { start: '2022-01-01', end: '2022-12-31' },
      granularity: 'year',
    });

    expect(points[0]?.adjustmentServices).toMatchObject({ price: 17.52, cost: 70_070 });
  });

  describe('with the gas price cap', () => {
    test('gives it in the months when it changed the price, also if it lowered it', async () => {
      respondWithMonths({
        '2023-01': { '883': 73.17, '10406': 2.9, [finalPrice]: 76.07, [energy]: 20_838_465.603 },
        '2023-02': { '883': 135.5, '10406': -0.71, [finalPrice]: 134.79, [energy]: 19_363_777.458 },
      });

      const { points } = await getPriceBreakdown({
        period: { start: '2023-01-01', end: '2023-02-28' },
        granularity: 'month',
      });

      expect(points.map(({ components }) => components)).toMatchObject([
        { dayAhead: 73.17, gasCap: 2.9, difference: 0 },
        { dayAhead: 135.5, gasCap: -0.71, difference: 0 },
      ]);
    });

    test.each([
      ['REData gives a zero', { '10406': 0 }],
      ['REData leaves it out', {}],
    ])('leaves it out of a month when %s', async (_case, gasCap) => {
      respondWithMonths({
        '2024-01': { '883': 76.87, ...gasCap, [finalPrice]: 76.87, [energy]: 21_055_819.801 },
      });

      const { points } = await getPriceBreakdown({
        period: { start: '2024-01-01', end: '2024-01-31' },
        granularity: 'month',
      });

      expect(points[0]?.components).not.toHaveProperty('gasCap');
    });

    test('counts the months without it in the average of a year', async () => {
      respondWithMonths({
        '2023-01': { '883': 100, '10406': 40, [finalPrice]: 140, [energy]: 1000 },
        '2023-02': { '883': 100, [finalPrice]: 100, [energy]: 3000 },
      });

      const { points } = await getPriceBreakdown({
        period: { start: '2023-01-01', end: '2023-12-31' },
        granularity: 'year',
      });

      expect(points[0]).toMatchObject({ finalPrice: 110, components: { gasCap: 10 } });
    });
  });

  test.each([
    [
      'positive until June 2020, and without a code that does not exist yet',
      '2014-01',
      {
        '883': 36.39,
        '886': -0.08,
        '884': 4.11,
        '885': 0.29,
        '889': 1.44,
        '890': 0.48,
        '891': -0.1,
        '1289': 0,
        '893': 0.02,
        '892': 7,
        [finalPrice]: 50.51,
        [energy]: 21_154_193.43,
      },
      { otherAdjustments: 0.4, difference: 0.96 },
      50.51,
    ],
    [
      'zero until May 2025',
      '2024-10',
      {
        '883': 70.12,
        '886': -0.07,
        '884': 4.84,
        '885': 5.5,
        '889': 3.07,
        '1362': -0.12,
        '890': 0.47,
        '891': 0.67,
        '1289': -0.11,
        '893': 0.06,
        '892': 0.16,
        [finalPrice]: 84.59,
        [energy]: 19_037_627.334,
      },
      { otherAdjustments: 0.97, difference: 0 },
      84.59,
    ],
    [
      'negative since June 2025',
      '2026-10',
      october2026,
      { otherAdjustments: -0.81, difference: -1.52 },
      192,
    ],
  ])('closes the sum with a difference that is %s', async (_case, month, prices, parts, total) => {
    respondWithMonths({ [month]: prices });

    const { points } = await getPriceBreakdown({
      period: { start: `${month}-01`, end: `${month}-31` },
      granularity: 'month',
    });

    expect(points[0]?.components).toMatchObject(parts);
    expect(addUpComponents(points[0])).toBe(total);
  });

  test('takes a month without its energy as not published, because it cannot be weighted', async () => {
    respondWithMonths({
      '2026-10': october2026,
      '2026-11': { '883': 170.6, [finalPrice]: 191.69 },
    });

    const { summary, points, missing } = await getPriceBreakdown({
      period: { start: '2026-10-01', end: '2026-11-30' },
      granularity: 'month',
    });

    expect(summary).toMatchObject({ finalPrice: 192, partial: true });
    expect(points).toHaveLength(1);
    expect(missing).toEqual([{ start: '2026-11-01', end: '2026-11-30' }]);
  });

  test('starts a year on 1 January, also when January is not published', async () => {
    respondWithMonths({
      '2025-01': { '883': 100.3, [finalPrice]: 111.93 },
      '2025-02': { '883': 110.71, [finalPrice]: 127.2, [energy]: 19_242_913.862 },
      '2025-07': { '883': 70.43, [finalPrice]: 85, [energy]: 22_224_829.932 },
    });

    const { points } = await getPriceBreakdown({
      period: { start: '2025-01-01', end: '2025-12-31' },
      granularity: 'year',
    });

    expect(points.map(({ time }) => time)).toEqual(['2025-01-01T00:00:00+01:00']);
  });

  test.each(['month', 'year'] as const)(
    'summarizes the whole period weighted by energy, by %s',
    async (granularity) => {
      respondWithMonths({
        '2022-12': { '883': 100, '884': 10.01, [finalPrice]: 110.01, [energy]: 1000 },
        '2023-01': { '883': 200, '884': 20.02, [finalPrice]: 220.02, [energy]: 3000 },
      });

      const { summary } = await getPriceBreakdown({
        period: { start: '2022-01-01', end: '2023-12-31' },
        granularity,
      });

      expect(summary).toMatchObject({
        finalPrice: 192.52,
        components: { dayAhead: 175, technicalConstraints: 17.52, difference: 0 },
        adjustmentServices: { price: 17.52, percentage: 9.1, cost: 70_070 },
        energy: 4000,
      });
    },
  );

  test('keeps the components adding up to the final price when they are rounded', async () => {
    respondWithMonths({
      '2022-01': {
        '883': 10.01,
        '886': 0.01,
        '884': 1.01,
        '889': 1.01,
        '890': 0.01,
        '892': 1.01,
        [finalPrice]: 13.06,
        [energy]: 4000,
      },
      '2022-02': {
        '883': 10,
        '884': 1,
        '889': 1,
        '892': 1,
        [finalPrice]: 13,
        [energy]: 1000,
      },
    });

    const { points, summary } = await getPriceBreakdown({
      period: { start: '2022-01-01', end: '2022-12-31' },
      granularity: 'year',
    });

    expect(points[0]).toMatchObject({
      finalPrice: 13.05,
      components: {
        dayAhead: 10.01,
        intraday: 0.01,
        technicalConstraints: 1.01,
        secondaryReserve: 1.01,
        otherAdjustments: 0.01,
        capacityPayments: 1.01,
        difference: -0.01,
      },
      adjustmentServices: { price: 2.03 },
    });
    expect(addUpComponents(points[0])).toBe(13.05);
    expect(addUpComponents(summary)).toBe(13.05);
  });
});
