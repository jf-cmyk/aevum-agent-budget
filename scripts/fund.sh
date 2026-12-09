#!/usr/bin/env bash
# Share out the one faucet claim. The Discord faucet pays one address once (1 tQDAY + 5 tUSD8),
# so the deployer receives it and passes on what the other roles need.
#   fund.sh          gas for the agent
#   fund.sh owner    gas and 4 tUSD8 for the budget owner's wallet (address read from the clipboard)
set -euo pipefail
cd "$(dirname "$0")/.."
ENV_FILE=${ENV_FILE:-.env}
[ -f "$ENV_FILE" ] || { echo "No $ENV_FILE yet. Run 'npm run keys' first."; exit 1; }
set -a; . "$ENV_FILE"; set +a

send() { npx cast send "$@" --rpc-url "$RPC_URL" --private-key "$DEPLOYER_PRIVATE_KEY" --legacy >/dev/null; }
gas_of() { npx cast balance "$1" --rpc-url "$RPC_URL"; }
lower() { echo "$1" | tr '[:upper:]' '[:lower:]'; }

DEPLOYER=$(npx cast wallet address --private-key "$DEPLOYER_PRIVATE_KEY")
AGENT=$(npx cast wallet address --private-key "$AGENT_PRIVATE_KEY")
[ "$(gas_of "$DEPLOYER")" != 0 ] || { echo "The deployer $DEPLOYER has no tQDAY yet. Claim from the faucet for that address first."; exit 1; }

if [ "${1:-}" = owner ]; then
  OWNER=${2:-$(pbpaste | tr -d '[:space:]')}
  [[ "$OWNER" =~ ^0x[0-9a-fA-F]{40}$ ]] || { echo "The clipboard does not hold a wallet address. Copy your wallet's address, then run this again."; exit 1; }
  for taken in "$DEPLOYER" "$AGENT"; do
    [ "$(lower "$OWNER")" != "$(lower "$taken")" ] || { echo "$OWNER is the deployer or agent address. Copy your own wallet's address instead."; exit 1; }
  done
  send "$OWNER" --value 0.3ether
  send "$TOKEN_ADDRESS" "transfer(address,uint256)" "$OWNER" 4000000
  sed -i.bak "s|^OWNER_ADDRESS=.*|OWNER_ADDRESS=$OWNER|" "$ENV_FILE" && rm -f "$ENV_FILE.bak"
  echo "Sent 0.3 tQDAY and 4 tUSD8 to $OWNER and saved it as OWNER_ADDRESS."
else
  # 0.1 tQDAY pays for hundreds of payments; skip if the agent already has that much
  if [ "$(gas_of "$AGENT")" -ge 100000000000000000 ] 2>/dev/null; then
    echo "Agent $AGENT already has gas."
  else
    send "$AGENT" --value 0.2ether
    echo "Sent 0.2 tQDAY to the agent $AGENT."
  fi
fi
