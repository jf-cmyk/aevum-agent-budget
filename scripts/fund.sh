#!/usr/bin/env bash
# Share out the one faucet claim. The Discord faucet pays one address once (1 tQDAY + 5 tUSD8),
# so the deployer receives it and passes on what the other roles need:
# gas for the agent, and gas plus 4 tUSD8 for the budget owner (OWNER_ADDRESS in .env).
#   fund.sh          fund the agent and the owner; safe to run again, it skips what is already funded
#   fund.sh owner    first set OWNER_ADDRESS from the clipboard (for a browser wallet), then fund
set -euo pipefail
cd "$(dirname "$0")/.."
ENV_FILE=${ENV_FILE:-.env}
[ -f "$ENV_FILE" ] || { echo "No $ENV_FILE yet. Run 'npm run keys' first."; exit 1; }
set -a; . "$ENV_FILE"; set +a

send() { npx cast send "$@" --rpc-url "$RPC_URL" --private-key "$DEPLOYER_PRIVATE_KEY" --legacy >/dev/null; }
gas_of() { npx cast balance "$1" --rpc-url "$RPC_URL"; }
usd_of() { npx cast call "$TOKEN_ADDRESS" "balanceOf(address)(uint256)" "$1" --rpc-url "$RPC_URL" | awk '{print $1}'; }
lower() { echo "$1" | tr '[:upper:]' '[:lower:]'; }
# 0.1 tQDAY pays for hundreds of transactions
has_gas() { [ "$(gas_of "$1")" -ge 100000000000000000 ] 2>/dev/null; }

DEPLOYER=$(npx cast wallet address --private-key "$DEPLOYER_PRIVATE_KEY")
AGENT=$(npx cast wallet address --private-key "$AGENT_PRIVATE_KEY")
[ "$(gas_of "$DEPLOYER")" != 0 ] || { echo "The deployer $DEPLOYER has no tQDAY yet. Claim from the faucet for that address first."; exit 1; }

if [ "${1:-}" = owner ]; then
  OWNER_ADDRESS=${2:-$(pbpaste | tr -d '[:space:]')}
  [[ "$OWNER_ADDRESS" =~ ^0x[0-9a-fA-F]{40}$ ]] || { echo "The clipboard does not hold a wallet address. Copy your wallet's address, then run this again."; exit 1; }
  for taken in "$DEPLOYER" "$AGENT"; do
    [ "$(lower "$OWNER_ADDRESS")" != "$(lower "$taken")" ] || { echo "$OWNER_ADDRESS is the deployer or agent address. Copy your own wallet's address instead."; exit 1; }
  done
  sed -i.bak "s|^OWNER_ADDRESS=.*|OWNER_ADDRESS=$OWNER_ADDRESS|" "$ENV_FILE" && rm -f "$ENV_FILE.bak"
  echo "Saved $OWNER_ADDRESS as OWNER_ADDRESS."
fi

if has_gas "$AGENT"; then echo "Agent $AGENT already has gas."; else
  send "$AGENT" --value 0.2ether
  echo "Sent 0.2 tQDAY to the agent $AGENT."
fi

if [ -z "${OWNER_ADDRESS:-}" ]; then
  echo "No OWNER_ADDRESS set, so no owner was funded."
  exit 0
fi
if has_gas "$OWNER_ADDRESS"; then echo "Owner $OWNER_ADDRESS already has gas."; else
  send "$OWNER_ADDRESS" --value 0.3ether
  echo "Sent 0.3 tQDAY to the owner $OWNER_ADDRESS."
fi
if [ "$(usd_of "$OWNER_ADDRESS")" != 0 ]; then echo "Owner already holds ${TOKEN_SYMBOL:-tUSD8}."; else
  send "$TOKEN_ADDRESS" "transfer(address,uint256)" "$OWNER_ADDRESS" 4000000
  echo "Sent 4 ${TOKEN_SYMBOL:-tUSD8} to the owner."
fi
