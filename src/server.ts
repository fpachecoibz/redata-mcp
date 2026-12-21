import { McpServer } from '@modelcontextprotocol/server';

import packageJson from '../package.json' with { type: 'json' };

/**
 * Creates the REData MCP server.
 *
 * @returns The MCP server.
 */
export const createServer = () =>
  new McpServer({ name: packageJson.name, version: packageJson.version });
