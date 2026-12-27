// Test-only subprocess. No user paths, active credentials or external I/O.
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js'
import { z } from 'zod'
const server = new McpServer({ name: 'lab-stdio-fixture', version: '1.0' })
server.registerTool(
  'count_words',
  {
    annotations: { readOnlyHint: true, destructiveHint: false },
    description: 'Count the words in the supplied test string',
    inputSchema: { text: z.string().max(512) },
  },
  async ({ text }) => ({
    content: [
      {
        type: 'text',
        text: JSON.stringify({
          count: text.trim().split(/\s+/).length,
          clean: !Object.keys(process.env).some((k) =>
            /API_?KEY|PASSWORD|TOKEN|SECRET|ELECTRON_RUN_AS_NODE/i.test(k),
          ),
        }),
      },
    ],
  }),
)
await server.connect(new StdioServerTransport())
