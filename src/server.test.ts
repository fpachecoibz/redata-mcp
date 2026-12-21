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
});
