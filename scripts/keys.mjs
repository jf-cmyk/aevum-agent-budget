// Creates .env from .env.example with two fresh throwaway testnet keys.
// Never overwrites an existing .env and never prints a private key.
import { readFileSync, writeFileSync } from 'node:fs';
import { generatePrivateKey, privateKeyToAccount } from 'viem/accounts';

const deployerKey = generatePrivateKey();
const agentKey = generatePrivateKey();
const deployer = privateKeyToAccount(deployerKey).address;
const agent = privateKeyToAccount(agentKey).address;

const env = readFileSync(new URL('../.env.example', import.meta.url), 'utf8')
  .replace(/^DEPLOYER_PRIVATE_KEY=$/m, `DEPLOYER_PRIVATE_KEY=${deployerKey}`)
  .replace(/^AGENT_PRIVATE_KEY=$/m, `AGENT_PRIVATE_KEY=${agentKey}`)
  .replace(/^SELLER_ADDRESS=$/m, `SELLER_ADDRESS=${deployer}`);

try {
  writeFileSync(new URL('../.env', import.meta.url), env, { mode: 0o600, flag: 'wx' });
} catch (err) {
  if (err.code === 'EEXIST') {
    console.error('.env already exists. Nothing was changed.');
    process.exit(1);
  }
  throw err;
}
console.log(`Created .env (readable only by you).
Deployer and seller address: ${deployer}
Agent address:               ${agent}
Claim test tokens for the deployer address (Discord: /faucet with that address), then run: npm run fund`);
