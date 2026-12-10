// Seller gateway: answers a price request with HTTP 402 and a request id, then serves the data
// once the AgentBudget contract shows that id as paid to this seller.
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { randomBytes } from 'node:crypto';
import { createPublicClient, http as rpcTransport, isAddress, parseAbi } from 'viem';
import { budgetAbi } from '../abi.mjs';
import { demo, demoRefusal, runDemo } from './demo.mjs';

const env = process.env;
const cfg = {
  rpcUrl: env.RPC_URL ?? 'https://rpc-test.qday.info',
  chainId: Number(env.CHAIN_ID ?? 44005),
  explorer: env.EXPLORER_URL ?? 'https://explorer-test.qday.info',
  contract: env.BUDGET_ADDRESS,
  token: env.TOKEN_ADDRESS,
  tokenSymbol: env.TOKEN_SYMBOL ?? 'tUSD8',
  tokenDecimals: Number(env.TOKEN_DECIMALS ?? 6),
  seller: env.SELLER_ADDRESS,
  priceAtomic: env.PRICE_ATOMIC ?? '2000', // 0.002 with 6 decimals
  // ERC-8004 Confirmation of Payee: the seller's identity, so a payer can check who it is about to fund
  identityRegistry: env.IDENTITY_REGISTRY,
  sellerAgentId: env.SELLER_AGENT_ID,
  // public addresses of the wallet-free demo, when it is switched on
  demoOwner: demo?.owner,
  demoAgent: demo?.agent,
};
for (const key of ['contract', 'token', 'seller']) {
  if (!isAddress(cfg[key] ?? '')) throw new Error(`Set ${key} address in the environment (see .env.example)`);
}
const PRICE = BigInt(cfg.priceAtomic);
const CHALLENGE_TTL_MS = 10 * 60 * 1000;
const MAX_PENDING = 10_000;

const chain = createPublicClient({ transport: rpcTransport(cfg.rpcUrl) });
const abi = parseAbi(budgetAbi);

// shortcut: challenges live in memory, so a restart drops unredeemed paid requests; move to a store before real traffic
const pending = new Map(); // requestId -> { symbol, expiresAt }

function challenge(symbol) {
  const now = Date.now();
  for (const [id, p] of pending) if (p.expiresAt < now || pending.size >= MAX_PENDING) pending.delete(id);
  const requestId = '0x' + randomBytes(32).toString('hex');
  pending.set(requestId, { symbol, expiresAt: now + CHALLENGE_TTL_MS });
  return {
    error: 'payment_required',
    message: `Pay ${cfg.priceAtomic} atomic ${cfg.tokenSymbol} through AgentBudget.pay, then repeat the request with the X-Payment-Request header.`,
    accepts: {
      scheme: 'agent-budget',
      chainId: cfg.chainId,
      contract: cfg.contract,
      token: cfg.token,
      seller: cfg.seller,
      ...(cfg.sellerAgentId && { identityRegistry: cfg.identityRegistry, sellerAgentId: cfg.sellerAgentId }),
      amount: cfg.priceAtomic,
      requestId,
      expiresInSeconds: CHALLENGE_TTL_MS / 1000,
    },
  };
}

async function fetchPrice(symbol) {
  if (env.BLOCKSIZE_API_KEY) {
    const res = await fetch(`${env.BLOCKSIZE_BASE_URL ?? 'https://data.blocksize.capital/marketdata/v1'}/api`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-api-key': env.BLOCKSIZE_API_KEY },
      body: JSON.stringify({ jsonrpc: '2.0', id: '1', method: 'vwap_latest', params: { ticker: symbol } }),
      signal: AbortSignal.timeout(10_000),
    }).catch((err) => new Response('{}', { status: 599, statusText: err.message }));
    const body = await res.json().catch(() => ({}));
    const row = [body.result?.vwap ?? body.result].flat()[0];
    if (res.ok && !body.error && row) return { live_data: true, source: 'blocksize', symbol, ...row };
    // The buyer has already paid: a labelled sample beats an error. The log says why.
    console.error('live price failed, serving the sample', res.status, body.error?.message ?? '');
  }
  // No key configured: serve Blocksize's public sample so anyone can run the flow. Values are synthetic.
  const res = await fetch(
    `https://mcp.blocksize.info/v1/samples/market-data?service=vwap&symbol=${encodeURIComponent(symbol)}`,
    { signal: AbortSignal.timeout(10_000) },
  );
  if (!res.ok) throw new Error(`upstream ${res.status}`);
  const body = await res.json();
  return { ...body.example_response?.data, pair: symbol, timestamp: new Date().toISOString(), source: 'blocksize-sample', live_data: false, values_are_synthetic: true };
}

function send(res, status, body, headers = {}) {
  const text = typeof body === 'string' ? body : JSON.stringify(body);
  res.writeHead(status, { 'content-type': typeof body === 'string' ? 'text/plain' : 'application/json', ...headers });
  res.end(text);
}

const STATIC = {
  '/': ['web/index.html', 'text/html; charset=utf-8'],
  '/abi.mjs': ['abi.mjs', 'text/javascript; charset=utf-8'],
};

const port = Number(env.PORT ?? 8402);
const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://localhost');
    if (req.method === 'POST' && url.pathname === '/demo/run' && demo) {
      const refusal = demoRefusal();
      if (refusal) return send(res, 429, { error: 'demo_unavailable', message: refusal });
      res.on('error', () => {}); // a visitor who leaves mid-run must not stop it before the revoke
      res.writeHead(200, { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store', 'x-accel-buffering': 'no' });
      await runDemo((line) => res.write(`${line}\n`), `http://127.0.0.1:${port}`);
      return res.end();
    }
    if (req.method !== 'GET') return send(res, 405, { error: 'method_not_allowed' });

    if (STATIC[url.pathname]) {
      const [file, type] = STATIC[url.pathname];
      return send(res, 200, await readFile(new URL(`../${file}`, import.meta.url), 'utf8'), { 'content-type': type });
    }
    if (url.pathname === '/healthz') return send(res, 200, { status: 'ok' });
    if (url.pathname === '/config') return send(res, 200, cfg);

    const match = url.pathname.match(/^\/v1\/vwap\/([A-Za-z0-9-]{3,20})$/);
    if (!match) return send(res, 404, { error: 'not_found' });
    const symbol = match[1].toUpperCase();

    const requestId = req.headers['x-payment-request'];
    const claim = typeof requestId === 'string' ? pending.get(requestId) : undefined;
    if (!claim || claim.expiresAt < Date.now() || claim.symbol !== symbol) {
      return send(res, 402, challenge(symbol));
    }

    const amount = await chain.readContract({
      address: cfg.contract, abi, functionName: 'paid', args: [cfg.seller, requestId],
    });
    if (amount < PRICE) {
      return send(res, 402, { error: 'not_paid_yet', message: 'No on-chain receipt for this request id yet.', requestId });
    }

    pending.delete(requestId); // one answer per payment
    let data;
    try {
      data = await fetchPrice(symbol);
    } catch (err) {
      pending.set(requestId, claim); // the buyer paid; let them retry
      console.error('upstream failed', err.message);
      return send(res, 502, { error: 'upstream_unavailable', message: 'Paid, but the data source did not answer. Retry with the same header.' });
    }
    return send(res, 200, {
      status: 'ok',
      data,
      receipt: { requestId, amount: amount.toString(), token: cfg.token, contract: cfg.contract, chainId: cfg.chainId },
    });
  } catch (err) {
    console.error(err);
    send(res, 500, { error: 'internal_error' });
  }
});

server.listen(port, () => console.log(`gateway on :${port}, seller ${cfg.seller}, contract ${cfg.contract}`));
