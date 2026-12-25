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

import { getDemandChange } from '../index.ts';

/**
 * Figures of a point, by the code of their indicator.
 */
type Figures = Readonly<Record<string, number>>;

/**
 * Figures of a widget, by the time of their point as REData gives it.
 */
type Series = Readonly<Record<string, Figures>>;

const bodyWith = (series: Series, lastUpdate?: string) => ({
  included: [...new Set(Object.values(series).flatMap((figures) => Object.keys(figures)))].map(
    (id) => ({
      id,
      attributes: {
        'last-update': lastUpdate,
        values: Object.entries(series).flatMap(([datetime, { [id]: value }]) =>
          value === undefined ? [] : [{ value, datetime }],
        ),
      },
    }),
  ),
});

const respondWith = (
  widgets: Readonly<Record<string, Series>>,
  beforeAnswer: (sent: number) => Promise<void> = async () => {},
  lastUpdate?: string,
) => {
  const requestedUrls: string[] = [];

  spyOn(globalThis, 'fetch').mockImplementation(
    Object.assign(
      async (input: string | URL | Request) => {
        const url = new URL(input instanceof Request ? input.url : input);
        const start = url.searchParams.get('start_date') ?? '';
        const end = url.searchParams.get('end_date') ?? '';

        requestedUrls.push(decodeURIComponent(url.href));

        await beforeAnswer(requestedUrls.length);

        const found = Object.entries(
          widgets[url.pathname.replace('/es/datos/demanda/', '')] ?? {},
        ).filter(([datetime]) => datetime >= start && datetime <= end);

        return found.length > 0
          ? Response.json(bodyWith(Object.fromEntries(found), lastUpdate))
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

const urlOf = (widget: string, firstDay: string, lastDay: string, granularity = 'month') =>
  `https://apidatos.ree.es/es/datos/demanda/${widget}?start_date=${firstDay}T00:00&end_date=${lastDay}T23:59&time_trunc=${granularity}`;

const dayInMilliseconds = 86_400_000;

const demandUntil = (lastDay: string, days = 15) => ({
  evolucion: Object.fromEntries(
    Array.from({ length: days }, (_, index) => {
      const day = new Date(Date.parse(lastDay) - (days - 1 - index) * dayInMilliseconds);

      return [`${day.toISOString().slice(0, 10)}T00:00:00.000+01:00`, { '10297': 702_113.5 }];
    }),
  ),
});

describe('getDemandChange', () => {
  beforeEach(() => {
    setSystemTime(new Date('2026-12-25T12:00:00+01:00'));
  });

  afterEach(() => {
    mock.restore();
    setSystemTime();
  });

  test.each([
    ['mainland', 'geo_limit=peninsular&geo_ids=8741'],
    ['canary_islands', 'geo_limit=canarias&geo_ids=8742'],
    ['balearic_islands', 'geo_limit=baleares&geo_ids=8743'],
  ] as const)('takes each code of %s to its component', async (region, scope) => {
    const requestedUrls = respondWith({
      'variacion-componentes': {
        '2025-12-01T00:00': { '1570': 1, '1571': 2, '1572': 3, '1': 6 },
      },
      'variacion-componentes-anual': {
        '2025-12-01T00:00': { '1573': 10, '1574': 20, '1575': 30, '1': 60 },
      },
      'variacion-componentes-movil': {
        '2025-12-01T00:00': { '1576': 100, '1577': 200, '1578': 300, '1': 600 },
      },
    });

    const byMonth = await getDemandChange({
      region,
      period: { start: '2025-12-01', end: '2025-12-31' },
      granularity: 'month',
    });
    const byYear = await getDemandChange({
      region,
      period: { start: '2025-01-01', end: '2025-12-31' },
      granularity: 'year',
    });

    expect(byMonth.points).toEqual([
      {
        time: '2025-12-01T00:00:00+01:00',
        change: 6,
        components: { calendar: 1, temperature: 2, underlying: 3 },
      },
    ]);
    expect(byYear.points).toEqual([
      {
        time: '2025-01-01T00:00:00+01:00',
        change: 60,
        components: { calendar: 10, temperature: 20, underlying: 30 },
      },
    ]);
    expect(byYear.last12Months).toEqual({
      period: { start: '2025-01-01', end: '2025-12-31' },
      change: 600,
      components: { calendar: 100, temperature: 200, underlying: 300 },
    });
    expect(requestedUrls).toHaveLength(4);
    expect(
      requestedUrls.every((url) => url.endsWith(`&geo_trunc=electric_system&${scope}`)),
    ).toBeTrue();
  });

  describe('when it asks REData', () => {
    const month = { '1729': 1, '1730': 2, '1731': 3, '1': 6 };
    const yearToDate = { '1732': 1, '1733': 2, '1734': 3, '1': 6 };
    const last12Months = { '1735': 1, '1736': 2, '1737': 3, '1': 6 };

    test('asks for 24 months at once, only up to today', async () => {
      const requestedUrls = respondWith({
        'variacion-componentes': { '2025-01-01T00:00': month, '2026-12-01T00:00': month },
        'variacion-componentes-movil': { '2026-12-01T00:00': last12Months },
      });

      await getDemandChange({
        region: 'spain',
        period: { start: '2025-01-01', end: '2026-12-31' },
        granularity: 'month',
      });

      expect(requestedUrls.toSorted()).toEqual([
        urlOf('evolucion', '2026-12-15', '2026-12-25', 'day'),
        urlOf('variacion-componentes-movil', '2026-11-01', '2026-12-25'),
        urlOf('variacion-componentes', '2025-01-01', '2026-12-25'),
      ]);
    });

    test('asks only for the last two months of an old year', async () => {
      const requestedUrls = respondWith({
        'variacion-componentes-anual': { '2024-12-01T00:00': yearToDate },
        'variacion-componentes-movil': { '2024-12-01T00:00': last12Months },
      });

      await getDemandChange({
        region: 'spain',
        period: { start: '2024-01-01', end: '2024-12-31' },
        granularity: 'year',
      });

      expect(requestedUrls.toSorted()).toEqual([
        urlOf('variacion-componentes-anual', '2024-11-01', '2024-12-31'),
        urlOf('variacion-componentes-movil', '2024-11-01', '2024-12-31'),
      ]);
    });

    test('sends everything before the first answer, also what tells the last day with data', async () => {
      setSystemTime(new Date('2026-12-02T12:00:00+01:00'));

      const allSent = Promise.withResolvers<undefined>();

      const requestedUrls = respondWith(
        {
          'variacion-componentes-anual': {
            '2022-12-01T00:00': yearToDate,
            '2023-12-01T00:00': yearToDate,
            '2024-12-01T00:00': yearToDate,
            '2025-12-01T00:00': yearToDate,
            '2026-11-01T00:00': yearToDate,
          },
          'variacion-componentes-movil': { '2026-11-01T00:00': last12Months },
          evolucion: { '2026-11-30T00:00:00.000+01:00': { '10297': 702_113.5 } },
        },
        async (sent) => {
          if (sent === 8) {
            allSent.resolve(undefined);
          }

          await allSent.promise;
        },
      );

      const { points } = await getDemandChange({
        region: 'spain',
        period: { start: '2022-01-01', end: '2026-12-02' },
        granularity: 'year',
      });

      expect(requestedUrls.toSorted()).toEqual([
        urlOf('evolucion', '2026-11-22', '2026-11-30', 'day'),
        urlOf('evolucion', '2026-12-01', '2026-12-02', 'day'),
        urlOf('variacion-componentes-anual', '2022-11-01', '2022-12-31'),
        urlOf('variacion-componentes-anual', '2023-11-01', '2023-12-31'),
        urlOf('variacion-componentes-anual', '2024-11-01', '2024-12-31'),
        urlOf('variacion-componentes-anual', '2025-11-01', '2025-12-31'),
        urlOf('variacion-componentes-anual', '2026-11-01', '2026-12-02'),
        urlOf('variacion-componentes-movil', '2026-11-01', '2026-12-02'),
      ]);
      expect(points.map(({ time }) => time)).toEqual([
        '2022-01-01T00:00:00+01:00',
        '2023-01-01T00:00:00+01:00',
        '2024-01-01T00:00:00+01:00',
        '2025-01-01T00:00:00+01:00',
        '2026-01-01T00:00:00+01:00',
      ]);
    });

    test.each([
      ['asks', 'ended 10 days ago', '2026-12-10', true],
      ['does not ask', 'ended 11 days ago', '2026-12-11', false],
    ])('%s for the last days with demand when the period %s', async (_verb, _case, today, asks) => {
      setSystemTime(new Date(`${today}T12:00:00+01:00`));

      const requestedUrls = respondWith({
        'variacion-componentes': { '2026-11-01T00:00': month },
        'variacion-componentes-movil': { '2026-11-01T00:00': last12Months },
      });

      await getDemandChange({
        region: 'spain',
        period: { start: '2026-10-01', end: '2026-11-30' },
        granularity: 'month',
      });

      expect(requestedUrls.some((url) => url.includes('/evolucion?'))).toBe(asks);
    });

    test('asks for the last days with demand of the same region', async () => {
      setSystemTime(new Date('2026-12-02T12:00:00+01:00'));

      const requestedUrls = respondWith({
        'variacion-componentes': {
          '2026-11-01T00:00': { '1570': 1.5, '1571': -9.9, '1572': 2.738, '1': -5.662 },
        },
        'variacion-componentes-movil': {
          '2026-11-01T00:00': { '1576': 0.304, '1577': 0.747, '1578': 4.328, '1': 5.379 },
        },
        evolucion: { '2026-11-30T00:00:00.000+01:00': { '10297': 15_112.4 } },
      });

      const { points } = await getDemandChange({
        region: 'balearic_islands',
        period: { start: '2026-11-01', end: '2026-11-30' },
        granularity: 'month',
      });

      expect(points).toMatchObject([{ change: -5.662 }]);
      expect(requestedUrls).toContain(
        `${urlOf('evolucion', '2026-11-22', '2026-11-30', 'day')}&geo_trunc=electric_system&geo_limit=baleares&geo_ids=8743`,
      );
    });
  });

  test('gives the total and the causes there are when one of them has no figure', async () => {
    respondWith({
      'variacion-componentes': {
        '2026-10-01T00:00': { '1729': -1.371, '1730': -0.307, '1731': 2.772, '1': 1.094 },
        '2026-11-01T00:00': { '1729': 0.265, '1730': -1.274, '1': -0.835 },
      },
      'variacion-componentes-movil': {
        '2026-11-01T00:00': { '1736': 0.967, '1737': 1.936, '1': 2.98 },
      },
    });

    const { last12Months, points, missing } = await getDemandChange({
      region: 'spain',
      period: { start: '2026-09-01', end: '2026-11-30' },
      granularity: 'month',
    });

    expect(points).toEqual([
      {
        time: '2026-10-01T00:00:00+02:00',
        change: 1.094,
        components: { calendar: -1.371, temperature: -0.307, underlying: 2.772 },
      },
      {
        time: '2026-11-01T00:00:00+01:00',
        change: -0.835,
        components: { calendar: 0.265, temperature: -1.274 },
      },
    ]);
    expect(last12Months).toEqual({
      period: { start: '2025-12-01', end: '2026-11-30' },
      change: 2.98,
      components: { temperature: 0.967, underlying: 1.936 },
    });
    expect(missing).toEqual([{ start: '2026-09-01', end: '2026-09-30' }]);
  });

  test('gives the last 12 months up to the last month of the period with data', async () => {
    respondWith({
      'variacion-componentes': {
        '2026-10-01T00:00': { '1729': -1.371, '1730': -0.307, '1731': 2.772, '1': 1.094 },
      },
      'variacion-componentes-movil': {
        '2026-10-01T00:00': { '1735': 0.1, '1736': 1.2, '1737': 2.1, '1': 3.4 },
      },
    });

    const { last12Months } = await getDemandChange({
      region: 'spain',
      period: { start: '2026-10-01', end: '2026-11-30' },
      granularity: 'month',
    });

    expect(last12Months).toMatchObject({
      period: { start: '2025-11-01', end: '2026-10-31' },
      change: 3.4,
    });
  });

  test('gives the year before whole, and the current one as missing, when January has no data yet', async () => {
    setSystemTime(new Date('2027-01-02T12:00:00+01:00'));
    respondWith({
      'variacion-componentes-anual': {
        '2026-11-01T00:00': { '1732': 0.002, '1733': 0.931, '1734': 1.833, '1': 2.766 },
        '2026-12-01T00:00': { '1732': 0.1, '1733': 0.8, '1734': 1.7, '1': 2.6 },
      },
      'variacion-componentes-movil': {
        '2026-11-01T00:00': { '1735': 0.077, '1736': 0.967, '1737': 1.936, '1': 2.98 },
        '2026-12-01T00:00': { '1735': 0.1, '1736': 0.8, '1737': 1.7, '1': 2.6 },
      },
      ...demandUntil('2026-12-31'),
    });

    const answer = await getDemandChange({
      region: 'spain',
      period: { start: '2026-01-01', end: '2027-01-02' },
      granularity: 'year',
    });

    const figures = {
      change: 2.6,
      components: { calendar: 0.1, temperature: 0.8, underlying: 1.7 },
    };

    expect(answer.last12Months).toEqual({
      period: { start: '2026-01-01', end: '2026-12-31' },
      ...figures,
    });
    expect(answer.missing).toEqual([{ start: '2027-01-01', end: '2027-01-02' }]);
    expect(answer.points).toEqual([{ time: '2026-01-01T00:00:00+01:00', ...figures }]);
  });

  test('does not answer with the year before when January has no data yet', async () => {
    setSystemTime(new Date('2027-01-02T12:00:00+01:00'));
    respondWith({
      'variacion-componentes-anual': {
        '2026-12-01T00:00': { '1732': 0.1, '1733': 0.8, '1734': 1.7, '1': 2.6 },
      },
      'variacion-componentes-movil': {
        '2026-12-01T00:00': { '1735': 0.1, '1736': 0.8, '1737': 1.7, '1': 2.6 },
      },
      ...demandUntil('2026-12-31'),
    });

    const answer = getDemandChange({
      region: 'spain',
      period: { start: '2027-01-01', end: '2027-01-02' },
      granularity: 'year',
    });

    await expect(answer).rejects.toThrow(
      'There is no data on the change in demand of "spain" from 2027-01-01 to 2027-01-02.',
    );
  });

  describe('on day 2 of a month', () => {
    const widgets = {
      'variacion-componentes': {
        '2026-10-01T00:00': { '1729': -1.371, '1730': -0.307, '1731': 2.772, '1': 1.094 },
        '2026-11-01T00:00': { '1729': 0.265, '1730': -1.274, '1731': 0.174, '1': -0.835 },
      },
      'variacion-componentes-anual': {
        '2026-10-01T00:00': { '1732': -0.023, '1733': 1.147, '1734': 2, '1': 3.124 },
        '2026-11-01T00:00': { '1732': 0.002, '1733': 0.931, '1734': 1.833, '1': 2.766 },
      },
      'variacion-componentes-movil': {
        '2026-10-01T00:00': { '1735': 0.1, '1736': 1.2, '1737': 2.1, '1': 3.4 },
        '2026-11-01T00:00': { '1735': 0.077, '1736': 0.967, '1737': 1.936, '1': 2.98 },
      },
    };

    beforeEach(() => {
      setSystemTime(new Date('2026-12-02T12:00:00+01:00'));
    });

    const october = {
      time: '2026-10-01T00:00:00+02:00',
      change: 1.094,
      components: { calendar: -1.371, temperature: -0.307, underlying: 2.772 },
    };

    const november = {
      time: '2026-11-01T00:00:00+01:00',
      change: -0.835,
      components: { calendar: 0.265, temperature: -1.274, underlying: 0.174 },
    };

    const byMonth = {
      region: 'spain',
      period: { start: '2026-10-01', end: '2026-12-02' },
      granularity: 'month',
    } as const;

    const byYear = {
      region: 'spain',
      period: { start: '2026-01-01', end: '2026-12-02' },
      granularity: 'year',
    } as const;

    test('marks the month just finished as partial while its last days have no data', async () => {
      respondWith({ ...widgets, ...demandUntil('2026-11-29') });

      const { last12Months, points, missing } = await getDemandChange(byMonth);

      expect(points).toEqual([october, { ...november, partial: true, lastDay: '2026-11-29' }]);
      expect(last12Months).toEqual({
        period: { start: '2025-11-30', end: '2026-11-29' },
        change: 2.98,
        components: { calendar: 0.077, temperature: 0.967, underlying: 1.936 },
        partial: true,
      });
      expect(missing).toEqual([{ start: '2026-12-01', end: '2026-12-02' }]);
    });

    test('takes the year up to the last day with data of the month just finished', async () => {
      respondWith({ ...widgets, ...demandUntil('2026-11-29') });

      const { points, missing } = await getDemandChange(byYear);

      expect(points).toMatchObject([{ change: 2.766, partial: true, lastDay: '2026-11-29' }]);
      expect(missing).toEqual([{ start: '2026-12-01', end: '2026-12-02' }]);
    });

    test('gives the month just finished as whole once its last day has data', async () => {
      respondWith({ ...widgets, ...demandUntil('2026-11-30') });

      const { last12Months, points } = await getDemandChange(byMonth);

      expect(points).toEqual([october, november]);
      expect(last12Months).toEqual({
        period: { start: '2025-12-01', end: '2026-11-30' },
        change: 2.98,
        components: { calendar: 0.077, temperature: 0.967, underlying: 1.936 },
      });
    });

    test('takes the year up to the month just finished, when it is the last one with data', async () => {
      respondWith({ ...widgets, ...demandUntil('2026-11-30') });

      const { last12Months, points, missing } = await getDemandChange(byYear);

      expect(points).toMatchObject([{ change: 2.766, partial: true, lastDay: '2026-11-30' }]);
      expect(last12Months.partial).toBeUndefined();
      expect(missing).toEqual([{ start: '2026-12-01', end: '2026-12-02' }]);
    });

    test('marks a month as partial without its last day when no recent day has demand', async () => {
      respondWith(widgets);

      const { last12Months, points } = await getDemandChange(byMonth);

      expect(points).toEqual([october, { ...november, partial: true }]);
      expect(last12Months).toMatchObject({
        period: { start: '2025-12-01', end: '2026-11-30' },
        partial: true,
      });
    });

    test('marks the month in progress as partial without its last day when its demand is not there yet', async () => {
      respondWith({
        ...widgets,
        ...demandUntil('2026-11-30'),
        'variacion-componentes': {
          '2026-12-01T00:00': { '1729': 1, '1730': 2, '1731': 3, '1': 6 },
        },
      });

      const { points } = await getDemandChange(byMonth);

      expect(points).toEqual([
        {
          time: '2026-12-01T00:00:00+01:00',
          change: 6,
          components: { calendar: 1, temperature: 2, underlying: 3 },
          partial: true,
        },
      ]);
    });
  });

  describe('on the last day of a year, when it already has a figure', () => {
    beforeEach(() => {
      setSystemTime(new Date('2026-12-31T12:00:00+01:00'));
      respondWith(
        {
          'variacion-componentes': {
            '2026-12-01T00:00': { '1729': 1, '1730': 2, '1731': 3, '1': 6 },
          },
          'variacion-componentes-anual': {
            '2026-12-01T00:00': { '1732': 1, '1733': 2, '1734': 3, '1': 6 },
          },
          'variacion-componentes-movil': {
            '2026-12-01T00:00': { '1735': 1, '1736': 2, '1737': 3, '1': 6 },
          },
          ...demandUntil('2026-12-31'),
        },
        undefined,
        '2026-12-31T11:38:05.000+01:00',
      );
    });

    test.each([
      ['month', '2026-12-01'],
      ['year', '2026-01-01'],
    ] as const)('marks the %s and the last 12 months as partial', async (granularity, start) => {
      const { last12Months, points } = await getDemandChange({
        region: 'spain',
        period: { start, end: '2026-12-31' },
        granularity,
      });

      expect(points).toMatchObject([{ partial: true, lastDay: '2026-12-31' }]);
      expect(last12Months).toMatchObject({
        period: { start: '2026-01-01', end: '2026-12-31' },
        partial: true,
      });
    });
  });

  test('starts the last 12 months on 1 March when they end on 28 February of a leap year', async () => {
    setSystemTime(new Date('2028-03-01T12:00:00+01:00'));
    respondWith({
      'variacion-componentes': {
        '2028-02-01T00:00': { '1729': 1, '1730': 2, '1731': 3, '1': 6 },
      },
      'variacion-componentes-movil': {
        '2028-02-01T00:00': { '1735': 1, '1736': 2, '1737': 3, '1': 6 },
      },
      ...demandUntil('2028-02-28'),
    });

    const { last12Months } = await getDemandChange({
      region: 'spain',
      period: { start: '2028-02-01', end: '2028-02-29' },
      granularity: 'month',
    });

    expect(last12Months.period).toEqual({ start: '2027-03-01', end: '2028-02-28' });
  });
});
