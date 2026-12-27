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

import { getGridSize } from '../index.ts';

/**
 * Figures of a widget by the code of their indicator, and by the time of their point as REData gives
 * it.
 */
type Series = Readonly<Record<string, Readonly<Record<string, number>>>>;

const groupedWidget = 'numero-cortes';

const bodyWith = (widget: string, series: Series) => {
  const indicators = Object.entries(series).map(([id, values]) => ({
    id,
    attributes: {
      values: Object.entries(values).map(([datetime, value]) => ({ value, datetime })),
    },
  }));

  return {
    included:
      widget === groupedWidget ? [{ id: '1614', attributes: { content: indicators } }] : indicators,
  };
};

const takeRange = (series: Series, start: string, end: string): Series =>
  Object.fromEntries(
    Object.entries(series)
      .map(
        ([id, values]) =>
          [
            id,
            Object.fromEntries(
              Object.entries(values).filter(([datetime]) => datetime >= start && datetime <= end),
            ),
          ] as const,
      )
      .filter(([, values]) => Object.keys(values).length > 0),
  );

const respondWith = (
  widgets: Readonly<Record<string, Series>>,
  beforeAnswer: (sent: number) => Promise<void> = async () => {},
) => {
  const requestedUrls: string[] = [];

  spyOn(globalThis, 'fetch').mockImplementation(
    Object.assign(
      async (input: string | URL | Request) => {
        const url = new URL(input instanceof Request ? input.url : input);
        const widget = url.pathname.replace('/es/datos/transporte/', '');

        requestedUrls.push(decodeURIComponent(url.href));

        await beforeAnswer(requestedUrls.length);

        const found = takeRange(
          widgets[`${widget} by ${url.searchParams.get('time_trunc')}`] ?? {},
          url.searchParams.get('start_date') ?? '',
          url.searchParams.get('end_date') ?? '',
        );

        return Object.keys(found).length > 0
          ? Response.json(bodyWith(widget, found))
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

const urlOf = (widget: string, firstDay: string, lastDay: string, granularity: string) =>
  `https://apidatos.ree.es/es/datos/transporte/${widget}?start_date=${firstDay}T00:00&end_date=${lastDay}T23:59&time_trunc=${granularity}`;

const publishedUntilNovember = { '1614': { '2026-11-01T00:00:00.000+01:00': 3 } };

const lengthOfEveryYear = (from: number, to: number, length: number) =>
  Object.fromEntries(
    Array.from({ length: to - from + 1 }, (_, index) => [`${from + index}-01-01T00:00`, length]),
  );

const everyYear = {
  '1610': lengthOfEveryYear(2005, 2026, 100),
  '1611': lengthOfEveryYear(2005, 2026, 20),
  '1612': lengthOfEveryYear(2005, 2026, 3),
};

describe('getGridSize', () => {
  beforeEach(() => {
    setSystemTime(new Date('2026-12-27T12:00:00+01:00'));
  });

  afterEach(() => {
    mock.restore();
    setSystemTime();
  });

  describe('when it asks REData', () => {
    test('asks for five years at a time, up to the current one, all before the first answer', async () => {
      const allSent = Promise.withResolvers<undefined>();

      const requestedUrls = respondWith(
        {
          'kilometros-lineas by year': everyYear,
          'numero-cortes by month': publishedUntilNovember,
        },
        async (sent) => {
          if (sent === 6) {
            allSent.resolve(undefined);
          }

          await allSent.promise;
        },
      );

      const { points, missing } = await getGridSize({
        region: 'spain',
        period: { start: '2005-01-01', end: '2032-12-31' },
      });

      expect(requestedUrls.toSorted()).toEqual([
        urlOf('kilometros-lineas', '2005-01-01', '2009-12-31', 'year'),
        urlOf('kilometros-lineas', '2010-01-01', '2014-12-31', 'year'),
        urlOf('kilometros-lineas', '2015-01-01', '2019-12-31', 'year'),
        urlOf('kilometros-lineas', '2020-01-01', '2024-12-31', 'year'),
        urlOf('kilometros-lineas', '2025-01-01', '2026-12-31', 'year'),
        urlOf('numero-cortes', '2025-01-01', '2026-11-30', 'month'),
      ]);
      expect(points.map(({ time }) => time.slice(0, 4))).toEqual(
        Array.from({ length: 22 }, (_, index) => `${2005 + index}`),
      );
      expect(points.every(({ length }) => length === 123)).toBeTrue();
      expect(missing).toEqual([{ start: '2027-01-01', end: '2032-12-31' }]);
    });

    test('asks for the current year whole when the period ends today', async () => {
      const requestedUrls = respondWith({
        'kilometros-lineas by year': everyYear,
        'numero-cortes by month': publishedUntilNovember,
      });

      const { missing } = await getGridSize({
        region: 'spain',
        period: { start: '2026-01-01', end: '2026-12-27' },
      });

      expect(requestedUrls).toContain(
        urlOf('kilometros-lineas', '2026-01-01', '2026-12-31', 'year'),
      );
      expect(missing).toEqual([]);
    });

    test('does not ask how far an old period is published', async () => {
      const requestedUrls = respondWith({ 'kilometros-lineas by year': everyYear });

      const { points } = await getGridSize({
        region: 'spain',
        period: { start: '2021-01-01', end: '2025-12-31' },
      });

      expect(requestedUrls).toEqual([
        urlOf('kilometros-lineas', '2021-01-01', '2025-12-31', 'year'),
      ]);
      expect(points.some(({ partial }) => partial)).toBeFalse();
    });

    test('does not ask for the lengths of a period still to come', async () => {
      const requestedUrls = respondWith({ 'numero-cortes by month': publishedUntilNovember });

      const answer = getGridSize({
        region: 'spain',
        period: { start: '2027-01-01', end: '2027-12-31' },
      });

      await expect(answer).rejects.toThrow('the last day with data is 2026-11-30');
      expect(requestedUrls).toEqual([urlOf('numero-cortes', '2025-01-01', '2026-11-30', 'month')]);
    });
  });

  test.each([
    ['mainland', 'geo_limit=peninsular&geo_ids=8741'],
    ['canary_islands', 'geo_limit=canarias&geo_ids=8742'],
    ['balearic_islands', 'geo_limit=baleares&geo_ids=8743'],
  ] as const)('asks for everything about %s', async (region, scope) => {
    const requestedUrls = respondWith({
      'kilometros-lineas by year': everyYear,
      'numero-cortes by month': publishedUntilNovember,
    });

    await getGridSize({ region, period: { start: '2026-01-01', end: '2026-12-31' } });

    expect(requestedUrls).toHaveLength(2);
    expect(
      requestedUrls.every((url) => url.endsWith(`&geo_trunc=electric_system&${scope}`)),
    ).toBeTrue();
  });

  test('passes on the zeros that REData publishes', async () => {
    respondWith({
      'kilometros-lineas by year': {
        '1610': { '2024-01-01T00:00': 0, '2025-01-01T00:00': 0 },
        '1611': { '2024-01-01T00:00': 291.907, '2025-01-01T00:00': 293.752 },
        '1612': { '2024-01-01T00:00': 1458.929, '2025-01-01T00:00': 1583.871 },
      },
    });

    const { growth, points } = await getGridSize({
      region: 'canary_islands',
      period: { start: '2024-01-01', end: '2025-12-31' },
    });

    expect(points).toMatchObject([
      { length: 1750.836, voltages: { '400_kv': 0 } },
      { length: 1877.623, voltages: { '400_kv': 0 } },
    ]);
    expect(growth).toEqual({
      length: 126.787,
      percentage: 7.2,
      voltages: { '400_kv': 0, '220_kv': 1.845, up_to_132_kv: 124.942 },
    });
  });

  test('leaves out the figures that a voltage without data does not let it calculate', async () => {
    respondWith({
      'kilometros-lineas by year': {
        '1610': { '2024-01-01T00:00': 100 },
        '1611': { '2024-01-01T00:00': 20, '2025-01-01T00:00': 18 },
        '1612': { '2024-01-01T00:00': 3, '2025-01-01T00:00': 4 },
      },
    });

    const { growth, points } = await getGridSize({
      region: 'spain',
      period: { start: '2024-01-01', end: '2025-12-31' },
    });

    expect(points).toEqual([
      {
        time: '2024-01-01T00:00:00+01:00',
        length: 123,
        voltages: { '400_kv': 100, '220_kv': 20, up_to_132_kv: 3 },
      },
      {
        time: '2025-01-01T00:00:00+01:00',
        voltages: { '220_kv': 18, up_to_132_kv: 4 },
      },
    ]);
    expect(growth).toEqual({ voltages: { '220_kv': -2, up_to_132_kv: 1 } });
  });

  test('compares the first and the last year with data', async () => {
    respondWith({
      'kilometros-lineas by year': {
        '1610': { '2022-01-01T00:00': 100, '2024-01-01T00:00': 150 },
        '1611': { '2022-01-01T00:00': 50, '2024-01-01T00:00': 60 },
        '1612': { '2022-01-01T00:00': 50, '2024-01-01T00:00': 40 },
      },
    });

    const { growth, missing } = await getGridSize({
      region: 'spain',
      period: { start: '2021-01-01', end: '2025-12-31' },
    });

    expect(growth).toEqual({
      length: 50,
      percentage: 25,
      voltages: { '400_kv': 50, '220_kv': 10, up_to_132_kv: -10 },
    });
    expect(missing).toEqual([
      { start: '2021-01-01', end: '2021-12-31' },
      { start: '2023-01-01', end: '2023-12-31' },
      { start: '2025-01-01', end: '2025-12-31' },
    ]);
  });

  test('gives no growth for a single year', async () => {
    respondWith({ 'kilometros-lineas by year': everyYear });

    const { growth, points } = await getGridSize({
      region: 'spain',
      period: { start: '2025-01-01', end: '2025-12-31' },
    });

    expect(points).toHaveLength(1);
    expect(growth).toBeUndefined();
  });

  test('marks the finished year as partial in January until December is published', async () => {
    setSystemTime(new Date('2027-01-05T12:00:00+01:00'));
    respondWith({
      'kilometros-lineas by year': everyYear,
      'numero-cortes by month': publishedUntilNovember,
    });

    const { points, missing } = await getGridSize({
      region: 'spain',
      period: { start: '2025-01-01', end: '2027-01-05' },
    });

    expect(points.map(({ time, partial }) => [time, partial])).toEqual([
      ['2025-01-01T00:00:00+01:00', undefined],
      ['2026-01-01T00:00:00+01:00', true],
    ]);
    expect(missing).toEqual([{ start: '2027-01-01', end: '2027-01-05' }]);
  });
});
