// MCP server (stdio) with one tool: an assistant such as Claude buys a price from the owner's budget.
// The assistant never sees a key and cannot change the seller, the caps or the expiry: those live in the
// AgentBudget contract. This process holds only the agent key, which holds gas and no tUSD8.
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';
import { buyPrice } from '../agent/buy.mjs';

const server = new McpServer({ name: 'agent-budget', version: '0.1.0' });

server.registerTool(
  'buy_price',
  {
    title: 'Buy a crypto price',
    description:
      'Buys the latest volume-weighted price for one trading pair from the seller gateway and pays for it in tUSD8 ' +
      'from the budget the owner opened. Each call spends money. The contract refuses a payment above the ' +
      'per-request cap, beyond the budget, after the expiry or after the owner revoked.',
    inputSchema: { symbol: z.string().regex(/^[A-Za-z0-9-]{3,20}$/).describe('Trading pair, for example BTCUSD') },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
  },
  async ({ symbol }) => {
    try {
      return { content: [{ type: 'text', text: JSON.stringify(await buyPrice(symbol), null, 2) }] };
    } catch (err) {
      return { isError: true, content: [{ type: 'text', text: err.message }] };
    }
  },
);

await server.connect(new StdioServerTransport());
