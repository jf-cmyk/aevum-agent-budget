// The budget owner's actions from a terminal, for anyone without a browser wallet.
//   owner.mjs status
//   owner.mjs open [deposit] [maxPerRequest] [hours]     defaults: 1  0.005  24
//   owner.mjs revoke
import { createPublicClient, createWalletClient, formatUnits, http, parseAbi, parseUnits } from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import { budgetAbi, erc20Abi } from '../abi.mjs';

const env = process.env;
const need = (name) => env[name] || (console.error(`Missing ${name} (see .env.example)`), process.exit(2));

const [command = 'status', ...args] = process.argv.slice(2);
const rpcUrl = env.RPC_URL ?? 'https://rpc-test.qday.info';
const explorer = env.EXPLORER_URL ?? 'https://explorer-test.qday.info';
const decimals = Number(env.TOKEN_DECIMALS ?? 6);
const symbol = env.TOKEN_SYMBOL ?? 'tUSD8';
const contract = need('BUDGET_ADDRESS');
const token = need('TOKEN_ADDRESS');
const seller = need('SELLER_ADDRESS');
const owner = privateKeyToAccount(need('OWNER_PRIVATE_KEY'));
const agent = privateKeyToAccount(need('AGENT_PRIVATE_KEY')).address;

const chain = { id: Number(env.CHAIN_ID ?? 44005), name: 'chain', nativeCurrency: { name: 'gas', symbol: 'GAS', decimals: 18 }, rpcUrls: { default: { http: [rpcUrl] } } };
const reader = createPublicClient({ chain, transport: http(rpcUrl), pollingInterval: 1_000 });
const wallet = createWalletClient({ account: owner, chain, transport: http(rpcUrl) });
const abi = parseAbi(budgetAbi);
const tokenAbi = parseAbi(erc20Abi);
const fmt = (v) => `${formatUnits(v, decimals)} ${symbol}`;

async function tx(label, request) {
  let hash;
  try {
    hash = await wallet.writeContract({ ...request, type: 'legacy' }); // Aevum scripts use type-0 transactions
  } catch (err) {
    console.error(`${label} was refused: ${err.shortMessage ?? err.message}`);
    process.exit(1);
  }
  const receipt = await reader.waitForTransactionReceipt({ hash });
  if (receipt.status !== 'success') {
    console.error(`${label} failed on-chain: ${explorer}/tx/${hash}`);
    process.exit(1);
  }
  console.log(`${label}: ${explorer}/tx/${hash}`);
}

async function status() {
  const [paysOnly, balance, maxPerCall, expiry] = await reader.readContract({ address: contract, abi, functionName: 'sessions', args: [owner.address, agent] });
  const wallet$ = await reader.readContract({ address: token, abi: tokenAbi, functionName: 'balanceOf', args: [owner.address] });
  console.log(`owner ${owner.address} holds ${fmt(wallet$)}`);
  if (expiry === 0n) return console.log(`budget for agent ${agent}: none`);
  const state = Number(expiry) > Date.now() / 1000 ? 'active' : 'expired';
  console.log(`budget for agent ${agent}: ${state}
  left to spend:    ${fmt(balance)}
  most per request: ${fmt(maxPerCall)}
  stops working:    ${new Date(Number(expiry) * 1000).toISOString()}
  can only pay:     ${paysOnly}`);
}

if (command === 'open') {
  const deposit = parseUnits(args[0] ?? '1', decimals);
  const cap = parseUnits(args[1] ?? '0.005', decimals);
  const hours = Number(args[2] ?? 24);
  if (!(hours > 0)) (console.error('Hours must be a positive number.'), process.exit(2));
  const held = await reader.readContract({ address: token, abi: tokenAbi, functionName: 'balanceOf', args: [owner.address] });
  if (held < deposit) (console.error(`The owner holds ${fmt(held)}, less than the ${fmt(deposit)} deposit.`), process.exit(1));
  const allowance = await reader.readContract({ address: token, abi: tokenAbi, functionName: 'allowance', args: [owner.address, contract] });
  // approve exactly the deposit, never an unlimited allowance
  if (allowance < deposit) await tx('approve', { address: token, abi: tokenAbi, functionName: 'approve', args: [contract, deposit] });
  const expiry = BigInt(Math.floor(Date.now() / 1000 + hours * 3600));
  await tx('open budget', { address: contract, abi, functionName: 'open', args: [agent, seller, deposit, cap, expiry] });
} else if (command === 'revoke') {
  await tx('revoke', { address: contract, abi, functionName: 'revoke', args: [agent] });
} else if (command !== 'status') {
  console.error('Use: status | open [deposit] [maxPerRequest] [hours] | revoke');
  process.exit(2);
}
await status();
