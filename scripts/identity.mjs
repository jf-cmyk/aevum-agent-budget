// Registers the seller in the ERC-8004 identity registry, so payers can confirm who they fund.
//   identity.mjs register <registration file URL>
// Signs with the seller's key (DEPLOYER_PRIVATE_KEY) and prints the agent id for SELLER_AGENT_ID.
import { createPublicClient, createWalletClient, http, parseAbi, parseEventLogs } from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import { identityAbi } from '../abi.mjs';

const env = process.env;
const need = (name) => env[name] || (console.error(`Missing ${name} (see .env.example)`), process.exit(2));
const [command, uri] = process.argv.slice(2);
if (command !== 'register' || !/^https:\/\//.test(uri ?? '')) (console.error('Use: register <https URL of the registration file>'), process.exit(2));

const rpcUrl = env.RPC_URL ?? 'https://rpc-test.qday.info';
const registry = need('IDENTITY_REGISTRY');
const seller = privateKeyToAccount(need('DEPLOYER_PRIVATE_KEY'));
if (seller.address.toLowerCase() !== need('SELLER_ADDRESS').toLowerCase()) (console.error('DEPLOYER_PRIVATE_KEY is not the key of SELLER_ADDRESS.'), process.exit(1));

const chain = { id: Number(env.CHAIN_ID ?? 44005), name: 'chain', nativeCurrency: { name: 'gas', symbol: 'GAS', decimals: 18 }, rpcUrls: { default: { http: [rpcUrl] } } };
const reader = createPublicClient({ chain, transport: http(rpcUrl) });
const wallet = createWalletClient({ account: seller, chain, transport: http(rpcUrl) });
const abi = parseAbi(identityAbi);

const hash = await wallet.writeContract({ address: registry, abi, functionName: 'register', args: [uri], type: 'legacy' });
const receipt = await reader.waitForTransactionReceipt({ hash });
if (receipt.status !== 'success') (console.error(`Registration failed: ${hash}`), process.exit(1));
const minted = parseEventLogs({ abi, logs: receipt.logs, eventName: 'Transfer' }).find((l) => l.args.to.toLowerCase() === seller.address.toLowerCase());
console.log(`registered: ${env.EXPLORER_URL ?? 'https://explorer-test.qday.info'}/tx/${hash}`);
console.log(`SELLER_AGENT_ID=${minted.args.tokenId}`);
