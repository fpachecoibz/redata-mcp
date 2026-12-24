import { McpServer } from '@modelcontextprotocol/server';

import packageJson from '../package.json' with { type: 'json' };
import { registerGetDemand } from './tools/demand/get-demand.ts';
import { registerGetGeneration } from './tools/generation/get-generation.ts';

/**
 * Creates the REData MCP server, with all its tools.
 *
 * @returns The MCP server.
 */
export const createServer = () => {
  const server = new McpServer({ name: packageJson.name, version: packageJson.version });

  registerGetDemand(server);
  registerGetGeneration(server);

  return server;
};
