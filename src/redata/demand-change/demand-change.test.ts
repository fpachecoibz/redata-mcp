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

const bodyWith = (series: Series) => ({
  included: [...new Set(Object.values(series).flatMap((figures) => Object.keys(figures)))].map(
    (id) => ({
      id,
      attributes: {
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

const urlOf = (widget: string, firstDay: string, lastDay: string, granularity = 'month') =>
  `https://apidatos.ree.es/es/datos/demanda/${widget}?start_date=${firstDay}T00:00&end_date=${lastDay}T23:59&time_trunc=${granularity}`;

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

    test('asks for 24 months at once, only up to the end of the last month finished', async () => {
      const requestedUrls = respondWith({
        'variacion-componentes': { '2025-01-01T00:00': month, '2026-11-01T00:00': month },
        'variacion-componentes-movil': { '2026-11-01T00:00': last12Months },
      });

      await getDemandChange({
        region: 'spain',
        period: { start: '2025-01-01', end: '2026-12-25' },
        granularity: 'month',
      });

      expect(requestedUrls.toSorted()).toEqual([
        urlOf('variacion-componentes-movil', '2026-10-01', '2026-11-30'),
        urlOf('variacion-componentes', '2025-01-01', '2026-11-30'),
      ]);
    });

    test('asks only for the last month of an old year', async () => {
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
        urlOf('variacion-componentes-anual', '2024-12-01', '2024-12-31'),
        urlOf('variacion-componentes-movil', '2024-12-01', '2024-12-31'),
      ]);
    });

    test('sends everything before the first answer, also the check of the last day', async () => {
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
          if (sent === 7) {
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
        urlOf('evolucion', '2026-11-30', '2026-11-30', 'day'),
        urlOf('variacion-componentes-anual', '2022-12-01', '2022-12-31'),
        urlOf('variacion-componentes-anual', '2023-12-01', '2023-12-31'),
        urlOf('variacion-componentes-anual', '2024-12-01', '2024-12-31'),
        urlOf('variacion-componentes-anual', '2025-12-01', '2025-12-31'),
        urlOf('variacion-componentes-anual', '2026-10-01', '2026-11-30'),
        urlOf('variacion-componentes-movil', '2026-10-01', '2026-11-30'),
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
      ['checks it through day 10', '2026-12-10', '2026-10-01', '2026-12-10', 1],
      ['takes it as published from day 11', '2026-12-11', '2026-10-01', '2026-12-11', 0],
      ['does not check it if it is not in the period', '2026-12-02', '2026-09-01', '2026-10-31', 0],
    ])(
      'when a month has just finished, %s',
      async (_case, today, start, end, checksOfTheLastDay) => {
        setSystemTime(new Date(`${today}T12:00:00+01:00`));

        const requestedUrls = respondWith({
          'variacion-componentes': { '2026-10-01T00:00': month },
          'variacion-componentes-movil': { '2026-10-01T00:00': last12Months },
        });

        await getDemandChange({ region: 'spain', period: { start, end }, granularity: 'month' });

        expect(requestedUrls.filter((url) => url.includes('/evolucion?'))).toHaveLength(
          checksOfTheLastDay,
        );
      },
    );

    test('checks the last day in the same region', async () => {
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
        `${urlOf('evolucion', '2026-11-30', '2026-11-30', 'day')}&geo_trunc=electric_system&geo_limit=baleares&geo_ids=8743`,
      );
    });
  });

  test('takes a month without one of its causes as not published', async () => {
    respondWith({
      'variacion-componentes': {
        '2026-10-01T00:00': { '1729': -1.371, '1730': -0.307, '1731': 2.772, '1': 1.094 },
        '2026-11-01T00:00': { '1729': 0.265, '1730': -1.274, '1': -0.835 },
      },
      'variacion-componentes-movil': {
        '2026-10-01T00:00': { '1735': 0.1, '1736': 1.2, '1737': 2.1, '1': 3.4 },
      },
    });

    const { last12Months, points, missing } = await getDemandChange({
      region: 'spain',
      period: { start: '2026-10-01', end: '2026-11-30' },
      granularity: 'month',
    });

    expect(points).toMatchObject([{ change: 1.094 }]);
    expect(last12Months).toMatchObject({
      period: { start: '2025-11-01', end: '2026-10-31' },
      change: 3.4,
    });
    expect(missing).toEqual([{ start: '2026-11-01', end: '2026-11-30' }]);
  });

  test.each([
    ['January is in progress', '2027-01-20'],
    ['January has just finished and its last day is not published', '2027-02-02'],
  ])('gives the year before whole, and the current one as missing, when %s', async (_case, end) => {
    setSystemTime(new Date(`${end}T12:00:00+01:00`));
    respondWith({
      'variacion-componentes-anual': {
        '2026-11-01T00:00': { '1732': 0.002, '1733': 0.931, '1734': 1.833, '1': 2.766 },
        '2026-12-01T00:00': { '1732': 0.1, '1733': 0.8, '1734': 1.7, '1': 2.6 },
        '2027-01-01T00:00': { '1732': 1, '1733': 2, '1734': 3, '1': 6 },
      },
      'variacion-componentes-movil': {
        '2026-11-01T00:00': { '1735': 0.077, '1736': 0.967, '1737': 1.936, '1': 2.98 },
        '2026-12-01T00:00': { '1735': 0.1, '1736': 0.8, '1737': 1.7, '1': 2.6 },
        '2027-01-01T00:00': { '1735': 1, '1736': 2, '1737': 3, '1': 6 },
      },
    });

    const answer = await getDemandChange({
      region: 'spain',
      period: { start: '2026-01-01', end },
      granularity: 'year',
    });

    const figures = {
      change: 2.6,
      components: { calendar: 0.1, temperature: 0.8, underlying: 1.7 },
      provisional: true as const,
    };

    expect(answer).toMatchObject({
      last12Months: { period: { start: '2026-01-01', end: '2026-12-31' }, ...figures },
      missing: [{ start: '2027-01-01', end }],
    });
    expect(answer.points).toEqual([{ time: '2026-01-01T00:00:00+01:00', ...figures }]);
  });

  test('does not answer with the year before when January is not published', async () => {
    setSystemTime(new Date('2027-02-02T12:00:00+01:00'));
    respondWith({
      'variacion-componentes-anual': {
        '2026-12-01T00:00': { '1732': 0.1, '1733': 0.8, '1734': 1.7, '1': 2.6 },
        '2027-01-01T00:00': { '1732': 1, '1733': 2, '1734': 3, '1': 6 },
      },
      'variacion-componentes-movil': {
        '2026-12-01T00:00': { '1735': 0.1, '1736': 0.8, '1737': 1.7, '1': 2.6 },
        '2027-01-01T00:00': { '1735': 1, '1736': 2, '1737': 3, '1': 6 },
      },
    });

    const answer = getDemandChange({
      region: 'spain',
      period: { start: '2027-01-01', end: '2027-02-02' },
      granularity: 'year',
    });

    await expect(answer).rejects.toThrow(
      'The last month available is 2026-12, and the next one, 2027-01',
    );
  });

  test.each([
    ['2026-12-12', true],
    ['2026-12-13', undefined],
  ] as const)('on %s, tells whether October can still be revised', async (today, provisional) => {
    setSystemTime(new Date(`${today}T12:00:00+01:00`));
    respondWith({
      'variacion-componentes': {
        '2026-09-01T00:00': { '1729': 0.194, '1730': 3.711, '1731': 2.268, '1': 6.173 },
        '2026-10-01T00:00': { '1729': -1.371, '1730': -0.307, '1731': 2.772, '1': 1.094 },
      },
      'variacion-componentes-movil': {
        '2026-10-01T00:00': { '1735': 0.1, '1736': 1.2, '1737': 2.1, '1': 3.4 },
      },
    });

    const { last12Months, points } = await getDemandChange({
      region: 'spain',
      period: { start: '2026-09-01', end: '2026-10-31' },
      granularity: 'month',
    });

    expect(points.map((point) => point.provisional)).toEqual([undefined, provisional]);
    expect(last12Months.provisional).toBe(provisional);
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

    const lastDayPublished = {
      evolucion: { '2026-11-30T00:00:00.000+01:00': { '10297': 702_113.5 } },
    };

    beforeEach(() => {
      setSystemTime(new Date('2026-12-02T12:00:00+01:00'));
    });

    test('leaves out the month just finished until its last day is published, by month', async () => {
      respondWith(widgets);

      const { last12Months, points, missing } = await getDemandChange({
        region: 'spain',
        period: { start: '2026-10-01', end: '2026-12-02' },
        granularity: 'month',
      });

      expect(points).toMatchObject([{ time: '2026-10-01T00:00:00+02:00', change: 1.094 }]);
      expect(last12Months).toMatchObject({
        period: { start: '2025-11-01', end: '2026-10-31' },
        change: 3.4,
      });
      expect(missing).toEqual([{ start: '2026-11-01', end: '2026-12-02' }]);
    });

    test('ends the year a month earlier until the last day is published, by year', async () => {
      respondWith(widgets);

      const { last12Months, points, missing } = await getDemandChange({
        region: 'spain',
        period: { start: '2026-01-01', end: '2026-12-02' },
        granularity: 'year',
      });

      expect(points).toMatchObject([
        {
          time: '2026-01-01T00:00:00+01:00',
          change: 3.124,
          partial: true,
          lastDay: '2026-10-31',
        },
      ]);
      expect(last12Months).toMatchObject({
        period: { start: '2025-11-01', end: '2026-10-31' },
        change: 3.4,
      });
      expect(missing).toEqual([{ start: '2026-11-01', end: '2026-12-02' }]);
    });

    test('gives the month just finished once its last day is published, by month', async () => {
      respondWith({ ...widgets, ...lastDayPublished });

      const { last12Months, points, missing } = await getDemandChange({
        region: 'spain',
        period: { start: '2026-10-01', end: '2026-12-02' },
        granularity: 'month',
      });

      expect(points).toMatchObject([
        { time: '2026-10-01T00:00:00+02:00', change: 1.094 },
        { time: '2026-11-01T00:00:00+01:00', change: -0.835 },
      ]);
      expect(last12Months.period.end).toBe('2026-11-30');
      expect(missing).toEqual([{ start: '2026-12-01', end: '2026-12-02' }]);
    });

    test('takes the year up to the month just finished once its last day is published', async () => {
      respondWith({ ...widgets, ...lastDayPublished });

      const { last12Months, points, missing } = await getDemandChange({
        region: 'spain',
        period: { start: '2026-01-01', end: '2026-12-02' },
        granularity: 'year',
      });

      expect(points).toMatchObject([{ change: 2.766, partial: true, lastDay: '2026-11-30' }]);
      expect(last12Months).toMatchObject({ change: 2.98 });
      expect(missing).toEqual([{ start: '2026-12-01', end: '2026-12-02' }]);
    });
  });
});
