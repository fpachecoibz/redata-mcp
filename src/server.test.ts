import { afterEach, beforeEach, describe, expect, test } from 'bun:test';

import { Client, InMemoryTransport } from '@modelcontextprotocol/client';

import packageJson from '../package.json' with { type: 'json' };
import { createServer } from './server.ts';

describe('createServer', () => {
  const client = new Client({ name: 'test', version: '1.0.0' });

  beforeEach(async () => {
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();

    await createServer().connect(serverTransport);
    await client.connect(clientTransport);
  });

  afterEach(async () => {
    await client.close();
  });

  test('identifies itself with the package name and version', () => {
    expect(client.getServerVersion()).toEqual({
      name: packageJson.name,
      version: packageJson.version,
    });
  });

  test('gives the client the instructions of INSTRUCTIONS.md', async () => {
    const instructions = await Bun.file(new URL('../INSTRUCTIONS.md', import.meta.url)).text();

    expect(client.getInstructions()).toBe(instructions);
  });

  test('gives instructions of 2,048 characters at most, where some clients cut them', () => {
    expect(client.getInstructions()?.length).toBeLessThanOrEqual(2048);
  });
});
