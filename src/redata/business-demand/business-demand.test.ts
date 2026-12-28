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

import { getBusinessDemand } from '../index.ts';

/**
 * Figures of a point, by the code of their indicator.
 */
type Figures = Readonly<Record<string, number>>;

/**
 * Figures of a widget, by the time of their point as REData gives it.
 */
type Series = Readonly<Record<string, Figures>>;

const bodyWith = (series: Series, start: string, end: string) => ({
  included: [...new Set(Object.values(series).flatMap((figures) => Object.keys(figures)))].map(
    (id) => ({
      id,
      attributes: {
        values: Object.entries(series).flatMap(([datetime, { [id]: value }]) =>
          value === undefined || datetime < start || datetime > end ? [] : [{ value, datetime }],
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
        const series = widgets[url.pathname.replace('/es/datos/demanda/', '')];

        requestedUrls.push(decodeURIComponent(url.href));

        await beforeAnswer(requestedUrls.length);

        return series
          ? Response.json(
              bodyWith(
                series,
                url.searchParams.get('start_date') ?? '',
                url.searchParams.get('end_date') ?? '',
              ),
            )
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

const urlsOf = (ending: '' | '-anual' | '-movil', firstDay: string, lastDay: string) =>
  ['ire-general', 'ire-industria', 'ire-otras', 'ire-servicios'].map(
    (widget) =>
      `https://apidatos.ree.es/es/datos/demanda/${widget}${ending}?start_date=${firstDay}T00:00&end_date=${lastDay}T23:59&time_trunc=month`,
  );

const figures = { '1597': 95, '1597-lpd': 4, '1600': 94, '1600-lpd': 3 };

const industry = { index: 95, change: 4, underlying: { index: 94, change: 3 } };

describe('getBusinessDemand', () => {
  beforeEach(() => {
    setSystemTime(new Date('2026-12-28T12:00:00+01:00'));
  });

  afterEach(() => {
    mock.restore();
    setSystemTime();
  });

  describe('when it asks REData', () => {
    test('asks for the exact months of a period that starts in summer, and for its last 12 months from 1 January', async () => {
      const requestedUrls = respondWith({
        'ire-industria': { '2026-05-01T00:00:00.000+02:00': figures },
        'ire-industria-movil': { '2026-05-01T00:00:00.000+02:00': figures },
      });

      await getBusinessDemand({
        period: { start: '2024-06-01', end: '2026-05-31' },
        granularity: 'month',
      });

      expect(requestedUrls.toSorted()).toEqual(
        [
          ...urlsOf('', '2024-06-01', '2026-05-31'),
          ...urlsOf('-movil', '2025-01-01', '2026-05-31'),
        ].toSorted(),
      );
    });

    test('asks for five years in ranges of 24 months at most, each from 1 January', async () => {
      const requestedUrls = respondWith({
        'ire-industria-anual': {
          '2022-12-01T00:00:00.000+01:00': figures,
          '2023-12-01T00:00:00.000+01:00': figures,
          '2024-12-01T00:00:00.000+01:00': figures,
          '2025-12-01T00:00:00.000+01:00': figures,
          '2026-11-01T00:00:00.000+01:00': figures,
        },
        'ire-industria-movil': { '2026-11-01T00:00:00.000+01:00': figures },
      });

      const { points } = await getBusinessDemand({
        period: { start: '2022-01-01', end: '2026-12-31' },
        granularity: 'year',
      });

      expect(requestedUrls.toSorted()).toEqual(
        [
          ...urlsOf('-anual', '2022-01-01', '2023-12-31'),
          ...urlsOf('-anual', '2024-01-01', '2025-12-31'),
          ...urlsOf('-anual', '2026-01-01', '2026-12-31'),
          ...urlsOf('-movil', '2025-01-01', '2026-12-31'),
        ].toSorted(),
      );
      expect(points).toMatchObject([
        { time: '2022-01-01T00:00:00+01:00', industry },
        { time: '2023-01-01T00:00:00+01:00', industry },
        { time: '2024-01-01T00:00:00+01:00', industry },
        { time: '2025-01-01T00:00:00+01:00', industry },
        { time: '2026-01-01T00:00:00+01:00', industry },
      ]);
    });

    test('asks for the last 12 months since January 2012, when they start', async () => {
      const requestedUrls = respondWith({
        'ire-industria': { '2012-02-01T00:00:00.000+01:00': figures },
        'ire-industria-movil': { '2012-02-01T00:00:00.000+01:00': figures },
      });

      const { last12Months } = await getBusinessDemand({
        period: { start: '2012-02-01', end: '2012-02-29' },
        granularity: 'month',
      });

      expect(requestedUrls.toSorted()).toEqual(
        [
          ...urlsOf('', '2012-02-01', '2012-02-29'),
          ...urlsOf('-movil', '2012-01-01', '2012-02-29'),
        ].toSorted(),
      );
      expect(last12Months).toMatchObject({ period: { start: '2011-03-01', end: '2012-02-29' } });
    });

    test('does not ask for the last 12 months of a period that ends before 2012', async () => {
      const requestedUrls = respondWith({
        'ire-industria': { '2011-01-01T00:00:00.000+01:00': figures },
      });

      const { last12Months, points, missing } = await getBusinessDemand({
        period: { start: '2011-01-01', end: '2011-12-31' },
        granularity: 'month',
      });

      expect(requestedUrls.toSorted()).toEqual(urlsOf('', '2011-01-01', '2011-12-31'));
      expect(last12Months).toBeUndefined();
      expect(points).toMatchObject([{ time: '2011-01-01T00:00:00+01:00', industry }]);
      expect(missing).toEqual([{ start: '2011-02-01', end: '2011-12-31' }]);
    });

    test('asks only for how far the data is published when the period is still to come', async () => {
      const requestedUrls = respondWith({
        'ire-industria-movil': { '2026-11-01T00:00:00.000+01:00': figures },
      });

      const answer = getBusinessDemand({
        period: { start: '2028-01-01', end: '2028-12-31' },
        granularity: 'year',
      });

      await expect(answer).rejects.toThrow('the last day with data is 2026-11-30');
      expect(requestedUrls.toSorted()).toEqual(urlsOf('-movil', '2025-01-01', '2026-12-31'));
    });

    test('sends everything before the first answer', async () => {
      const allSent = Promise.withResolvers<undefined>();

      const requestedUrls = respondWith(
        {
          'ire-industria-anual': { '2026-11-01T00:00:00.000+01:00': figures },
          'ire-industria-movil': { '2026-11-01T00:00:00.000+01:00': figures },
        },
        async (sent) => {
          if (sent === 12) {
            allSent.resolve(undefined);
          }

          await allSent.promise;
        },
      );

      await getBusinessDemand({
        period: { start: '2023-01-01', end: '2026-12-28' },
        granularity: 'year',
      });

      expect(requestedUrls).toHaveLength(12);
    });
  });

  test('gives the last 12 months of an old period up to its end', async () => {
    respondWith({
      'ire-industria': { '2025-06-01T00:00:00.000+02:00': figures },
      'ire-industria-movil': {
        '2025-05-01T00:00:00.000+02:00': { '1597': 1 },
        '2025-06-01T00:00:00.000+02:00': figures,
        '2025-07-01T00:00:00.000+02:00': { '1597': 2 },
      },
    });

    const { last12Months } = await getBusinessDemand({
      period: { start: '2025-06-01', end: '2025-06-30' },
      granularity: 'month',
    });

    expect(last12Months).toMatchObject({
      period: { start: '2024-07-01', end: '2025-06-30' },
      industry,
    });
  });

  test('does not say that an old period with no data is still to be published', async () => {
    respondWith({
      'ire-industria-movil': { '2015-02-01T00:00:00.000+01:00': figures },
    });

    const answer = getBusinessDemand({
      period: { start: '2015-03-01', end: '2015-03-31' },
      granularity: 'month',
    });

    await expect(answer).rejects.toThrow(
      'There is no data on the electricity demand of businesses from 2015-03-01 to 2015-03-31. Use other dates.',
    );
  });

  test('leaves out the figures that REData does not publish', async () => {
    respondWith({
      'ire-industria': {
        '2026-10-01T00:00:00.000+02:00': { '1597': 95, '1597-lpd': 4 },
        '2026-11-01T00:00:00.000+01:00': { '1597': 96, '1600': 94 },
      },
      'ire-servicios': { '2026-11-01T00:00:00.000+01:00': { '1601-lpd': 3 } },
      'ire-industria-movil': { '2026-10-01T00:00:00.000+02:00': figures },
    });

    const { last12Months, points, missing } = await getBusinessDemand({
      period: { start: '2026-09-01', end: '2026-11-30' },
      granularity: 'month',
    });

    const nothing = { underlying: {} };

    expect(points).toEqual([
      {
        time: '2026-10-01T00:00:00+02:00',
        all: nothing,
        industry: { index: 95, change: 4, underlying: {} },
        services: nothing,
        other: nothing,
      },
      {
        time: '2026-11-01T00:00:00+01:00',
        all: nothing,
        industry: { index: 96, underlying: { index: 94 } },
        services: { underlying: { change: 3 } },
        other: nothing,
      },
    ]);
    expect(last12Months).toEqual({
      period: { start: '2025-11-01', end: '2026-10-31' },
      all: nothing,
      industry,
      services: nothing,
      other: nothing,
    });
    expect(missing).toEqual([{ start: '2026-09-01', end: '2026-09-30' }]);
  });

  describe('in January, with December published and no month of the year in progress', () => {
    beforeEach(() => {
      const series = {
        '2026-11-01T00:00:00.000+01:00': { '1597': 1 },
        '2026-12-01T00:00:00.000+01:00': figures,
      };

      setSystemTime(new Date('2027-01-25T12:00:00+01:00'));
      respondWith({ 'ire-industria-anual': series, 'ire-industria-movil': series });
    });

    test('gives the year before whole, and the one in progress as missing', async () => {
      const { last12Months, points, missing } = await getBusinessDemand({
        period: { start: '2026-01-01', end: '2027-01-25' },
        granularity: 'year',
      });

      const nothing = { underlying: {} };
      const sectors = { all: nothing, industry, services: nothing, other: nothing };

      expect(points).toEqual([{ time: '2026-01-01T00:00:00+01:00', ...sectors }]);
      expect(last12Months).toEqual({
        period: { start: '2026-01-01', end: '2026-12-31' },
        ...sectors,
      });
      expect(missing).toEqual([{ start: '2027-01-01', end: '2027-01-25' }]);
    });

    test('says that the year in progress alone has no data yet', async () => {
      const answer = getBusinessDemand({
        period: { start: '2027-01-01', end: '2027-12-31' },
        granularity: 'year',
      });

      await expect(answer).rejects.toThrow(
        'There is no data on the electricity demand of businesses from 2027-01-01 to 2027-12-31 yet. Each month is published around the 23rd of the next one, and the last day with data is 2026-12-31. Use an earlier period, such as 2026-01-01 to 2026-12-31.',
      );
    });
  });
});
