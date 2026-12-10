// Self-check for the MCP server: start it over stdio like an assistant would, list its tools and call
// buy_price. `mcp-check.mjs refused` expects the purchase to be refused instead. Used by scripts/e2e.sh.
import assert from 'node:assert/strict';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';

const client = new Client({ name: 'mcp-check', version: '0.1.0' });
await client.connect(new StdioClientTransport({ command: process.execPath, args: ['mcp/server.mjs'], env: process.env }));

const { tools } = await client.listTools();
assert.deepEqual(tools.map((t) => t.name), ['buy_price']);

const bad = await client.callTool({ name: 'buy_price', arguments: { symbol: '../config' } });
assert.equal(bad.isError, true, 'a symbol that is not a trading pair must be rejected');

const res = await client.callTool({ name: 'buy_price', arguments: { symbol: 'BTCUSD' } });
const text = res.content[0].text;
if (process.argv[2] === 'refused') {
  assert.equal(res.isError, true, `expected a refusal, got: ${text}`);
  assert.match(text, /refused|Refusing/);
} else {
  assert.ok(!res.isError, text);
  const body = JSON.parse(text);
  assert.equal(body.status, 'ok');
  assert.match(body.payment, /\/tx\/0x[0-9a-f]{64}$/);
  console.log(`price ${body.data?.price ?? '(sample)'} from ${body.data?.source}, paid: ${body.payment}`);
}
await client.close();
console.log(`mcp check ok (${process.argv[2] ?? 'paid'})`);
