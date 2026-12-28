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

import { getRegionComparison } from '../index.ts';

const url = 'https://apidatos.ree.es/es/datos/balance/balance-electrico';

const scopes = [
  'canarias 8742',
  'baleares 8743',
  'ceuta 8744',
  'melilla 8745',
  'ccaa 4',
  'ccaa 5',
  'ccaa 6',
  'ccaa 7',
  'ccaa 8',
  'ccaa 9',
  'ccaa 10',
  'ccaa 11',
  'ccaa 13',
  'ccaa 14',
  'ccaa 15',
  'ccaa 16',
  'ccaa 17',
  'ccaa 20',
  'ccaa 21',
];

const respondWith = (
  figuresByCode: Readonly<Record<string, number>>,
  waitBeforeAnswering: () => Promise<void> = async () => {},
) =>
  spyOn(globalThis, 'fetch').mockImplementation(
    Object.assign(
      async () => {
        await waitBeforeAnswering();

        const content = Object.entries(figuresByCode).map(([id, value]) => ({
          id,
          attributes: { values: [{ value, datetime: '2025-01-01T00:00:00.000+01:00' }] },
        }));

        return Response.json({ included: [{ id: 'Total', attributes: { content } }] });
      },
      { preconnect: () => {} },
    ),
  );

const requestsOf = (fetch: ReturnType<typeof respondWith>) =>
  fetch.mock.calls.map(([input]) => {
    const { origin, pathname, searchParams } = new URL(
      input instanceof Request ? input.url : input,
    );

    return { url: origin + pathname, parameters: Object.fromEntries(searchParams) };
  });

const balance = { '10296': 100, '10297': 100, '10338': 100, '1722': 0, '10339': 100 };

const january = { start: '2025-01-01', end: '2025-01-31' };

const findRegion = async (name: string) => {
  const { regions } = await getRegionComparison({ period: january });

  return regions.find(({ region }) => region === name);
};

describe('getRegionComparison', () => {
  beforeEach(() => {
    setSystemTime(new Date('2026-12-28T12:00:00+01:00'));
  });

  afterEach(() => {
    mock.restore();
    setSystemTime();
  });

  test.each([
    ['a calendar year', '2025-01-01', '2025-12-31'],
    ['parts of two calendar years', '2024-07-01', '2025-06-30'],
  ])(
    'asks for the balance of each region by month with a single request, for %s',
    async (_, start, end) => {
      const fetch = respondWith(balance);

      await getRegionComparison({ period: { start, end } });

      const requests = requestsOf(fetch);

      expect(requests).toHaveLength(19);
      expect(
        requests
          .map(({ parameters }) => `${parameters['geo_limit']} ${parameters['geo_ids']}`)
          .toSorted(),
      ).toEqual(scopes.toSorted());

      for (const request of requests) {
        expect(request).toEqual({
          url,
          parameters: {
            start_date: `${start}T00:00`,
            end_date: `${end}T23:59`,
            time_trunc: 'month',
            geo_trunc: 'electric_system',
            geo_limit: expect.any(String),
            geo_ids: expect.any(String),
          },
        });
      }
    },
  );

  test('sends the requests together, 12 at once', async () => {
    const answers = Promise.withResolvers<void>();
    const fetch = respondWith(balance, async () => answers.promise);
    const comparison = getRegionComparison({ period: january });

    await Bun.sleep(0);

    expect(fetch).toHaveBeenCalledTimes(12);

    answers.resolve();
    await comparison;

    expect(fetch).toHaveBeenCalledTimes(19);
  });

  test('reads the figures of an autonomous community by the codes it has', async () => {
    respondWith({
      ...balance,
      '10338': 200,
      '10343': 150,
      '1722': -50,
      '10339': 148,
      '10333': 100,
      '1707': 50,
      '1695': 50,
      '10291': 7,
      '10299': 7,
      '1473': 7,
    });

    expect(await findRegion('galicia')).toMatchObject({
      demand: 148,
      generation: 200,
      renewable: 150,
      technologies: { wind: 100, solar_photovoltaic: 50, nuclear: 50 },
      netImports: -50,
    });
  });

  test('reads the figures of the Balearic Islands by the codes of an electricity system, with their link with the mainland', async () => {
    respondWith({
      ...balance,
      '10296': 300,
      '10299': 60,
      '1473': 100,
      '10297': 400,
      '10291': 10,
      '1458': 50,
      '1454': 240,
      '10333': 7,
      '10343': 7,
      '1722': 7,
    });

    expect(await findRegion('balearic_islands')).toMatchObject({
      demand: 400,
      generation: 300,
      renewable: 60,
      technologies: { wind: 10, solar_photovoltaic: 50, combined_cycle: 240 },
      netImports: 100,
    });
  });
});
