import { afterEach, beforeEach, describe, expect, mock, spyOn, test } from 'bun:test';

import { Client, InMemoryTransport } from '@modelcontextprotocol/client';

import packageJson from '../package.json' with { type: 'json' };
import { createServer } from './server.ts';

const holdRequests = () => {
  const signals: Array<AbortSignal | null | undefined> = [];

  spyOn(globalThis, 'fetch').mockImplementation(
    Object.assign(
      async (_input: string | URL | Request, init?: RequestInit) => {
        const { promise, reject } = Promise.withResolvers<Response>();

        init?.signal?.addEventListener('abort', () => {
          reject(new DOMException('Aborted.', 'AbortError'));
        });

        signals.push(init?.signal);

        return promise;
      },
      { preconnect: () => {} },
    ),
  );

  return signals;
};

const letRequestsGoOut = async () => Bun.sleep(0);

const datesIn = (schema: unknown): readonly unknown[] => {
  if (typeof schema !== 'object' || schema === null) {
    return [];
  }

  return 'format' in schema && (schema.format === 'date' || schema.format === 'date-time')
    ? [schema]
    : Object.values(schema).flatMap(datesIn);
};

const describedDate = {
  type: 'string',
  format: expect.stringMatching(/^date(-time)?$/),
  description: expect.stringMatching(/\S/),
};

const period = { start: '2023-01-01', end: '2023-12-31' };

const argumentsByTool = {
  get_adjustment_services: { period, granularity: 'year' },
  get_balearic_link: { period, granularity: 'year' },
  get_business_demand: { period, granularity: 'year' },
  get_demand: { period, granularity: 'year' },
  get_demand_change: { period, granularity: 'year' },
  get_demand_forecast: { period: { start: '2023-03-01', end: '2023-03-07' } },
  get_emissions: { period, granularity: 'year' },
  get_exchanges: { period, granularity: 'year' },
  get_generation: { period, granularity: 'year' },
  get_grid_performance: { period, granularity: 'year' },
  get_grid_size: { period },
  get_peaks: { metric: 'demand', period },
  get_price_breakdown: { period, granularity: 'year' },
  get_prices: { period, granularity: 'year' },
  get_region_comparison: { period },
  get_storage: { period, granularity: 'year' },
  get_transmission_losses: { period, granularity: 'year' },
};

describe('createServer', () => {
  const client = new Client({ name: 'test', version: '1.0.0' });

  beforeEach(async () => {
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();

    await createServer().connect(serverTransport);
    await client.connect(clientTransport);
  });

  afterEach(async () => {
    await client.close();
    mock.restore();
  });

  test('identifies itself with a readable title, its website, and the package name and version', () => {
    expect(client.getServerVersion()).toEqual({
      name: packageJson.name,
      title: 'REData: Spanish electricity data',
      version: packageJson.version,
      websiteUrl: 'https://github.com/fpachecoibz/redata-mcp#readme',
    });
  });

  test('gives the client the instructions of INSTRUCTIONS.md', async () => {
    const instructions = await Bun.file(new URL('../INSTRUCTIONS.md', import.meta.url)).text();

    expect(client.getInstructions()).toBe(instructions);
  });

  test('gives instructions of 2,048 characters at most, where some clients cut them', () => {
    expect(client.getInstructions()?.length).toBeLessThanOrEqual(2048);
  });

  test('describes every tool to people and models, as read-only and dependent on an outside service', async () => {
    const { tools } = await client.listTools();

    expect(tools).not.toBeEmpty();

    for (const { name, title, description, annotations } of tools) {
      expect({ name, title, description, annotations }).toEqual({
        name,
        title: expect.stringMatching(/^[A-Z][^_]+$/),
        description: expect.stringMatching(/\S/),
        annotations: { readOnlyHint: true, openWorldHint: true },
      });
    }
  });

  test('gives each tool a title of its own', async () => {
    const { tools } = await client.listTools();

    expect(new Set(tools.map(({ title }) => title)).size).toBe(tools.length);
  });

  test('describes the dates of every input by their format, without a regular expression', async () => {
    const { tools } = await client.listTools();

    for (const { name, inputSchema } of tools) {
      const dates = datesIn(inputSchema);

      expect({ name, dates }).toEqual({ name, dates: dates.map(() => describedDate) });
      expect(dates).not.toBeEmpty();
    }
  });

  test('describes the dates and times of every output by their format, without a regular expression', async () => {
    const { tools } = await client.listTools();

    for (const { name, outputSchema } of tools) {
      const dates = datesIn(outputSchema);

      expect({ name, dates }).toEqual({ name, dates: dates.map(() => describedDate) });
      expect(dates).not.toBeEmpty();
    }
  });

  test('offers one tool per question', async () => {
    const { tools } = await client.listTools();

    expect(tools.map(({ name }) => name).toSorted()).toEqual(Object.keys(argumentsByTool));
  });

  test.each(Object.entries(argumentsByTool))(
    'aborts the requests of %s when the client cancels the call',
    async (name, args) => {
      const signals = holdRequests();
      const user = new AbortController();
      const call = client.callTool({ name, arguments: args }, { signal: user.signal });

      await letRequestsGoOut();

      const abortedBefore = signals.map((signal) => signal?.aborted);

      user.abort('The user cancelled.');

      await expect(call).rejects.toThrow('The user cancelled.');
      await letRequestsGoOut();

      expect(abortedBefore).toContain(false);
      expect(signals.map((signal) => signal?.aborted)).toEqual(abortedBefore.map(() => true));
    },
  );
});
