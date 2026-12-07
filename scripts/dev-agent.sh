#!/usr/bin/env bash
# Buy one price as the agent against the local demo started by `npm run dev`.
# The key below is anvil's public development key #1; it is worthless outside a local chain.
set -euo pipefail
cd "$(dirname "$0")/.."
export RPC_URL=http://127.0.0.1:18545 CHAIN_ID=31337 GATEWAY_URL=http://127.0.0.1:18402 EXPLORER_URL=http://explorer.invalid
export OWNER_ADDRESS=0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266
export AGENT_PRIVATE_KEY=0x59c6995e998f97a5a0044966f0945389dc9e86dae88c7a8412f4603b6b78690d
export BUDGET_ADDRESS=$(curl -sf "$GATEWAY_URL/config" | node -e 'process.stdin.on("data",d=>console.log(JSON.parse(d).contract))')
exec node agent/buy.mjs "${1:-BTCUSD}"
