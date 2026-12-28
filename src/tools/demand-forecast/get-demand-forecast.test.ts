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

import { Client, InMemoryTransport } from '@modelcontextprotocol/client';
import type { CallToolResult } from '@modelcontextprotocol/client';

import { createServer } from '../../server.ts';

type Values = Readonly<Record<string, number>>;

type Series = Readonly<{
  demand?: Values;
  forecast?: Values;
  scheduled?: Values;
  scheduledWithSelfConsumption?: Values;
}>;

const indicatorsWith = (id: string, values: Values | undefined) =>
  values
    ? [
        {
          id,
          attributes: {
            values: Object.entries(values).map(([datetime, value]) => ({ value, datetime })),
          },
        },
      ]
    : [];

const bodyWith = (series: Series) => ({
  included: [
    ...indicatorsWith('2052', series.forecast),
    ...indicatorsWith('2053', series.scheduled),
    ...indicatorsWith('2037', series.demand),
    ...indicatorsWith('2054', series.scheduledWithSelfConsumption),
  ],
});

const measure = (hour: string, powers: readonly number[], offset = '+01:00'): Values =>
  Object.fromEntries(
    powers.map((power, index) => [
      `${hour}:${String(index * 5).padStart(2, '0')}:00.000${offset}`,
      power,
    ]),
  );

const steadyHour = (hour: string, power: number, count = 12): Values =>
  measure(
    hour,
    Array.from({ length: count }, () => power),
  );

const respondWith = (series: Series) =>
  spyOn(globalThis, 'fetch').mockResolvedValueOnce(Response.json(bodyWith(series)));

const noDataResponse = () =>
  Response.json(
    { errors: [{ status: '502', description: 'No hay datos para los filtros seleccionados.' }] },
    { status: 502 },
  );

const respondByRange = (seriesByRange: Readonly<Record<string, Series>>) =>
  spyOn(globalThis, 'fetch').mockImplementation(
    Object.assign(
      async (input: string | URL | Request) => {
        const { searchParams } = new URL(input instanceof Request ? input.url : input);
        const start = searchParams.get('start_date')?.slice(0, 10);
        const end = searchParams.get('end_date')?.slice(0, 10);
        const series = seriesByRange[`${start} to ${end}`];

        return series ? Response.json(bodyWith(series)) : noDataResponse();
      },
      { preconnect: () => {} },
    ),
  );

const textOf = ({ content }: CallToolResult) =>
  content.map((block) => (block.type === 'text' ? block.text : '')).join('\n');

describe('get_demand_forecast', () => {
  const client = new Client({ name: 'test', version: '1.0.0' });

  const getDemandForecast = async (start: string, end: string) =>
    client.callTool({ name: 'get_demand_forecast', arguments: { period: { start, end } } });

  const findTool = async () => {
    const { tools } = await client.listTools();

    return tools.find(({ name }) => name === 'get_demand_forecast');
  };

  beforeEach(async () => {
    setSystemTime(new Date('2026-12-28T16:42:00+01:00'));

    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();

    await createServer().connect(serverTransport);
    await client.connect(clientTransport);
  });

  afterEach(async () => {
    await client.close();
    mock.restore();
    setSystemTime();
  });

  test('tells the LLM when to use it and how to fill it in', async () => {
    expect(await findTool()).toMatchObject({
      description:
        'How much electricity is expected to be consumed in Spain in the next hours, and how far off the forecast was on past days, by hour. Use it for questions about the demand forecast: how much will be consumed tonight, when the highest demand is expected, whether more or less is being consumed than expected, or how accurate the forecast of yesterday was. For tonight or the next hours, ask from today to tomorrow: "upcoming" has the total and the highest of all the hours still to come, and for only some of them add up their "forecast" in "points". For whether more or less is being consumed than expected right now, use "current". For how far off the forecast was, use "comparison", which only covers the hours that can be compared. The forecast reaches some hours ahead of now, and not the coming days: "upcoming.lastHour" tells how far. Some past days have no forecast, or only that of some hours: check "missing" and "missingHours", and tell the user. "forecast" is worked out by Red Eléctrica from the consumption of similar earlier periods, corrected for the working calendar, the weather and the economic activity. "scheduled" is what power plants are due to generate after the markets and the adjustments of the system operator, without the self-consumption that is not scheduled in the markets. "scheduledWithSelfConsumption" adds an estimate of it, since 2025-12-11, when the demand and the forecast began to include it too: from that date compare them with this one, because "scheduled" lacks that self-consumption. "demand" has the same real-time measurements that get_demand gives for "spain" by hour, which are not comparable with its figures by day, month or year. The figures are in MWh, and those of "current" in MW. It has data since 2018-12-28, for all of Spain only. For demand without its forecast, in one part of Spain or over longer periods, use get_demand. For the prices of tomorrow, use get_prices. It does not cover regions, or forecasts of prices, generation or emissions.',
      inputSchema: {
        required: ['period'],
        properties: {
          period: {
            description:
              'Range of days, in Madrid time: 7 at most, since 2018-12-28. For tonight or the next hours, ask from today to tomorrow. The days that the forecast does not reach yet are listed in "missing".',
            required: ['start', 'end'],
          },
        },
      },
    });
  });

  test('is read-only and depends on an outside service', async () => {
    const tool = await findTool();

    expect(tool?.annotations).toEqual({ readOnlyHint: true, openWorldHint: true });
  });

  test('describes every field of the answer', async () => {
    const tool = await findTool();

    expect(tool?.outputSchema).toMatchObject({
      properties: {
        region: { description: 'Part of Spain the figures are about: always the whole country.' },
        period: { description: 'Range of days, in Madrid time.' },
        unit: {
          description:
            'Unit of every figure, except those of "current", which have their own, "hours" and "differencePercentage".',
        },
        current: {
          description:
            'Demand right now against the forecast: the last real-time measurement of today. It tells whether more or less is being consumed than expected. Only with today in the period.',
          properties: {
            time: { description: 'Moment of the measurement, in ISO 8601 with the Madrid offset.' },
            power: { description: 'Power being consumed at that moment.' },
            forecastPower: {
              description:
                'Power that was expected to be consumed at that same moment. Absent when it has no forecast.',
            },
            difference: {
              description:
                '"power" minus "forecastPower": positive when more is being consumed than expected. Absent when that moment has no forecast.',
            },
            unit: {
              description:
                'Unit of "power", "forecastPower" and this "difference". It is a rate, not an amount of energy such as the rest of the figures.',
            },
          },
        },
        comparison: {
          description:
            'What was consumed against what was expected, only over the hours that have a "difference": those that are over, with the whole demand and the whole forecast. Absent when there are none.',
          properties: {
            hours: {
              description:
                'Number of hours compared. When it is lower than the hours of the period, the rest of the figures are not those of the whole period: say so.',
            },
            demand: { description: 'Electricity consumed in those hours together.' },
            forecast: {
              description: 'Electricity expected to be consumed in those hours together.',
            },
            difference: {
              description:
                '"demand" minus "forecast": positive when more was consumed than expected. The errors of hours above and below the forecast cancel out in it.',
            },
            differencePercentage: { description: '"difference" in % of "forecast".' },
            averageDeviation: {
              description:
                'How far the forecast was from the demand in an average hour, above or below it. Errors do not cancel out in it, so it tells how accurate the forecast was hour by hour.',
            },
          },
        },
        upcoming: {
          description:
            'Forecast of the hours of the period that have not started yet, without those that lack part of it. Absent when there are none.',
          properties: {
            lastHour: {
              description:
                'Start of the last hour of the period with a forecast, in ISO 8601 with the Madrid offset.',
            },
            total: {
              description: 'Electricity expected to be consumed in all these hours together.',
            },
            max: {
              description: 'Hour with the highest forecast. The first one if several tie.',
              properties: {
                time: { description: 'Start of the hour, in ISO 8601 with the Madrid offset.' },
                forecast: { description: 'Electricity expected to be consumed in that hour.' },
              },
            },
          },
        },
        points: {
          description:
            'Hours of the period, in order. An hour with no data is left out, and so is each figure that an hour does not have.',
          items: {
            properties: {
              time: { description: 'Start of the hour, in ISO 8601 with the Madrid offset.' },
              forecast: { description: 'Electricity expected to be consumed in the hour.' },
              scheduled: {
                description:
                  'Electricity that power plants are due to generate in the hour, without the self-consumption that is not scheduled in the markets.',
              },
              scheduledWithSelfConsumption: {
                description:
                  '"scheduled" plus an estimate of the self-consumption that it leaves out. Since 2025-12-11, when "demand" and "forecast" began to include that self-consumption too: from that date, this is the one to compare with them.',
              },
              demand: {
                description:
                  'Electricity consumed in the hour, from real-time measurements. Absent in the hours still to come.',
              },
              difference: {
                description:
                  '"demand" minus "forecast": positive when more was consumed than expected. Only in the hours that are over, with the whole demand and the whole forecast.',
              },
              partial: {
                description:
                  'Present when the hour is in progress, or some of its figures lack part of their data: they only cover the data there is. If it has a "difference", "demand" and "forecast" are whole and only a schedule is not: do not compare the schedules. If it has none, do not compare any of its figures, with each other or with those of another hour.',
              },
            },
          },
        },
        missing: {
          description:
            'Days of the period with no forecast at all, such as those it does not reach yet and some past ones. They can have "demand". Empty when every day has some.',
        },
        missingHours: {
          description:
            'Runs of hours with no forecast, in the days that have it for other hours. The days with no forecast at all are in "missing" instead. Empty when nothing is missing.',
        },
      },
    });
  });

  test('returns what was expected, scheduled and consumed in each hour of a past day', async () => {
    respondWith({
      forecast: {
        ...measure(
          '2026-12-24T09',
          [27000, 27000, 27000, 27000, 27000, 27000, 28000, 28000, 28000, 28000, 28000, 28006],
        ),
        ...steadyHour('2026-12-24T10', 29000),
      },
      scheduled: { ...steadyHour('2026-12-24T09', 25000), ...steadyHour('2026-12-24T10', 24000) },
      scheduledWithSelfConsumption: {
        ...steadyHour('2026-12-24T09', 27600),
        ...steadyHour('2026-12-24T10', 28900),
      },
      demand: { ...steadyHour('2026-12-24T09', 27301), ...steadyHour('2026-12-24T10', 29250) },
    });

    const result = await getDemandForecast('2026-12-24', '2026-12-24');

    expect(result.structuredContent).toMatchObject({
      region: 'spain',
      period: { start: '2026-12-24', end: '2026-12-24' },
      unit: 'MWh',
      points: [
        {
          time: '2026-12-24T09:00:00+01:00',
          forecast: 27501,
          scheduled: 25000,
          scheduledWithSelfConsumption: 27600,
          demand: 27301,
          difference: -200,
        },
        {
          time: '2026-12-24T10:00:00+01:00',
          forecast: 29000,
          scheduled: 24000,
          scheduledWithSelfConsumption: 28900,
          demand: 29250,
          difference: 250,
        },
      ],
    });
    expect(JSON.parse(textOf(result))).toEqual(result.structuredContent);
  });

  test('returns today with the hours that are over, the one in progress and those still to come', async () => {
    respondWith({
      forecast: {
        ...steadyHour('2026-12-28T15', 27000),
        ...steadyHour('2026-12-28T16', 27600),
        ...steadyHour('2026-12-28T17', 29000),
        ...steadyHour('2026-12-28T18', 33000),
      },
      demand: { ...steadyHour('2026-12-28T15', 27270), ...steadyHour('2026-12-28T16', 27900, 8) },
    });

    const result = await getDemandForecast('2026-12-28', '2026-12-28');

    expect(JSON.parse(textOf(result))).toEqual({
      region: 'spain',
      period: { start: '2026-12-28', end: '2026-12-28' },
      unit: 'MWh',
      current: {
        time: '2026-12-28T16:35:00+01:00',
        power: 27900,
        forecastPower: 27600,
        difference: 300,
        unit: 'MW',
      },
      comparison: {
        hours: 1,
        demand: 27270,
        forecast: 27000,
        difference: 270,
        differencePercentage: 1,
        averageDeviation: 270,
      },
      upcoming: {
        lastHour: '2026-12-28T18:00:00+01:00',
        total: 62000,
        max: { time: '2026-12-28T18:00:00+01:00', forecast: 33000 },
      },
      points: [
        { time: '2026-12-28T15:00:00+01:00', forecast: 27000, demand: 27270, difference: 270 },
        { time: '2026-12-28T16:00:00+01:00', forecast: 27600, demand: 18600, partial: true },
        { time: '2026-12-28T17:00:00+01:00', forecast: 29000 },
        { time: '2026-12-28T18:00:00+01:00', forecast: 33000 },
      ],
      missing: [],
      missingHours: [
        { firstHour: '2026-12-28T00:00:00+01:00', lastHour: '2026-12-28T14:00:00+01:00' },
        { firstHour: '2026-12-28T19:00:00+01:00', lastHour: '2026-12-28T23:00:00+01:00' },
      ],
    });
  });

  test('gives only the schedule without self-consumption before 2025-12-11', async () => {
    respondWith({
      forecast: steadyHour('2025-12-10T12', 31000),
      scheduled: steadyHour('2025-12-10T12', 30800),
      demand: steadyHour('2025-12-10T12', 31200),
    });

    const result = await getDemandForecast('2025-12-10', '2025-12-10');

    expect(JSON.parse(textOf(result))).toHaveProperty('points', [
      {
        time: '2025-12-10T12:00:00+01:00',
        forecast: 31000,
        scheduled: 30800,
        demand: 31200,
        difference: 200,
      },
    ]);
  });

  test('says that REData is not available when it fails', async () => {
    spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response('<html>Error</html>', { status: 503 }),
    );

    const result = await getDemandForecast('2026-12-28', '2026-12-29');

    expect(result.isError).toBe(true);
    expect(textOf(result)).toBe(
      'The data source (REData) is not available right now, or is blocking the requests because it got too many. The request is valid: wait two minutes before trying again.',
    );
  });

  test('gives every hour that has some figure, in order, without those that it lacks', async () => {
    respondWith({
      forecast: steadyHour('2026-12-24T03', 21000),
      scheduled: steadyHour('2026-12-24T02', 20000),
      demand: { ...steadyHour('2026-12-24T01', 23000), ...steadyHour('2026-12-24T03', 21400) },
    });

    const result = await getDemandForecast('2026-12-24', '2026-12-24');

    expect(JSON.parse(textOf(result))).toHaveProperty('points', [
      { time: '2026-12-24T01:00:00+01:00', demand: 23000 },
      { time: '2026-12-24T02:00:00+01:00', scheduled: 20000 },
      { time: '2026-12-24T03:00:00+01:00', forecast: 21000, demand: 21400, difference: 400 },
    ]);
  });

  test.each([
    ['the demand', { demand: 11, forecast: 12 }, [22917, 24000]],
    ['the forecast', { demand: 12, forecast: 7 }, [25000, 14000]],
  ])(
    'marks an hour in which %s lacks measurements as partial, and does not compare it',
    async (_case, counts, [demand, forecast]) => {
      respondWith({
        demand: steadyHour('2026-12-24T09', 25000, counts.demand),
        forecast: steadyHour('2026-12-24T09', 24000, counts.forecast),
      });

      const result = await getDemandForecast('2026-12-24', '2026-12-24');
      const answer: unknown = JSON.parse(textOf(result));

      expect(answer).toHaveProperty('points', [
        { time: '2026-12-24T09:00:00+01:00', forecast, demand, partial: true },
      ]);
      expect(answer).not.toHaveProperty('comparison');
    },
  );

  test.each([
    ['scheduled', { scheduled: steadyHour('2026-12-24T09', 24000, 1) }],
    [
      'scheduledWithSelfConsumption',
      { scheduledWithSelfConsumption: steadyHour('2026-12-24T09', 24000, 1) },
    ],
  ])(
    'compares the whole demand with the whole forecast of an hour that is partial only because of "%s"',
    async (name, schedule) => {
      respondWith({
        demand: steadyHour('2026-12-24T09', 25000),
        forecast: steadyHour('2026-12-24T09', 24000),
        ...schedule,
      });

      const result = await getDemandForecast('2026-12-24', '2026-12-24');
      const answer: unknown = JSON.parse(textOf(result));

      expect(answer).toHaveProperty('points', [
        {
          time: '2026-12-24T09:00:00+01:00',
          forecast: 24000,
          [name]: 2000,
          demand: 25000,
          difference: 1000,
          partial: true,
        },
      ]);
      expect(answer).toMatchObject({ comparison: { hours: 1, difference: 1000 } });
    },
  );

  test('marks the hour in progress as partial, and does not compare it, although it already has its 12 measurements', async () => {
    setSystemTime(new Date('2026-12-28T16:58:00+01:00'));
    respondWith({
      demand: steadyHour('2026-12-28T16', 25000),
      forecast: steadyHour('2026-12-28T16', 24000),
    });

    const result = await getDemandForecast('2026-12-28', '2026-12-28');

    expect(JSON.parse(textOf(result))).toHaveProperty('points', [
      { time: '2026-12-28T16:00:00+01:00', forecast: 24000, demand: 25000, partial: true },
    ]);
  });

  describe('for the hours still to come', () => {
    test('gives how much is expected, until when, and the highest hour, tomorrow included', async () => {
      setSystemTime(new Date('2026-12-28T21:20:00+01:00'));
      respondWith({
        forecast: {
          ...steadyHour('2026-12-28T20', 34000),
          ...steadyHour('2026-12-28T21', 33000),
          ...steadyHour('2026-12-28T22', 29000),
          ...steadyHour('2026-12-28T23', 31000),
          ...steadyHour('2026-12-29T00', 25000),
        },
        demand: { ...steadyHour('2026-12-28T20', 34100), ...steadyHour('2026-12-28T21', 33100, 2) },
      });

      const result = await getDemandForecast('2026-12-28', '2026-12-29');

      expect(result.structuredContent).toMatchObject({
        upcoming: {
          lastHour: '2026-12-29T00:00:00+01:00',
          total: 85000,
          max: { time: '2026-12-28T23:00:00+01:00', forecast: 31000 },
        },
        missing: [],
        missingHours: [
          { firstHour: '2026-12-28T00:00:00+01:00', lastHour: '2026-12-28T19:00:00+01:00' },
          { firstHour: '2026-12-29T01:00:00+01:00', lastHour: '2026-12-29T23:00:00+01:00' },
        ],
      });
    });

    test('leaves out an hour whose forecast is not whole', async () => {
      respondWith({
        forecast: {
          ...steadyHour('2026-12-28T17', 30000),
          ...steadyHour('2026-12-28T18', 36000, 11),
        },
      });

      const result = await getDemandForecast('2026-12-28', '2026-12-28');

      expect(result.structuredContent).toMatchObject({
        upcoming: {
          lastHour: '2026-12-28T17:00:00+01:00',
          total: 30000,
          max: { time: '2026-12-28T17:00:00+01:00', forecast: 30000 },
        },
      });
    });

    test('counts an hour with the whole forecast, although its schedule is not whole', async () => {
      respondWith({
        forecast: steadyHour('2026-12-28T17', 30000),
        scheduled: steadyHour('2026-12-28T17', 27000, 6),
      });

      const result = await getDemandForecast('2026-12-28', '2026-12-28');

      expect(result.structuredContent).toMatchObject({
        upcoming: { lastHour: '2026-12-28T17:00:00+01:00', total: 30000 },
        points: [{ forecast: 30000, scheduled: 13500, partial: true }],
      });
    });

    test('gives the first of the hours that tie for the highest', async () => {
      respondWith({
        forecast: {
          ...steadyHour('2026-12-28T19', 35000),
          ...steadyHour('2026-12-28T20', 36000),
          ...steadyHour('2026-12-28T21', 36000),
        },
      });

      const result = await getDemandForecast('2026-12-28', '2026-12-28');

      expect(result.structuredContent).toMatchObject({
        upcoming: { max: { time: '2026-12-28T20:00:00+01:00', forecast: 36000 } },
      });
    });

    test('says nothing about them when the period has none', async () => {
      respondWith({
        forecast: { ...steadyHour('2026-12-28T15', 27000), ...steadyHour('2026-12-28T16', 28000) },
      });

      const result = await getDemandForecast('2026-12-28', '2026-12-28');

      expect(result.isError).toBeFalsy();
      expect(JSON.parse(textOf(result))).not.toHaveProperty('upcoming');
    });
  });

  describe('without calling REData', () => {
    test('rejects a period that starts before the data, and says when it starts', async () => {
      const result = await getDemandForecast('2018-12-27', '2018-12-29');

      expect(result.isError).toBe(true);
      expect(textOf(result)).toBe(
        'The demand forecast starts on 2018-12-28. Use that date or a later one as "start".',
      );
    });

    test('gives the limit too when the period has more than 7 days from the first data', async () => {
      const result = await getDemandForecast('2018-12-01', '2019-01-04');

      expect(result.isError).toBe(true);
      expect(textOf(result)).toBe(
        'The demand forecast starts on 2018-12-28. Use that date or a later one as "start", and 7 days at most in each call.',
      );
    });

    test('rejects a period of more than 7 days', async () => {
      const result = await getDemandForecast('2026-12-22', '2026-12-29');

      expect(result.isError).toBe(true);
      expect(textOf(result)).toBe(
        'The period has 8 days, and the limit is 7. Use a shorter period, or split it into several calls.',
      );
    });
  });

  test('accepts 7 days from the first one with data', async () => {
    respondWith({ forecast: steadyHour('2018-12-28T21', 30000) });

    const result = await getDemandForecast('2018-12-28', '2019-01-03');

    expect(result.structuredContent).toMatchObject({
      points: [{ time: '2018-12-28T21:00:00+01:00', forecast: 30000 }],
    });
  });

  describe('when REData has no data', () => {
    test('says how far the forecast reaches for a period beyond it', async () => {
      respondByRange({
        '2026-12-28 to 2026-12-29': {
          forecast: {
            ...steadyHour('2026-12-28T23', 25000),
            ...steadyHour('2026-12-29T02', 22000),
          },
          demand: steadyHour('2026-12-28T15', 30000),
        },
      });

      const result = await getDemandForecast('2026-12-30', '2026-12-31');

      expect(result.isError).toBe(true);
      expect(textOf(result)).toBe(
        'There is no demand forecast from 2026-12-30 to 2026-12-31 yet. It only reaches some hours ahead of now: the last hour with a forecast is 2026-12-29T02:00:00+01:00. Use an earlier period, such as 2026-12-29 to 2026-12-29.',
      );
    });

    test('suggests a period that it accepts and has a forecast, for 7 days beyond it', async () => {
      const forecast = steadyHour('2026-12-29T02', 22000);

      respondByRange({
        '2026-12-28 to 2026-12-29': { forecast },
        '2026-12-29 to 2026-12-29': { forecast },
      });

      const error = await getDemandForecast('2026-12-30', '2027-01-05');
      const answer = await getDemandForecast('2026-12-29', '2026-12-29');

      expect(error.isError).toBe(true);
      expect(textOf(error)).toBe(
        'There is no demand forecast from 2026-12-30 to 2027-01-05 yet. It only reaches some hours ahead of now: the last hour with a forecast is 2026-12-29T02:00:00+01:00. Use an earlier period, such as 2026-12-29 to 2026-12-29.',
      );
      expect(answer.structuredContent).toMatchObject({
        period: { start: '2026-12-29', end: '2026-12-29' },
        points: [{ time: '2026-12-29T02:00:00+01:00', forecast: 22000 }],
      });
    });

    test('says so when today has no forecast either', async () => {
      respondByRange({
        '2026-12-28 to 2026-12-29': { demand: steadyHour('2026-12-28T15', 30000) },
      });

      const result = await getDemandForecast('2026-12-29', '2026-12-29');

      expect(result.isError).toBe(true);
      expect(textOf(result)).toBe(
        'There is no demand forecast from 2026-12-29 to 2026-12-29 yet, and none for today, 2026-12-28, either. Try again later, or use earlier dates.',
      );
    });

    test('does not ask again about today when the period has it', async () => {
      const fetch = respondByRange({});

      const result = await getDemandForecast('2026-12-28', '2026-12-29');

      expect(result.isError).toBe(true);
      expect(textOf(result)).toContain('none for today, 2026-12-28, either');
      expect(fetch).toHaveBeenCalledTimes(1);
    });

    test('asks for other dates, without looking for the last hour, when the period is over', async () => {
      const fetch = respondByRange({});

      const result = await getDemandForecast('2026-12-26', '2026-12-27');

      expect(result.isError).toBe(true);
      expect(textOf(result)).toBe(
        'There is no data on the demand of Spain or its forecast from 2026-12-26 to 2026-12-27. Use other dates.',
      );
      expect(fetch).toHaveBeenCalledTimes(1);
    });
  });

  describe('for this moment', () => {
    test('compares the last measurement with the forecast for the same instant, in MW', async () => {
      respondWith({
        forecast: measure('2026-12-28T16', [30000, 30100, 30200, 30300]),
        demand: measure('2026-12-28T16', [30400, 30500, 30650]),
      });

      const result = await getDemandForecast('2026-12-28', '2026-12-29');

      expect(result.structuredContent).toMatchObject({
        current: {
          time: '2026-12-28T16:10:00+01:00',
          power: 30650,
          forecastPower: 30200,
          difference: 450,
          unit: 'MW',
        },
      });
    });

    test('gives only the last measurement when there is no forecast for that instant', async () => {
      respondWith({
        forecast: measure('2026-12-28T16', [30000]),
        demand: measure('2026-12-28T16', [30400, 30500]),
      });

      const result = await getDemandForecast('2026-12-28', '2026-12-28');

      expect(JSON.parse(textOf(result))).toHaveProperty('current', {
        time: '2026-12-28T16:05:00+01:00',
        power: 30500,
        unit: 'MW',
      });
    });

    test('says nothing about it when the last measurement is of an earlier day', async () => {
      respondWith({
        forecast: steadyHour('2026-12-27T23', 25000),
        demand: steadyHour('2026-12-27T23', 25100),
      });

      const result = await getDemandForecast('2026-12-27', '2026-12-27');

      expect(result.isError).toBeFalsy();
      expect(JSON.parse(textOf(result))).not.toHaveProperty('current');
    });
  });

  describe('for the hours that are over', () => {
    test('compares what was consumed with what was expected, and does not let errors of opposite sign cancel out', async () => {
      respondWith({
        forecast: {
          ...steadyHour('2026-12-24T09', 25000),
          ...steadyHour('2026-12-24T10', 26000),
          ...steadyHour('2026-12-24T11', 27000),
        },
        demand: {
          ...steadyHour('2026-12-24T09', 25900),
          ...steadyHour('2026-12-24T10', 24900),
          ...steadyHour('2026-12-24T11', 26000),
        },
      });

      const result = await getDemandForecast('2026-12-24', '2026-12-24');

      expect(result.structuredContent).toMatchObject({
        comparison: {
          hours: 3,
          demand: 76800,
          forecast: 78000,
          difference: -1200,
          differencePercentage: -1.5,
          averageDeviation: 1000,
        },
      });
    });

    test('compares only those with the whole demand and the whole forecast', async () => {
      respondWith({
        forecast: {
          ...steadyHour('2026-12-28T13', 30000),
          ...steadyHour('2026-12-28T14', 30000, 6),
          ...steadyHour('2026-12-28T15', 30000),
          ...steadyHour('2026-12-28T16', 30000),
          ...steadyHour('2026-12-28T17', 30000),
        },
        demand: {
          ...steadyHour('2026-12-28T12', 30600),
          ...steadyHour('2026-12-28T13', 30600),
          ...steadyHour('2026-12-28T14', 30600),
          ...steadyHour('2026-12-28T15', 30600, 11),
          ...steadyHour('2026-12-28T16', 30600, 7),
        },
      });

      const result = await getDemandForecast('2026-12-28', '2026-12-28');

      expect(result.structuredContent).toMatchObject({
        comparison: { hours: 1, demand: 30600, forecast: 30000, differencePercentage: 2 },
      });
    });

    test('gives the demand of a past day with no forecast, without comparing it', async () => {
      respondWith({ demand: steadyHour('2026-12-26T12', 24000) });

      const result = await getDemandForecast('2026-12-26', '2026-12-26');

      expect(JSON.parse(textOf(result))).toEqual({
        region: 'spain',
        period: { start: '2026-12-26', end: '2026-12-26' },
        unit: 'MWh',
        points: [{ time: '2026-12-26T12:00:00+01:00', demand: 24000 }],
        missing: [{ start: '2026-12-26', end: '2026-12-26' }],
        missingHours: [],
      });
    });
  });

  test('lists the days and the hours with no forecast, although they have demand', async () => {
    respondWith({
      forecast: {
        ...steadyHour('2026-12-24T22', 27000),
        ...steadyHour('2026-12-24T23', 25000),
        ...steadyHour('2026-12-26T00', 22000),
      },
      demand: {
        ...steadyHour('2026-12-24T21', 28000),
        ...steadyHour('2026-12-25T12', 24000),
        ...steadyHour('2026-12-26T01', 21000),
      },
    });

    const result = await getDemandForecast('2026-12-24', '2026-12-26');

    expect(result.structuredContent).toMatchObject({
      missing: [{ start: '2026-12-25', end: '2026-12-25' }],
      missingHours: [
        { firstHour: '2026-12-24T00:00:00+01:00', lastHour: '2026-12-24T21:00:00+01:00' },
        { firstHour: '2026-12-26T01:00:00+01:00', lastHour: '2026-12-26T23:00:00+01:00' },
      ],
    });
  });
});
