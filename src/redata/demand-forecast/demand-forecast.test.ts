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

import { getDemandForecast } from '../index.ts';

type Values = Readonly<Record<string, number>>;

const indicatorWith = (id: string, values: Values) => ({
  id,
  attributes: {
    values: Object.entries(values).map(([datetime, value]) => ({ value, datetime })),
  },
});

const respondWith = (...indicators: ReadonlyArray<ReturnType<typeof indicatorWith>>) =>
  spyOn(globalThis, 'fetch').mockResolvedValueOnce(Response.json({ included: indicators }));

const urlsOf = (fetch: ReturnType<typeof respondWith>) =>
  fetch.mock.calls.map(([input]) => new URL(input instanceof Request ? input.url : input));

const steadyHours = (hours: readonly string[], offset: string, power: number): Values =>
  Object.fromEntries(
    hours.flatMap((hour) =>
      Array.from({ length: 12 }, (_, index) => [
        `${hour}:${String(index * 5).padStart(2, '0')}:00.000${offset}`,
        power,
      ]),
    ),
  );

const hoursOf = (day: string, first: number, last: number) =>
  Array.from(
    { length: last - first + 1 },
    (_, index) => `${day}T${String(first + index).padStart(2, '0')}`,
  );

describe('getDemandForecast', () => {
  beforeEach(() => {
    setSystemTime(new Date('2026-12-28T16:42:00+01:00'));
  });

  afterEach(() => {
    mock.restore();
    setSystemTime();
  });

  test('asks once for the demand of Spain in real time, tomorrow included, and tells its series apart', async () => {
    const hour = ['2026-12-28T15'];
    const fetch = respondWith(
      indicatorWith('2052', steadyHours(hour, '+01:00', 28100)),
      indicatorWith('2053', steadyHours(hour, '+01:00', 28200)),
      indicatorWith('2037', steadyHours(hour, '+01:00', 27500)),
      indicatorWith('2054', steadyHours(hour, '+01:00', 28300)),
    );

    const { points } = await getDemandForecast({
      period: { start: '2026-12-28', end: '2026-12-29' },
    });

    expect(urlsOf(fetch).map(({ href }) => decodeURIComponent(href))).toEqual([
      'https://apidatos.ree.es/es/datos/demanda/demanda-tiempo-real?start_date=2026-12-28T00:00&end_date=2026-12-29T23:59&time_trunc=hour',
    ]);
    expect(points).toEqual([
      {
        time: '2026-12-28T15:00:00+01:00',
        forecast: 28100,
        scheduled: 28200,
        scheduledWithSelfConsumption: 28300,
        demand: 27500,
        difference: -600,
      },
    ]);
  });

  test('asks from today to tomorrow, once there is no data, how far the forecast reaches', async () => {
    const fetch = respondWith();

    fetch.mockResolvedValueOnce(
      Response.json({
        included: [indicatorWith('2052', steadyHours(['2026-12-29T02'], '+01:00', 22000))],
      }),
    );

    const answer = getDemandForecast({ period: { start: '2026-12-30', end: '2027-01-02' } });

    await expect(answer).rejects.toThrow('2026-12-29T02:00:00+01:00');
    expect(
      urlsOf(fetch).map(
        ({ searchParams }) =>
          `${searchParams.get('start_date')} to ${searchParams.get('end_date')}`,
      ),
    ).toEqual(['2026-12-30T00:00 to 2027-01-02T23:59', '2026-12-28T00:00 to 2026-12-29T23:59']);
  });

  test('gives the 24 hours of a past day, and compares them all', async () => {
    const hours = hoursOf('2026-12-24', 0, 23);

    respondWith(
      indicatorWith('2052', steadyHours(hours, '+01:00', 25000)),
      indicatorWith('2037', steadyHours(hours, '+01:00', 25250)),
    );

    const answer = await getDemandForecast({ period: { start: '2026-12-24', end: '2026-12-24' } });

    expect(answer.points).toHaveLength(24);
    expect(answer).toMatchObject({
      comparison: { hours: 24, demand: 606000, forecast: 600000, difference: 6000 },
      missing: [],
      missingHours: [],
    });
    expect(answer.upcoming).toBeUndefined();
  });

  test('gives 25 hours when the clock goes back, with 02:00 twice', async () => {
    const summerHours = hoursOf('2026-10-25', 0, 2);
    const winterHours = hoursOf('2026-10-25', 2, 23);

    respondWith(
      indicatorWith('2052', {
        ...steadyHours(summerHours, '+02:00', 21000),
        ...steadyHours(winterHours, '+01:00', 20000),
      }),
      indicatorWith('2037', {
        ...steadyHours(summerHours, '+02:00', 21100),
        ...steadyHours(winterHours, '+01:00', 20300),
      }),
    );

    const { points, comparison, missingHours } = await getDemandForecast({
      period: { start: '2026-10-25', end: '2026-10-25' },
    });

    expect(points).toHaveLength(25);
    expect(points.slice(1, 5)).toEqual([
      { time: '2026-10-25T01:00:00+02:00', forecast: 21000, demand: 21100, difference: 100 },
      { time: '2026-10-25T02:00:00+02:00', forecast: 21000, demand: 21100, difference: 100 },
      { time: '2026-10-25T02:00:00+01:00', forecast: 20000, demand: 20300, difference: 300 },
      { time: '2026-10-25T03:00:00+01:00', forecast: 20000, demand: 20300, difference: 300 },
    ]);
    expect(comparison).toMatchObject({ hours: 25, forecast: 503000, demand: 509900 });
    expect(missingHours).toEqual([]);
  });

  test('gives 23 hours, and none missing, when the clock goes forward', async () => {
    const values = {
      ...steadyHours(hoursOf('2026-03-29', 0, 1), '+01:00', 21000),
      ...steadyHours(hoursOf('2026-03-29', 3, 23), '+02:00', 20000),
    };

    respondWith(indicatorWith('2052', values), indicatorWith('2037', values));

    const { points, comparison, missingHours } = await getDemandForecast({
      period: { start: '2026-03-29', end: '2026-03-29' },
    });

    expect(points).toHaveLength(23);
    expect(comparison).toMatchObject({ hours: 23, forecast: 462000, difference: 0 });
    expect(missingHours).toEqual([]);
  });

  test('takes the second 02:00 as still to come during the first one', async () => {
    setSystemTime(new Date('2026-10-25T02:30:00+02:00'));
    respondWith(
      indicatorWith('2052', {
        ...steadyHours(['2026-10-25T02'], '+02:00', 21000),
        ...steadyHours(['2026-10-25T02'], '+01:00', 20000),
      }),
    );

    const { points, upcoming } = await getDemandForecast({
      period: { start: '2026-10-25', end: '2026-10-25' },
    });

    expect(points).toEqual([
      { time: '2026-10-25T02:00:00+02:00', forecast: 21000, partial: true },
      { time: '2026-10-25T02:00:00+01:00', forecast: 20000 },
    ]);
    expect(upcoming).toEqual({
      lastHour: '2026-10-25T02:00:00+01:00',
      total: 20000,
      max: { time: '2026-10-25T02:00:00+01:00', forecast: 20000 },
    });
  });
});
