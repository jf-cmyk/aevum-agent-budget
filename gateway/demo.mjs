// Wallet-free demo: the server runs the whole flow on-chain with a demo owner and a demo agent, so a
// visitor can watch it without a wallet. It reuses the same commands a person would run (owner.mjs and
// buy.mjs). Enabled only with DEMO_RUN=1 and both demo keys, which must be throwaway testnet keys.
import { execFile } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { createPublicClient, http, parseAbi } from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import { budgetAbi } from '../abi.mjs';

const env = process.env;
const run = promisify(execFile);
const root = fileURLToPath(new URL('..', import.meta.url));
const COOLDOWN_MS = 60_000;
const MAX_RUNS_PER_DAY = 150; // each run costs the demo keys a little gas and 0.002 tUSD8

export const demo = env.DEMO_RUN === '1' && env.OWNER_PRIVATE_KEY && env.AGENT_PRIVATE_KEY
  ? { owner: privateKeyToAccount(env.OWNER_PRIVATE_KEY).address, agent: privateKeyToAccount(env.AGENT_PRIVATE_KEY).address }
  : null;

let busy = false, lastEnd = 0, day = '', runsToday = 0;

// Returns why a run cannot start now, or null when it can.
export function demoRefusal() {
  const today = new Date().toISOString().slice(0, 10);
  if (day !== today) { day = today; runsToday = 0; }
  if (busy) return 'A demo run is in progress. Its payments appear under Activity as they land.';
  const wait = Math.ceil((lastEnd + COOLDOWN_MS - Date.now()) / 1000);
  if (wait > 0) return `A demo run just finished. Try again in ${wait} seconds; its payments are under Activity.`;
  if (runsToday >= MAX_RUNS_PER_DAY) return 'The demo has reached its daily limit of runs. Activity still shows every earlier run.';
  return null;
}

export async function runDemo(say, gatewayUrl) {
  busy = true;
  runsToday++;
  const childEnv = { ...env, GATEWAY_URL: gatewayUrl, OWNER_ADDRESS: demo.owner };
  const step = async (title, script, args = [], extraEnv = {}) => {
    say(`\n${title}`);
    try {
      const { stdout } = await run(process.execPath, [script, ...args], { cwd: root, env: { ...childEnv, ...extraEnv }, timeout: 90_000 });
      say(stdout.trim());
      return true;
    } catch (err) {
      if (err.stdout?.trim()) say(err.stdout.trim());
      say(err.stderr?.trim() || 'The step did not finish in time.');
      return false;
    }
  };
  try {
    const opened = await step('1. The owner opens a budget: 0.02 tUSD8, at most 0.005 per request, valid for one hour', 'scripts/owner.mjs', ['open', '0.02', '0.005', '1']);
    if (!opened) return say('\nThe demo stopped here: the budget could not be opened.');
    await step('2. The agent asks for a Bitcoin price, gets a 402, pays 0.002 tUSD8 from the budget and receives the data', 'agent/buy.mjs', ['BTCUSD']);
    say('\n3. A hijacked agent key tries to take 0.01 tUSD8 in one payment, twice the per-request cap');
    say(await tryToPay(10_000n));
    say('pay() has no recipient field, so the key cannot send money to anyone but the seller the owner chose.');
    await step('4. A seller price above the agent\'s own ceiling', 'agent/buy.mjs', ['BTCUSD'], { AGENT_MAX_PRICE_ATOMIC: '1000' });
    await step('5. The owner revokes; the unspent balance comes back in the same transaction', 'scripts/owner.mjs', ['revoke']);
    await step('6. The agent tries to buy again after the revoke', 'agent/buy.mjs', ['BTCUSD']);
    say('\nDone. Every transaction above is on the Aevum testnet and listed under Activity.');
  } finally {
    busy = false;
    lastEnd = Date.now();
  }
}

// What the contract answers when the agent key asks for `amount`. A simulation, so nothing is sent.
async function tryToPay(amount) {
  const reader = createPublicClient({ transport: http(env.RPC_URL ?? 'https://rpc-test.qday.info') });
  try {
    await reader.simulateContract({
      address: env.BUDGET_ADDRESS, abi: parseAbi(budgetAbi), functionName: 'pay',
      args: [demo.owner, '0x' + randomBytes(32).toString('hex'), amount], account: demo.agent,
    });
    return 'Unexpected: the contract would have accepted this payment.';
  } catch (err) {
    const name = err.walk?.((e) => e.data?.errorName)?.data?.errorName;
    return `Refused by the contract: ${name ?? err.shortMessage ?? err.message}`;
  }
}
