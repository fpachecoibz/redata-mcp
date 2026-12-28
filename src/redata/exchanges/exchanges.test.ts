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

import { getExchanges } from '../index.ts';

const respondWith = (exports: number, imports: number, datetime: string, balanceId = 'Francia') =>
  spyOn(globalThis, 'fetch').mockImplementation(
    Object.assign(
      async () =>
        Response.json({
          included: [
            { id: '10310', attributes: { values: [{ value: exports, datetime }] } },
            { id: '10309', attributes: { values: [{ value: imports, datetime }] } },
            {
              id: balanceId,
              attributes: { values: [{ value: exports + imports, datetime }] },
            },
          ],
        }),
      { preconnect: () => {} },
    ),
  );

const bodyWith = (indicators: Readonly<Record<string, Readonly<Record<string, number>>>>) => ({
  included: Object.entries(indicators).map(([id, values]) => ({
    id,
    attributes: {
      values: Object.entries(values).map(([datetime, value]) => ({ value, datetime })),
    },
  })),
});

const respondWithBody = (body: unknown) =>
  spyOn(globalThis, 'fetch').mockImplementation(
    Object.assign(async () => Response.json(body), { preconnect: () => {} }),
  );

const requestsOf = (fetch: ReturnType<typeof respondWith>) =>
  fetch.mock.calls.map(([input]) => {
    const { origin, pathname, searchParams } = new URL(
      input instanceof Request ? input.url : input,
    );

    return { url: origin + pathname, parameters: Object.fromEntries(searchParams) };
  });

const base = 'https://apidatos.ree.es/es/datos/intercambios';

describe('getExchanges', () => {
  beforeEach(() => {
    setSystemTime(new Date('2026-12-24T12:00:00+01:00'));
  });

  afterEach(() => {
    mock.restore();
    setSystemTime();
  });

  test.each([
    ['france', 'francia-frontera', 'Francia'],
    ['portugal', 'portugal-frontera', 'Portugal'],
    ['morocco', 'marruecos-frontera', 'Marruecos'],
    ['andorra', 'andorra-frontera', 'Andorra'],
  ] as const)(
    'asks for the border of %s, without a region, and reads its balance',
    async (country, widget, balanceId) => {
      const fetch = respondWith(-5, 8, '2024-01-01T00:00:00.000+01:00', balanceId);

      const { points } = await getExchanges({
        country,
        period: { start: '2024-01-01', end: '2024-02-29' },
        granularity: 'month',
      });

      expect(requestsOf(fetch)).toEqual([
        {
          url: `${base}/${widget}`,
          parameters: {
            start_date: '2024-01-01T00:00',
            end_date: '2024-02-29T23:59',
            time_trunc: 'month',
          },
        },
      ]);
      expect(points).toMatchObject([{ netImports: 3 }]);
    },
  );

  test.each([
    ['france', 'francia-frontera-programado', '102', '98', 'Francia'],
    ['portugal', 'portugal-frontera-programado', '103', '99', 'Portugal'],
    ['morocco', 'marruecos-frontera-programado', '104', '100', 'Marruecos'],
  ] as const)(
    'asks for the scheduled exchanges with %s, and reads both directions and the balance',
    async (country, widget, exportId, importId, balanceId) => {
      const datetime = '2024-01-01T00:00:00.000+01:00';
      const fetch = respondWithBody(
        bodyWith({
          [exportId]: { [datetime]: -5 },
          [importId]: { [datetime]: 8 },
          [balanceId]: { [datetime]: 3 },
        }),
      );

      const { points } = await getExchanges({
        country,
        kind: 'scheduled',
        period: { start: '2024-01-01', end: '2024-12-31' },
        granularity: 'year',
      });

      expect(requestsOf(fetch)).toEqual([
        {
          url: `${base}/${widget}`,
          parameters: {
            start_date: '2024-01-01T00:00',
            end_date: '2024-12-31T23:59',
            time_trunc: 'year',
          },
        },
      ]);
      expect(points).toEqual([
        { time: '2024-01-01T00:00:00+01:00', imports: 8, exports: 5, netImports: 3 },
      ]);
    },
  );

  test('asks for the scheduled exchanges with andorra, which have no imports', async () => {
    const datetime = '2024-01-01T00:00:00.000+01:00';
    const fetch = respondWithBody(
      bodyWith({ '105': { [datetime]: -5 }, Andorra: { [datetime]: -5 } }),
    );

    const { points, missing } = await getExchanges({
      country: 'andorra',
      kind: 'scheduled',
      period: { start: '2024-01-01', end: '2024-12-31' },
      granularity: 'year',
    });

    expect(requestsOf(fetch).map(({ url }) => url)).toEqual([
      `${base}/andorra-frontera-programado`,
    ]);
    expect(points).toMatchObject([{ exports: 5, netImports: -5 }]);
    expect(missing).toEqual([
      {
        country: 'andorra',
        flow: 'imports',
        start: '2024-01-01',
        end: '2024-12-31',
        reason: 'no_data',
      },
    ]);
  });

  test('asks for the last ten days of the scheduled exchanges when the period has some', async () => {
    const fetch = respondWithBody(bodyWith({ '102': { '2026-12-14T00:00:00.000+01:00': -5 } }));

    await getExchanges({
      country: 'france',
      kind: 'scheduled',
      period: { start: '2026-12-14', end: '2026-12-14' },
      granularity: 'day',
    });

    expect(requestsOf(fetch)).toContainEqual({
      url: `${base}/todas-fronteras-programados`,
      parameters: {
        start_date: '2026-12-14T00:00',
        end_date: '2026-12-24T23:59',
        time_trunc: 'day',
      },
    });
  });

  test('does not ask for the last days of the scheduled exchanges when the period ended before', async () => {
    const fetch = respondWithBody(bodyWith({ '102': { '2026-12-13T00:00:00.000+01:00': -5 } }));

    await getExchanges({
      country: 'france',
      kind: 'scheduled',
      period: { start: '2026-12-13', end: '2026-12-13' },
      granularity: 'day',
    });

    expect(requestsOf(fetch).map(({ url }) => url)).toEqual([
      `${base}/francia-frontera-programado`,
    ]);
  });

  test.each([
    ['irun_errondenia', 'france', 'lineas-francia', '1550', '1529', 'Irún - Errondenia'],
    ['arkale_argia', 'france', 'lineas-francia', '1551', '1530', 'Arkale - Argia'],
    ['hernani_argia', 'france', 'lineas-francia', '1552', '1531', 'Hernani - Argia'],
    ['biescas_pragneres', 'france', 'lineas-francia', '1553', '1532', 'Biescas - Pragnéres'],
    ['benos_lac_d_oo', 'france', 'lineas-francia', '1554', '1533', "Benós - Lac D'Oo"],
    ['santa_llogaia_baixas', 'france', 'lineas-francia', '1555', '1534', 'Santa Llogaia - Baixas'],
    ['vic_baixas', 'france', 'lineas-francia', '1556', '1535', 'Vic-Baixas'],
    ['cartelle_lindoso', 'portugal', 'lineas-portugal', '1557', '1536', 'Cartelle - Lindoso'],
    ['conchas_lindoso', 'portugal', 'lineas-portugal', '1558', '1537', 'Conchas - Lindoso'],
    ['aldeadavila_lagoaca', 'portugal', 'lineas-portugal', '1559', '1538', 'Aldeadávila - Lagoaça'],
    [
      'aldeadavila_pocinho_1',
      'portugal',
      'lineas-portugal',
      '1560',
      '1539',
      'Aldeadávila - Pocinho1',
    ],
    [
      'aldeadavila_pocinho_2',
      'portugal',
      'lineas-portugal',
      '1561',
      '1540',
      'Aldeadávila - Pocinho2',
    ],
    ['saucelle_pocinho', 'portugal', 'lineas-portugal', '1562', '1541', 'Saucelle - Pocinho'],
    ['cedillo_falagueira', 'portugal', 'lineas-portugal', '1563', '1542', 'Cedillo - Falagueira'],
    ['badajoz_alcacovas', 'portugal', 'lineas-portugal', '1564', '1543', 'Badajoz - Alcáçovas'],
    ['brovales_alqueva', 'portugal', 'lineas-portugal', '1565', '1544', 'Brovales - Alqueva'],
    [
      'encinasola_barrancos',
      'portugal',
      'lineas-portugal',
      '1566',
      '1545',
      'Encinasola - Barrancos',
    ],
    [
      'puebla_de_guzman_tavira',
      'portugal',
      'lineas-portugal',
      '1567',
      '1546',
      'Puebla de Guzmán - Tavira',
    ],
    ['rosal_ficalho', 'portugal', 'lineas-portugal', '1568', '1547', 'Rosal - Ficalho'],
    [
      'puerto_de_la_cruz_melloussa',
      'morocco',
      'lineas-marruecos',
      '1569',
      '1548',
      'P. de la Cruz - Melloussa',
    ],
    ['adrall_margineda', 'andorra', 'lineas-andorra', '1549', '1528', 'Adrall - Margineda'],
  ] as const)(
    'asks for the lines of the country of %s, and reads the figures of that one',
    async (line, country, widget, exportId, importId, name) => {
      const datetime = '2024-01-01T00:00:00.000+01:00';
      const { included } = bodyWith({
        [exportId]: { [datetime]: -5 },
        [importId]: { [datetime]: 8 },
        [name]: { [datetime]: 3 },
      });
      const fetch = respondWithBody({
        included: [{ id: name, attributes: { title: name, content: included } }],
      });

      const answer = await getExchanges({
        country,
        line,
        period: { start: '2024-01-01', end: '2024-12-31' },
        granularity: 'year',
      });

      expect(requestsOf(fetch)).toEqual([
        {
          url: `${base}/${widget}`,
          parameters: {
            start_date: '2024-01-01T00:00',
            end_date: '2024-12-31T23:59',
            time_trunc: 'year',
          },
        },
      ]);
      expect(answer).toMatchObject({
        country,
        line,
        name,
        points: [{ imports: 8, exports: 5, netImports: 3 }],
      });
    },
  );

  test('asks for the border and its lines when the line is "all"', async () => {
    const fetch = respondWith(-5, 8, '2024-01-01T00:00:00.000+01:00', 'Portugal');

    await getExchanges({
      country: 'portugal',
      line: 'all',
      period: { start: '2024-01-01', end: '2024-12-31' },
      granularity: 'year',
    });

    expect(
      requestsOf(fetch)
        .map(({ url }) => url)
        .toSorted(),
    ).toEqual([`${base}/lineas-portugal`, `${base}/portugal-frontera`]);
  });

  test('asks for the four borders when the country is "all"', async () => {
    const fetch = respondWith(-5, 8, '2024-01-01T00:00:00.000+01:00');

    await getExchanges({
      country: 'all',
      period: { start: '2024-01-01', end: '2024-12-31' },
      granularity: 'year',
    });

    expect(
      requestsOf(fetch)
        .map(({ url }) => url)
        .toSorted(),
    ).toEqual([
      `${base}/andorra-frontera`,
      `${base}/francia-frontera`,
      `${base}/marruecos-frontera`,
      `${base}/portugal-frontera`,
    ]);
  });

  test.each([
    ['recent days', 'day', '2026-12-01', '2026-12-24', '+01:00'],
    ['the day of 60 days ago', 'day', '2026-10-25', '2026-10-25', '+02:00'],
    ['the current month', 'month', '2026-12-01', '2026-12-24', '+01:00'],
    ['the current year', 'year', '2026-01-01', '2026-12-24', '+01:00'],
    ['a month that ended less than 60 days ago', 'month', '2026-10-01', '2026-10-31', '+02:00'],
  ] as const)(
    'asks for the last 60 days, to know how far they are published, with %s',
    async (_case, granularity, start, end, offset) => {
      const fetch = respondWith(-5, 8, `${start}T00:00:00.000${offset}`);

      await getExchanges({ country: 'france', period: { start, end }, granularity });

      expect(requestsOf(fetch)).toContainEqual({
        url: `${base}/frontera-fisicos`,
        parameters: {
          start_date: '2026-10-25T00:00',
          end_date: '2026-12-24T23:59',
          time_trunc: 'day',
        },
      });
    },
  );

  test.each([
    ['the day of 61 days ago', 'day', '2026-10-24', '2026-10-24'],
    ['a month that ended more than 60 days ago', 'month', '2026-09-01', '2026-09-30'],
  ] as const)(
    'does not ask how far they are published with %s',
    async (_case, granularity, start, end) => {
      const fetch = respondWith(-5, 8, `${start}T00:00:00.000+02:00`);

      await getExchanges({ country: 'france', period: { start, end }, granularity });

      expect(requestsOf(fetch).map(({ url }) => url)).not.toContain(`${base}/frontera-fisicos`);
    },
  );

  test.each([
    ['of all the borders', { country: 'all' }, 'there is none since 2026-10-25'],
    ['of a border by day', { country: 'france', granularity: 'day' }, 'since 2026-10-25'],
    ['of a border and its lines', { country: 'france', line: 'all' }, 'since 2026-10-25'],
    ['of one line', { country: 'france', line: 'vic_baixas' }, 'since 2026-10-25'],
    ['of the scheduled exchanges', { country: 'all', kind: 'scheduled' }, 'Use other dates'],
  ] as const)(
    'sends all the requests %s at once, without waiting for any answer',
    async (_case, asked, message) => {
      const { promise: held, resolve: release } = Promise.withResolvers<void>();

      const fetch = spyOn(globalThis, 'fetch').mockImplementation(
        Object.assign(
          async () => {
            await held;

            return Response.json({ included: [] });
          },
          { preconnect: () => {} },
        ),
      );

      const answer = getExchanges({
        granularity: 'month',
        ...asked,
        period: { start: '2026-12-01', end: '2026-12-24' },
      });
      const requestsBeforeAnyAnswer = fetch.mock.calls.length;

      release();

      await expect(answer).rejects.toThrow(message);
      expect(fetch).toHaveBeenCalledTimes(requestsBeforeAnyAnswer);
    },
  );

  test('returns exports as a positive number', async () => {
    respondWith(-434909.499, 914786.953, '2023-10-01T00:00:00.000+02:00');

    const { total, points } = await getExchanges({
      country: 'france',
      period: { start: '2023-10-01', end: '2023-10-31' },
      granularity: 'month',
    });

    const figures = { imports: 914786.953, exports: 434909.499, netImports: 479877.454 };

    expect(total).toEqual(figures);
    expect(points).toEqual([{ time: '2023-10-01T00:00:00+02:00', ...figures }]);
  });

  test('returns a day without exchanges as zeros, none of them negative', async () => {
    respondWith(0, 0, '2024-05-01T00:00:00.000+02:00', 'Marruecos');

    const { total, points } = await getExchanges({
      country: 'morocco',
      period: { start: '2024-05-01', end: '2024-05-01' },
      granularity: 'day',
    });

    const [point] = points;

    expect([total.imports, total.exports, total.netImports]).toEqual([0, 0, 0]);
    expect([point?.imports, point?.exports, point?.netImports]).toEqual([0, 0, 0]);
  });
});
