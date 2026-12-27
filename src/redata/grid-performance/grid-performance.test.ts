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

import { getGridPerformance } from '../index.ts';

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

const urlsOfFigures = (firstDay: string, lastDay: string, granularity: string) =>
  [
    'energia-no-suministrada-ens',
    'indice-indisponibilidad',
    'numero-cortes',
    'tiempo-interrupcion-medio-tim',
  ].map((widget) => urlOf(widget, firstDay, lastDay, granularity));

const outagesByMonth = {
  '1614': { '2026-10-01T00:00:00.000+02:00': 4, '2026-11-01T00:00:00.000+01:00': 3 },
};

const outagesByYear = {
  '1614': {
    '2022-01-01T00:00:00.000+01:00': 38,
    '2023-01-01T00:00:00.000+01:00': 21,
    '2025-01-01T00:00:00.000+01:00': 12,
    '2026-01-01T00:00:00.000+01:00': 29,
  },
};

describe('getGridPerformance', () => {
  beforeEach(() => {
    setSystemTime(new Date('2026-12-27T12:00:00+01:00'));
  });

  afterEach(() => {
    mock.restore();
    setSystemTime();
  });

  test.each([
    ['mainland', 'geo_limit=peninsular&geo_ids=8741'],
    ['canary_islands', 'geo_limit=canarias&geo_ids=8742'],
    ['balearic_islands', 'geo_limit=baleares&geo_ids=8743'],
  ] as const)('takes each code of %s to its figure', async (region, scope) => {
    const november = '2026-11-01T00:00:00.000+01:00';
    const year = '2026-01-01T00:00:00.000+01:00';

    const requestedUrls = respondWith({
      'numero-cortes by month': { '1614': { [november]: 1 } },
      'energia-no-suministrada-ens by month': { '1613': { [november]: 2 } },
      'tiempo-interrupcion-medio-tim by month': { '1615': { [november]: 3 } },
      'indice-indisponibilidad by month': {
        '1617': { [november]: 4 },
        '1618': { [november]: 5 },
        '1619': { [november]: 6 },
        '1620': { [november]: 7 },
        '1621': { [november]: 8 },
        '1622': { [november]: 9 },
        '1623': { [november]: 31 },
      },
      'numero-cortes by year': { '1614': { [year]: 10 } },
      'energia-no-suministrada-ens by year': { '1613': { [year]: 20 } },
      'tiempo-interrupcion-medio-tim by year': { '1616': { '2026-01-01T00:00': 30 } },
      'indice-indisponibilidad by year': {
        '1624': { [year]: 0.4 },
        '1625': { [year]: 0.5 },
        '1626': { [year]: 0.6 },
        '1627': { [year]: 0.7 },
        '1628': { [year]: 0.8 },
        '1629': { [year]: 0.9 },
        '1630': { [year]: 3.1 },
      },
    });

    const byMonth = await getGridPerformance({
      region,
      period: { start: '2026-11-01', end: '2026-11-30' },
      granularity: 'month',
    });
    const byYear = await getGridPerformance({
      region,
      period: { start: '2026-01-01', end: '2026-12-31' },
      granularity: 'year',
    });

    expect(byMonth.points).toEqual([
      {
        time: '2026-11-01T00:00:00+01:00',
        outages: 1,
        energyNotSupplied: 2,
        averageInterruptionTime: 3,
        unavailability: {
          total: 31,
          causes: {
            preventive_maintenance: 4,
            other_scheduled_work: 5,
            corrective_maintenance: 6,
            unforeseen_circumstances: 7,
            unclassified: 9,
          },
          causesOutsideTotal: { force_majeure_or_third_parties: 8 },
        },
      },
    ]);
    expect(byYear.points).toEqual([
      {
        time: '2026-01-01T00:00:00+01:00',
        outages: 10,
        energyNotSupplied: 20,
        averageInterruptionTime: 30,
        unavailability: {
          total: 3.1,
          causes: {
            preventive_maintenance: 0.4,
            other_scheduled_work: 0.5,
            corrective_maintenance: 0.6,
            unforeseen_circumstances: 0.7,
            unclassified: 0.9,
          },
          causesOutsideTotal: { force_majeure_or_third_parties: 0.8 },
        },
        partial: true,
      },
    ]);
    expect(requestedUrls).toHaveLength(9);
    expect(
      requestedUrls.every((url) => url.endsWith(`&geo_trunc=electric_system&${scope}`)),
    ).toBeTrue();
  });

  test('leaves out the figures that REData does not give, and passes on its zeros', async () => {
    const october = '2026-10-01T00:00:00.000+02:00';
    const november = '2026-11-01T00:00:00.000+01:00';

    respondWith({
      'numero-cortes by month': { '1614': { [october]: 0 } },
      'indice-indisponibilidad by month': {
        '1760': { [november]: 0.9 },
        '1762': { [november]: 0 },
        '1764': { [october]: 0.5 },
      },
    });

    const { total, points } = await getGridPerformance({
      region: 'spain',
      period: { start: '2026-10-01', end: '2026-11-30' },
      granularity: 'month',
    });

    expect(points).toEqual([
      {
        time: '2026-10-01T00:00:00+02:00',
        outages: 0,
        unavailability: {
          causes: {},
          causesOutsideTotal: { force_majeure_or_third_parties: 0.5 },
        },
      },
      {
        time: '2026-11-01T00:00:00+01:00',
        unavailability: {
          causes: { preventive_maintenance: 0.9, corrective_maintenance: 0 },
          causesOutsideTotal: {},
        },
      },
    ]);
    expect(total).toEqual({ outages: 0, partial: true });
  });

  test('gives a whole period with nothing missing and a total that is not partial', async () => {
    respondWith({
      'numero-cortes by month': outagesByMonth,
      'energia-no-suministrada-ens by month': {
        '1613': {
          '2026-10-01T00:00:00.000+02:00': 0.1,
          '2026-11-01T00:00:00.000+01:00': 0.2,
        },
      },
    });

    const { total, missing } = await getGridPerformance({
      region: 'spain',
      period: { start: '2026-10-01', end: '2026-11-30' },
      granularity: 'month',
    });

    expect(total).toEqual({ outages: 7, energyNotSupplied: 0.3 });
    expect(missing).toEqual([]);
  });

  describe('in early January, with November as the last published month', () => {
    beforeEach(() => {
      setSystemTime(new Date('2027-01-05T12:00:00+01:00'));
      respondWith({
        'numero-cortes by year': outagesByYear,
        'numero-cortes by month': outagesByMonth,
      });
    });

    test('marks the finished year as partial, with December in missing', async () => {
      const { points, missing } = await getGridPerformance({
        region: 'spain',
        period: { start: '2025-01-01', end: '2026-12-31' },
        granularity: 'year',
      });

      expect(points).toEqual([
        { time: '2025-01-01T00:00:00+01:00', outages: 12 },
        { time: '2026-01-01T00:00:00+01:00', outages: 29, partial: true },
      ]);
      expect(missing).toEqual([{ start: '2026-12-01', end: '2026-12-31' }]);
    });

    test('joins December with the days of the year that has just started', async () => {
      const { missing } = await getGridPerformance({
        region: 'spain',
        period: { start: '2026-01-01', end: '2027-01-05' },
        granularity: 'year',
      });

      expect(missing).toEqual([{ start: '2026-12-01', end: '2027-01-05' }]);
    });
  });

  test('gives the finished year as whole once December is published', async () => {
    setSystemTime(new Date('2027-01-20T12:00:00+01:00'));
    respondWith({
      'numero-cortes by year': outagesByYear,
      'numero-cortes by month': { '1614': { '2026-12-01T00:00:00.000+01:00': 2 } },
    });

    const { points, missing } = await getGridPerformance({
      region: 'spain',
      period: { start: '2026-01-01', end: '2026-12-31' },
      granularity: 'year',
    });

    expect(points).toEqual([{ time: '2026-01-01T00:00:00+01:00', outages: 29 }]);
    expect(missing).toEqual([]);
  });

  test('has the whole of a year with no data in missing', async () => {
    respondWith({ 'numero-cortes by year': outagesByYear });

    const { missing } = await getGridPerformance({
      region: 'spain',
      period: { start: '2022-01-01', end: '2025-12-31' },
      granularity: 'year',
    });

    expect(missing).toEqual([{ start: '2024-01-01', end: '2024-12-31' }]);
  });

  describe('when it asks REData', () => {
    test.each([
      ['today', '2026-12-27'],
      ['in two years', '2028-12-31'],
    ])('asks for the current year whole when the period ends %s', async (_case, end) => {
      const requestedUrls = respondWith({ 'numero-cortes by year': outagesByYear });

      await getGridPerformance({
        region: 'spain',
        period: { start: '2025-01-01', end },
        granularity: 'year',
      });

      expect(requestedUrls.toSorted()).toEqual(
        [
          ...urlsOfFigures('2025-01-01', '2026-12-31', 'year'),
          urlOf('numero-cortes', '2025-01-01', '2026-11-30', 'month'),
        ].toSorted(),
      );
    });

    test('asks for whole months, and not for how far they are published', async () => {
      const requestedUrls = respondWith({ 'numero-cortes by month': outagesByMonth });

      await getGridPerformance({
        region: 'spain',
        period: { start: '2026-10-01', end: '2026-12-27' },
        granularity: 'month',
      });

      expect(requestedUrls.toSorted()).toEqual(urlsOfFigures('2026-10-01', '2026-12-31', 'month'));
    });

    test('sends everything before the first answer', async () => {
      const allSent = Promise.withResolvers<undefined>();

      respondWith(
        { 'numero-cortes by year': outagesByYear, 'numero-cortes by month': outagesByMonth },
        async (sent) => {
          if (sent === 5) {
            allSent.resolve(undefined);
          }

          await allSent.promise;
        },
      );

      const { points } = await getGridPerformance({
        region: 'spain',
        period: { start: '2022-01-01', end: '2026-12-31' },
        granularity: 'year',
      });

      expect(points).toHaveLength(4);
    });

    test('asks how far the months are published only once it knows that there is no data', async () => {
      const requestedUrls = respondWith({
        'numero-cortes by month': {
          '1614': { '2026-11-01T00:00:00.000+01:00': 3 },
        },
      });

      const answer = getGridPerformance({
        region: 'spain',
        period: { start: '2026-12-01', end: '2026-12-31' },
        granularity: 'month',
      });

      await expect(answer).rejects.toThrow('the last day with data is 2026-11-30');
      expect(requestedUrls.slice(0, 4).toSorted()).toEqual(
        urlsOfFigures('2026-12-01', '2026-12-31', 'month'),
      );
      expect(requestedUrls.slice(4)).toEqual([
        urlOf('numero-cortes', '2025-01-01', '2026-11-30', 'month'),
      ]);
    });

    test('does not ask for the figures of a period still to come', async () => {
      const requestedUrls = respondWith({ 'numero-cortes by month': outagesByMonth });

      const answer = getGridPerformance({
        region: 'spain',
        period: { start: '2027-01-01', end: '2027-12-31' },
        granularity: 'year',
      });

      await expect(answer).rejects.toThrow('the last day with data is 2026-11-30');
      expect(requestedUrls).toEqual([urlOf('numero-cortes', '2025-01-01', '2026-11-30', 'month')]);
    });

    test('does not ask how far an old period is published', async () => {
      const requestedUrls = respondWith({ 'numero-cortes by year': outagesByYear });

      const { points, missing } = await getGridPerformance({
        region: 'spain',
        period: { start: '2025-01-01', end: '2025-12-31' },
        granularity: 'year',
      });

      expect(requestedUrls.toSorted()).toEqual(urlsOfFigures('2025-01-01', '2025-12-31', 'year'));
      expect(points).toEqual([{ time: '2025-01-01T00:00:00+01:00', outages: 12 }]);
      expect(missing).toEqual([]);
    });
  });
});
