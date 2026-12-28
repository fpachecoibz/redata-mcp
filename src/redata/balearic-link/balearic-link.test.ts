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

import { getBalearicLink } from '../index.ts';

const respondWith = (
  datetime: string,
  held: Promise<void> = Promise.resolve(),
): ReadonlyArray<Readonly<Record<string, string>>> => {
  const requests: Array<Readonly<Record<string, string>>> = [];

  spyOn(globalThis, 'fetch').mockImplementation(
    Object.assign(
      async (input: string | URL | Request) => {
        const { origin, pathname, searchParams } = new URL(
          input instanceof Request ? input.url : input,
        );

        requests.push({ url: origin + pathname, ...Object.fromEntries(searchParams) });
        await held;

        return Response.json({
          included: [{ id: '1473', attributes: { values: [{ value: -3306, datetime }] } }],
        });
      },
      { preconnect: () => {} },
    ),
  );

  return requests;
};

const url = 'https://apidatos.ree.es/es/datos/intercambios/enlace-baleares';

const lastDays = {
  url,
  start_date: '2026-12-18T00:00',
  end_date: '2026-12-28T23:59',
  time_trunc: 'day',
};

describe('getBalearicLink', () => {
  beforeEach(() => {
    setSystemTime(new Date('2026-12-28T12:00:00+01:00'));
  });

  afterEach(() => {
    mock.restore();
    setSystemTime();
  });

  test('asks for the link, without a region, and nothing else for a period in the past', async () => {
    const requests = respondWith('2024-01-01T00:00:00.000+01:00');

    await getBalearicLink({
      period: { start: '2024-01-01', end: '2024-12-31' },
      granularity: 'year',
    });

    expect(requests).toEqual([
      { url, start_date: '2024-01-01T00:00', end_date: '2024-12-31T23:59', time_trunc: 'year' },
    ]);
  });

  test.each([
    ['day', '2026-10-01', '2026-10-01T00:00:00.000+02:00'],
    ['month', '2026-12-01', '2026-12-01T00:00:00.000+01:00'],
  ] as const)(
    'asks for the last ten days too when a period by %s has some, without waiting for any answer',
    async (granularity, start, datetime) => {
      const { promise: held, resolve: release } = Promise.withResolvers<void>();
      const requests = respondWith(datetime, held);
      const answer = getBalearicLink({ period: { start, end: '2026-12-28' }, granularity });
      const requestsBeforeAnyAnswer = [...requests];

      release();
      await answer;

      expect(requestsBeforeAnyAnswer).toEqual([...requests]);
      expect(requests).toContainEqual({
        url,
        start_date: `${start}T00:00`,
        end_date: '2026-12-28T23:59',
        time_trunc: granularity,
      });
      expect(requests).toContainEqual(lastDays);
    },
  );
});
