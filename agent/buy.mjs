// The agent: asks the gateway for a price, pays the 402 from the owner's budget, and fetches the data.
// It trusts only its own configuration for where money goes. From the seller's 402 it takes just the
// request id and the amount, and it refuses an amount above its own limit.
import { createPublicClient, createWalletClient, http, parseAbi } from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import { budgetAbi } from '../abi.mjs';

const env = process.env;
const need = (name) => env[name] || (console.error(`Missing ${name} (see .env.example)`), process.exit(2));

const symbol = process.argv[2] ?? 'BTCUSD';
const gateway = env.GATEWAY_URL ?? 'http://localhost:8402';
const explorer = env.EXPLORER_URL ?? 'https://explorer-test.qday.info';
const chainId = Number(env.CHAIN_ID ?? 44005);
const contract = need('BUDGET_ADDRESS');
const owner = need('OWNER_ADDRESS');
const maxPrice = BigInt(env.AGENT_MAX_PRICE_ATOMIC ?? '5000');
const account = privateKeyToAccount(need('AGENT_PRIVATE_KEY'));

const rpcUrl = env.RPC_URL ?? 'https://rpc-test.qday.info';
const chain = { id: chainId, name: 'chain', nativeCurrency: { name: 'gas', symbol: 'GAS', decimals: 18 }, rpcUrls: { default: { http: [rpcUrl] } } };
const reader = createPublicClient({ chain, transport: http(rpcUrl) });
const wallet = createWalletClient({ account, chain, transport: http(rpcUrl) });
const abi = parseAbi(budgetAbi);
const url = `${gateway}/v1/vwap/${symbol}`;

const first = await fetch(url);
if (first.status !== 402) {
  console.error(`Expected 402 from the gateway, got ${first.status}`);
  process.exit(1);
}
const { accepts } = await first.json();
const amount = BigInt(accepts.amount);

if (accepts.chainId !== chainId || accepts.contract.toLowerCase() !== contract.toLowerCase()) {
  console.error('Refusing: the seller asked for payment on a chain or contract this agent is not configured for.');
  process.exit(1);
}
if (amount > maxPrice) {
  console.error(`Refusing: price ${amount} is above this agent's limit of ${maxPrice}.`);
  process.exit(1);
}

console.log(`402 received: ${amount} atomic units for ${symbol}, request ${accepts.requestId}`);
let hash;
try {
  hash = await wallet.writeContract({ address: contract, abi, functionName: 'pay', args: [owner, accepts.requestId, amount], type: 'legacy' }); // Aevum scripts use type-0 transactions
} catch (err) {
  const reasons = {
    Expired: 'the budget was revoked, has expired, or was never opened',
    OverCap: 'the price is above the per-request cap the owner set',
    InsufficientBudget: 'not enough is left in the budget',
    AlreadyPaid: 'this request was already paid',
  };
  const name = err.walk?.((e) => e.data?.errorName)?.data?.errorName;
  console.error(`Payment refused by the budget contract: ${reasons[name] ?? err.shortMessage ?? err.message}`);
  process.exit(1);
}
const receipt = await reader.waitForTransactionReceipt({ hash });
if (receipt.status !== 'success') {
  console.error(`Payment transaction failed: ${explorer}/tx/${hash}`);
  process.exit(1);
}
console.log(`paid: ${explorer}/tx/${hash}`);

// The gateway reads the receipt from its own node, which can lag a block behind ours.
let paidRes;
for (let attempt = 0; attempt < 5; attempt++) {
  paidRes = await fetch(url, { headers: { 'x-payment-request': accepts.requestId } });
  if (paidRes.status !== 402) break;
  await new Promise((r) => setTimeout(r, 1500));
}
const body = await paidRes.json();
if (!paidRes.ok) {
  console.error(`Gateway answered ${paidRes.status}:`, body);
  process.exit(1);
}
console.log(JSON.stringify(body, null, 2));
