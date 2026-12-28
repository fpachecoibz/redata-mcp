import type { McpServer } from '@modelcontextprotocol/server';

import { balearicLinkSchema, getBalearicLink } from '../../redata/index.ts';
import { balearicLinkQuerySchema } from './balearic-link-query.schema.ts';

/**
 * Registers the tool that answers how much electricity the mainland sends to the Balearic Islands.
 *
 * @param server - Server that offers the tool.
 */
export const registerGetBalearicLink = (server: McpServer) => {
  server.registerTool(
    'get_balearic_link',
    {
      title: 'Link with the Balearic Islands',
      description:
        'How much electricity the mainland sends to the Balearic Islands through the link between them, minus what it receives, over a period: the total and the evolution by day, month or year. Use it for questions about the link or the submarine cable between the mainland and the islands, how much electricity the islands get from the mainland, or how it has changed. Data starts in November 2011 and reaches today, whose figure can still change. It is one net figure: it does not tell what went in each direction. For what the islands consume, use get_demand; for what they generate, get_generation; for the exchanges with other countries, get_exchanges. It does not cover hourly data, the capacity of the link or the links between islands.',
      inputSchema: balearicLinkQuerySchema,
      outputSchema: balearicLinkSchema,
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    async (query, { mcpReq }) => ({
      structuredContent: await getBalearicLink(query, mcpReq.signal),
    }),
  );
};
