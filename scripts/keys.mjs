// Creates .env from .env.example with fresh throwaway testnet keys: deployer, agent and owner.
// If .env already exists, it only fills in keys whose line is still empty.
// It never replaces an existing key and never prints a private key.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { generatePrivateKey, privateKeyToAccount } from 'viem/accounts';

const envUrl = new URL('../.env', import.meta.url);
const fresh = !existsSync(envUrl);
let env = readFileSync(fresh ? new URL('../.env.example', import.meta.url) : envUrl, 'utf8');

const value = (name) => env.match(new RegExp(`^${name}=(.*)$`, 'm'))?.[1] ?? null;
function fill(name, make) {
  const current = value(name);
  if (current) return current;
  const made = make();
  // a line missing from an older .env is appended; an empty line is filled in place
  env = current === null ? `${env.trimEnd()}\n${name}=${made}\n` : env.replace(new RegExp(`^${name}=$`, 'm'), `${name}=${made}`);
  return made;
}

const address = (key) => privateKeyToAccount(key).address;
const deployer = address(fill('DEPLOYER_PRIVATE_KEY', generatePrivateKey));
const agent = address(fill('AGENT_PRIVATE_KEY', generatePrivateKey));
const owner = address(fill('OWNER_PRIVATE_KEY', generatePrivateKey));
fill('SELLER_ADDRESS', () => deployer);
fill('OWNER_ADDRESS', () => owner);

writeFileSync(envUrl, env, { mode: 0o600 });
console.log(`${fresh ? 'Created' : 'Updated'} .env (readable only by you).
Deployer and seller address: ${deployer}
Agent address:               ${agent}
Owner address:               ${owner}
Claim test tokens for the deployer address (Discord: /faucet with that address), then run: npm run fund`);
