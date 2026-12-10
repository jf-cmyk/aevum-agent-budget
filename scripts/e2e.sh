#!/usr/bin/env bash
# End-to-end check on a local chain: deploy, open a budget, let the agent buy one price,
# then prove the caps and the revoke hold. Uses anvil's public development keys only.
# `e2e.sh serve` stops after setup and keeps the chain and gateway running for the web page.
set -euo pipefail
cd "$(dirname "$0")/.."

RPC=http://127.0.0.1:18545
PORT=18402
K_OWNER=0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80
K_AGENT=0x59c6995e998f97a5a0044966f0945389dc9e86dae88c7a8412f4603b6b78690d
OWNER=0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266
AGENT=0x70997970C51812dc3A010C7d01b50e0d17dc79C8
SELLER=0x3C44CdDdB6a900fa2b585dd299e03d12FA4293BC

npx anvil --port 18545 --silent &
ANVIL=$!
GW=
# npx wraps the real binary, so stop anvil by its command line as well
trap 'kill $ANVIL $GW 2>/dev/null || true; pkill -f "[a]nvil --port 18545" 2>/dev/null || true' EXIT

fail() { echo "E2E FAILED: $1"; exit 1; }
wait_for() { for _ in $(seq 1 60); do "$@" >/dev/null 2>&1 && return 0; sleep 0.3; done; fail "timed out waiting for: $*"; }
# --constructor-args takes every word after it, so it has to come last
deploy() { local c=$1; shift; npx forge create "$c" --rpc-url $RPC --private-key $K_OWNER --broadcast "$@" | awk '/Deployed to:/{print $3}'; }
send() { npx cast send "$@" --rpc-url $RPC --private-key $K_OWNER >/dev/null; }
bal() { npx cast call "$TOKEN" "balanceOf(address)(uint256)" "$1" --rpc-url $RPC | awk '{print $1}'; }

wait_for npx cast chain-id --rpc-url $RPC
TOKEN=$(deploy test/MockUSD.sol:MockUSD)
BUDGET=$(deploy src/AgentBudget.sol:AgentBudget --constructor-args "$TOKEN")
[ -n "$TOKEN" ] && [ -n "$BUDGET" ] || fail "deployment failed"
echo "token $TOKEN, budget $BUDGET"

send "$TOKEN" "mint(address,uint256)" $OWNER 1000000

export RPC_URL=$RPC CHAIN_ID=31337 BUDGET_ADDRESS=$BUDGET TOKEN_ADDRESS=$TOKEN SELLER_ADDRESS=$SELLER
export OWNER_ADDRESS=$OWNER OWNER_PRIVATE_KEY=$K_OWNER AGENT_PRIVATE_KEY=$K_AGENT
export GATEWAY_URL=http://127.0.0.1:$PORT EXPLORER_URL=http://explorer.invalid
node scripts/owner.mjs open 1 0.005 1 | grep -q "left to spend:    1 " || fail "owner could not open the budget"
node scripts/owner.mjs open 5 >/dev/null 2>&1 && fail "owner opened a budget larger than the wallet balance"
DEMO_RUN=1 PORT=$PORT node gateway/server.mjs &
GW=$!
wait_for curl -sf "$GATEWAY_URL/healthz"

if [ "${1:-}" = serve ]; then
  echo "Local demo ready: $GATEWAY_URL  (owner $OWNER, agent $AGENT)"
  echo "Buy a price as the agent with:  npm run dev:agent"
  wait $GW
fi

echo "--- 1. agent buys one price"
OUT=$(node agent/buy.mjs BTCUSD)
echo "$OUT" | grep -q '"status": "ok"' || fail "agent did not get data: $OUT"
[ "$(bal $SELLER)" = 2000 ] || fail "seller should hold 2000, has $(bal $SELLER)"

echo "--- 1b. an assistant buys one price through the MCP tool"
node scripts/mcp-check.mjs || fail "MCP tool did not buy a price"
[ "$(bal $SELLER)" = 4000 ] || fail "seller should hold 4000 after the MCP purchase, has $(bal $SELLER)"

echo "--- 1c. confirmation of payee: the agent pays the registered seller and refuses any other identity"
ID=$(deploy test/MockIdentity.sol:MockIdentity)
send "$ID" "set(uint256,address)" 7 $SELLER
send "$ID" "set(uint256,address)" 8 $OWNER
OUT=$(IDENTITY_REGISTRY=$ID SELLER_AGENT_ID=7 node agent/buy.mjs BTCUSD)
echo "$OUT" | grep -q "payee confirmed" || fail "agent did not confirm the registered payee: $OUT"
IDENTITY_REGISTRY=$ID SELLER_AGENT_ID=8 node agent/buy.mjs BTCUSD >/dev/null 2>&1 && fail "agent paid a seller that is not the registered wallet"
[ "$(bal $SELLER)" = 6000 ] || fail "seller should hold 6000 after the confirmed purchase, has $(bal $SELLER)"

echo "--- 2. a made-up payment header gets 402, not data"
CODE=$(curl -s -o /dev/null -w '%{http_code}' -H "x-payment-request: 0x$(printf 'ab%.0s' {1..32})" "$GATEWAY_URL/v1/vwap/BTCUSD")
[ "$CODE" = 402 ] || fail "expected 402 for unknown request id, got $CODE"

echo "--- 3. agent refuses a price above its own limit"
AGENT_MAX_PRICE_ATOMIC=1000 node agent/buy.mjs BTCUSD >/dev/null 2>&1 && fail "agent paid above its limit"
[ "$(bal $SELLER)" = 6000 ] || fail "seller balance moved after a refused purchase"

echo "--- 4. owner revokes: refund arrives and the agent is stopped"
node scripts/owner.mjs revoke | grep -q "budget for agent .*: none" || fail "revoke did not clear the budget"
[ "$(bal $OWNER)" = 994000 ] || fail "owner should have 994000 back, has $(bal $OWNER)"
node agent/buy.mjs BTCUSD >/dev/null 2>&1 && fail "agent paid after revoke"
node scripts/mcp-check.mjs refused || fail "MCP tool was not refused after revoke"
[ "$(bal $SELLER)" = 6000 ] || fail "seller was paid after revoke"

echo "--- 5. the wallet-free demo run: opens, pays, is refused twice, revokes, is refused again"
OUT=$(curl -s -X POST "$GATEWAY_URL/demo/run")
echo "$OUT" | grep -q '"status": "ok"' || fail "demo run did not buy a price: $OUT"
echo "$OUT" | grep -q "Refused by the contract: OverCap" || fail "demo run did not show the cap refusal"
echo "$OUT" | grep -q "Payment refused by the budget contract" || fail "demo run did not show the refusal after revoke"
[ "$(bal $SELLER)" = 8000 ] || fail "seller should hold 8000 after the demo run, has $(bal $SELLER)"
[ "$(bal $OWNER)" = 992000 ] || fail "owner should hold 992000 after the demo run, has $(bal $OWNER)"
[ "$(curl -s -o /dev/null -w '%{http_code}' -X POST "$GATEWAY_URL/demo/run")" = 429 ] || fail "a second demo run right away should be refused"

echo "E2E OK"
