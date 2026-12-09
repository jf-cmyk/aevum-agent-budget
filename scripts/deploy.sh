#!/usr/bin/env bash
# Deploy AgentBudget with the settings in .env, verify it on the explorer, and record the address.
set -euo pipefail
cd "$(dirname "$0")/.."
ENV_FILE=${ENV_FILE:-.env}
[ -f "$ENV_FILE" ] || { echo "No $ENV_FILE yet. Run 'npm run keys' first, fund the two addresses it prints, then deploy."; exit 1; }
set -a; . "$ENV_FILE"; set +a
: "${RPC_URL:?set RPC_URL in $ENV_FILE}" "${TOKEN_ADDRESS:?set TOKEN_ADDRESS in $ENV_FILE}" "${DEPLOYER_PRIVATE_KEY:?run npm run keys first}"
if [ -n "${BUDGET_ADDRESS:-}" ]; then
  echo "BUDGET_ADDRESS is already set to $BUDGET_ADDRESS in $ENV_FILE. Clear it to deploy a new copy."
  exit 1
fi

OUT=$(npx forge create src/AgentBudget.sol:AgentBudget --rpc-url "$RPC_URL" --private-key "$DEPLOYER_PRIVATE_KEY" \
  --broadcast --legacy --constructor-args "$TOKEN_ADDRESS")
ADDR=$(echo "$OUT" | awk '/Deployed to:/{print $3}')
TX=$(echo "$OUT" | awk '/Transaction hash:/{print $3}')
[ -n "$ADDR" ] || { echo "$OUT"; echo "Deployment failed."; exit 1; }

sed -i.bak "s|^BUDGET_ADDRESS=.*|BUDGET_ADDRESS=$ADDR|" "$ENV_FILE" && rm -f "$ENV_FILE.bak"
echo "Deployed AgentBudget at $ADDR"
echo "Explorer: ${EXPLORER_URL:-}/address/$ADDR"
echo "Deploy tx: ${EXPLORER_URL:-}/tx/$TX"

if [ -n "${EXPLORER_URL:-}" ]; then
  npx forge verify-contract "$ADDR" src/AgentBudget.sol:AgentBudget --rpc-url "$RPC_URL" \
    --verifier blockscout --verifier-url "$EXPLORER_URL/api/" \
    --constructor-args "$(npx cast abi-encode 'constructor(address)' "$TOKEN_ADDRESS")" --watch \
    || echo "Source verification did not complete (the Aevum explorer's verifier has been down). The contract is deployed; link the exact commit in the README instead."
fi
