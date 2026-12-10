// The agent: asks the gateway for a price, pays the 402 from the owner's budget, and fetches the data.
// It trusts only its own configuration for where money goes. From the seller's 402 it takes just the
// request id and the amount, and it refuses an amount above its own limit.
// Used two ways: as a command (`npm run agent`) and as the one tool of the MCP server in mcp/server.mjs.
import { fileURLToPath } from 'node:url';
import { createPublicClient, createWalletClient, http, parseAbi, zeroAddress } from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import { budgetAbi, identityAbi } from '../abi.mjs';

const env = process.env;
const need = (name) => {
  if (!env[name]) throw new Error(`Missing ${name} (see .env.example)`);
  return env[name];
};

// Buys one price. Returns the gateway's answer plus the payment link; throws with a plain-language reason.
export async function buyPrice(symbol = 'BTCUSD', log = () => {}) {
  if (!/^[A-Za-z0-9-]{3,20}$/.test(symbol)) throw new Error('The symbol must be 3 to 20 letters, digits or dashes, such as BTCUSD.');
  const gateway = env.GATEWAY_URL ?? 'http://localhost:8402';
  const explorer = env.EXPLORER_URL ?? 'https://explorer-test.qday.info';
  const chainId = Number(env.CHAIN_ID ?? 44005);
  const contract = need('BUDGET_ADDRESS');
  const owner = need('OWNER_ADDRESS');
  const maxPrice = BigInt(env.AGENT_MAX_PRICE_ATOMIC ?? '5000');
  const account = privateKeyToAccount(need('AGENT_PRIVATE_KEY'));

  const rpcUrl = env.RPC_URL ?? 'https://rpc-test.qday.info';
  const chain = { id: chainId, name: 'chain', nativeCurrency: { name: 'gas', symbol: 'GAS', decimals: 18 }, rpcUrls: { default: { http: [rpcUrl] } } };
  const reader = createPublicClient({ chain, transport: http(rpcUrl), pollingInterval: 1_000 });
  const wallet = createWalletClient({ account, chain, transport: http(rpcUrl) });
  const abi = parseAbi(budgetAbi);
  const url = `${gateway}/v1/vwap/${symbol}`;

  const first = await fetch(url);
  if (first.status !== 402) throw new Error(`Expected 402 from the gateway, got ${first.status}`);
  const { accepts } = await first.json();
  const amount = BigInt(accepts.amount);

  if (accepts.chainId !== chainId || accepts.contract.toLowerCase() !== contract.toLowerCase()) {
    throw new Error('Refusing: the seller asked for payment on a chain or contract this agent is not configured for.');
  }
  if (amount > maxPrice) throw new Error(`Refusing: price ${amount} is above this agent's limit of ${maxPrice}.`);

  log(`402 received: ${amount} atomic units for ${symbol}, request ${accepts.requestId}`);

  // Confirmation of Payee (ERC-8004): the seller this budget pays must be the wallet registered for the
  // identity the agent was told to expect. With no budget open, the contract's own refusal says more.
  if (env.IDENTITY_REGISTRY && env.SELLER_AGENT_ID) {
    const [paysOnly] = await reader.readContract({ address: contract, abi, functionName: 'sessions', args: [owner, account.address] });
    const registered = await reader.readContract({ address: env.IDENTITY_REGISTRY, abi: parseAbi(identityAbi), functionName: 'getAgentWallet', args: [BigInt(env.SELLER_AGENT_ID)] });
    if (paysOnly !== zeroAddress) {
      if (registered.toLowerCase() !== paysOnly.toLowerCase()) throw new Error(`Refusing: this budget pays ${paysOnly}, which is not the wallet registered for ERC-8004 agent ${env.SELLER_AGENT_ID}.`);
      log(`payee confirmed: ${paysOnly} is the registered wallet of ERC-8004 agent ${env.SELLER_AGENT_ID}`);
    }
  }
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
    throw new Error(`Payment refused by the budget contract: ${reasons[name] ?? err.shortMessage ?? err.message}`);
  }
  const receipt = await reader.waitForTransactionReceipt({ hash });
  const paymentUrl = `${explorer}/tx/${hash}`;
  if (receipt.status !== 'success') throw new Error(`Payment transaction failed: ${paymentUrl}`);
  log(`paid: ${paymentUrl}`);

  // The gateway reads the receipt from its own node, which can lag a block behind ours.
  let paidRes;
  for (let attempt = 0; attempt < 5; attempt++) {
    paidRes = await fetch(url, { headers: { 'x-payment-request': accepts.requestId } });
    if (paidRes.status !== 402) break;
    await new Promise((r) => setTimeout(r, 1500));
  }
  const body = await paidRes.json();
  if (!paidRes.ok) throw new Error(`Gateway answered ${paidRes.status}: ${JSON.stringify(body)}`);
  return { ...body, payment: paymentUrl };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  try {
    const { payment, ...body } = await buyPrice(process.argv[2], console.log);
    console.log(JSON.stringify(body, null, 2));
  } catch (err) {
    console.error(err.message);
    process.exit(1);
  }
}
