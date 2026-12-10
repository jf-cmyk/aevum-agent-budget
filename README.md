# Agent Budget

**A capped, expiring, revocable tUSD8 allowance that lets an AI agent buy data per request on the QDay Aevum testnet, without ever holding your money.**

Built for the Aevum Builder Challenge #1.

**Live demo:** [gateway-production-c31e7add.up.railway.app](https://gateway-production-c31e7add.up.railway.app/?owner=0x17dA99D5ca1cDD1cA34C9Bf90D1FD8bE8D17DF15&agent=0xDF5B1AEF5638802AC6862DFbe6b6033F5a16385E) needs no wallet. Press **Run the live demo** and the whole flow runs on the Aevum testnet in about half a minute: open a budget, buy a live Bitcoin price, two attempts the limits stop, revoke, and a refused payment afterwards, each with its transaction link. The same address serves the 402 gateway, which sells live Blocksize prices. The demo service runs until 25 December 2026.

**The seller is a real one.** The gateway does not sell a mock API. It resells live crypto prices from the Blocksize Capital market data service, an existing commercial data provider, for 0.002 tUSD8 per request. The demo shows a business that already sells data taking per-request payments from an agent, with no account, no API key and no card on the buyer's side. Blocksize sells the same data to AI assistants today through its production MCP server at [mcp.blocksize.info](https://mcp.blocksize.info), which is where a mainnet version of this budget would be offered as a way to pay.

## For judges

| Criterion | Where to look |
|---|---|
| 1. User experience and presentation | On the [live page](https://gateway-production-c31e7add.up.railway.app/?owner=0x17dA99D5ca1cDD1cA34C9Bf90D1FD8bE8D17DF15&agent=0xDF5B1AEF5638802AC6862DFbe6b6033F5a16385E), one button runs the whole flow on Aevum with no wallet and shows each step with its transaction. With a wallet the same page opens, tops up and revokes your own budget, and reports errors in plain language. |
| 2. Demo | [Demo video](https://raw.githubusercontent.com/jf-cmyk/aevum-agent-budget/media/agent-budget-demo.mp4) (3 min 43 s, subtitles): open, pay, an overpriced request refused, revoke, refund, and the refused payment afterwards. Every transaction is linked under [Deployed on Aevum testnet](#deployed-on-aevum-testnet). `npm run e2e` replays the flow and its edge cases locally, and the button on the live page replays it on Aevum. |
| 3. Documentation | This README: [sequence diagram](#how-it-works), [addresses](#deployed-on-aevum-testnet), [step-by-step setup](#run-it-on-aevum), [settings](#settings), [API example](#gateway-api), [known limits](#known-limits) and [roadmap](#roadmap). |
| 4. Innovation | The seller checks the on-chain receipt itself before serving, so buyer and seller need no facilitator and no shared off-chain service. The product sold is live commercial market data, and an assistant can buy it through a one-tool [MCP server](#use-it-from-an-ai-assistant-mcp). Confirmation of Payee is applied to an agent's standing budget, not to a single invoice. |
| 5. Technical quality and platform integration | A 97-line contract, source verified on the explorer, with 12 Foundry tests including a fuzz test, and an end-to-end check that covers the script, the MCP tool and the refusals. The agent key is scoped by the contract to one seller, a per-request cap, a total and an expiry. The seller is registered in QDay's ERC-8004 identity registry, and both the page and the agent check that identity before money moves ([Confirmation of Payee](#confirmation-of-payee-erc-8004)). Smart accounts and the stablecoin paymaster are on the [roadmap](#roadmap), not in this build. |
| 6. Real-world utility | An existing data provider selling per request to agents. Its production MCP server is the distribution channel a mainnet version would plug into. See [Roadmap](#roadmap). |
| 7. Safety, trust and controls | [Safety model](#safety-model): fixed seller with a confirmed ERC-8004 identity, per-request cap, total cap, expiry, one-transaction revoke with refund, and an approval for exactly the deposit. |

## The problem

An agent that pays for API calls needs money. Today that means handing it a funded private key. If the key leaks, or the agent is talked into something by a prompt injection, the whole balance can go anywhere.

## What this does

You deposit tUSD8 into the `AgentBudget` contract and name one agent key and one seller. From then on:

- The agent can pay **only that seller**.
- It can pay **at most the per-request cap** each time.
- It can spend **at most what you deposited**.
- It **stops at the expiry** you set.
- You can **revoke at any time** and the unspent balance returns to you in the same transaction.

Every payment emits an on-chain receipt. The seller's gateway reads that receipt before it serves the data, so no facilitator or off-chain trust is needed between buyer and seller.

### Why not a funded key or a plain token approval

| | Funded key | Token approval | Agent Budget |
|---|---|---|---|
| Loss limited to a set amount | No | Yes | Yes |
| Only one named seller can be paid | No | No | Yes |
| Cap on every single request | No | No | Yes |
| Expires on its own | No | No | Yes |
| Receipt per request that the seller can verify | No | No | Yes |
| Owner can stop it at any time | Only by emptying the wallet | Yes | Yes, with a refund in the same transaction |

A token approval limits the total, but the agent can still send it anywhere, all at once, with no end date. Agent Budget fixes the seller, caps each request, expires, and leaves a receipt per request that the seller checks before serving.

The demo seller is a market data gateway that sells one crypto price (VWAP) per request for 0.002 tUSD8.

## How it works

```mermaid
sequenceDiagram
    participant O as Owner (web page + wallet)
    participant C as AgentBudget (Aevum)
    participant A as Agent (script, own key)
    participant G as Seller gateway
    participant D as Blocksize data API

    O->>C: approve + open(agent, seller, deposit, cap, expiry)
    A->>G: GET /v1/vwap/BTCUSD
    G-->>A: 402 + requestId, amount
    A->>C: pay(owner, requestId, amount)
    C->>G: tUSD8 to seller, Paid event
    A->>G: GET again with X-Payment-Request: requestId
    G->>C: paid(seller, requestId)?
    G->>D: fetch price
    G-->>A: 200 price + receipt
    O->>C: revoke(agent), refund of the rest
```

| Part | File | Role |
|---|---|---|
| Contract | [src/AgentBudget.sol](src/AgentBudget.sol) | Escrow, caps, expiry, receipts, revoke |
| Gateway | [gateway/server.mjs](gateway/server.mjs) | Issues the 402, checks the on-chain receipt, serves the price |
| Agent | [agent/buy.mjs](agent/buy.mjs) | Pays a 402 from the budget and fetches the data |
| Web page | [web/index.html](web/index.html) | Open, top up, watch and revoke a budget from a browser wallet |
| Live demo run | [gateway/demo.mjs](gateway/demo.mjs) | Runs the whole flow on-chain from the server for visitors without a wallet |
| MCP tool | [mcp/server.mjs](mcp/server.mjs) | Lets an AI assistant such as Claude buy a price from the budget, with one tool and no key in its hands |

## Deployed on Aevum testnet

| Item | Value |
|---|---|
| Network | QDay Aevum testnet, chain ID 44005, RPC `https://rpc-test.qday.info` |
| tUSD8 | `0x456569838f1d43009A91ebA4263147Afd7233483` |
| AgentBudget | [`0x3C64BEb096DE184E72130a4bFc0ddb9302A64337`](https://explorer-test.qday.info/address/0x3C64BEb096DE184E72130a4bFc0ddb9302A64337), source verified on the explorer |
| Source commit deployed | [`10ebe24`](https://github.com/jf-cmyk/aevum-agent-budget/tree/10ebe24) |
| Seller | `0xa3850Ee50433c33ac18F0F4f55A0e869955B0a24`, ERC-8004 agent **#1884** ([registration](https://explorer-test.qday.info/tx/0x99b20c2845a4c8aa9a4d29636d93b688abff6e495cd2cf2ce808c644e01932f2), [registration file](erc8004/seller.json)) |
| ERC-8004 identity registry | [`0xF45E7f39Caba1d2055f613970575a7e7069636Be`](https://explorer-test.qday.info/address/0xF45E7f39Caba1d2055f613970575a7e7069636Be), QDay's, not ours |
| Owner / agent used below | `0x17dA99D5ca1cDD1cA34C9Bf90D1FD8bE8D17DF15` / `0xDF5B1AEF5638802AC6862DFbe6b6033F5a16385E` |

One full run on Aevum, 9 December 2026:

| Step | Transaction |
|---|---|
| Deploy | [`0x43fbe2c2…`](https://explorer-test.qday.info/tx/0x43fbe2c24932f8ef30c874e23860d209a6c52b44137b3d7c710e41ec5c81f999) |
| Owner approves exactly 1 tUSD8 | [`0xa8febf26…`](https://explorer-test.qday.info/tx/0xa8febf261ed70d21e1f5119e00ac3aa6c4a56fc93efa47c0469ab0c0f24fa01b) |
| Owner opens the budget (1 tUSD8, 0.005 per request, 24 hours) | [`0x98a51031…`](https://explorer-test.qday.info/tx/0x98a5103127b302d82fc6126e0eab28ed508af9b58ef1730b0aaf86a94acab173) |
| Agent pays 0.002 tUSD8 for a BTCUSD price | [`0x8d9dff91…`](https://explorer-test.qday.info/tx/0x8d9dff9108980d357c71b353a1af6588fc507fb3f6cea07a86b45ab362124359) |
| Owner revokes, 0.998 tUSD8 refunded | [`0x03c931c3…`](https://explorer-test.qday.info/tx/0x03c931c3c1c7506a006060e320e6d5fa14a03069ca6d53c077337d6ae18e534d) |

After the revoke the agent's next payment was refused by the contract, and the contract held 0 tUSD8.

The same flow through the MCP tool, 10 December 2026, against the live gateway:

| Step | Transaction |
|---|---|
| Owner opens the budget | [`0xd1c65711…`](https://explorer-test.qday.info/tx/0xd1c65711318228b3d7a82e5e45865aa4021085dc72a224327c8f66b6e311d2e0) |
| `buy_price` pays 0.002 tUSD8 and returns a live BTCUSD price | [`0xb53b7518…`](https://explorer-test.qday.info/tx/0xb53b75181b46f753078db6951b50a3641a956b407319829ccfa1ea5fb9b1eda5) |
| Owner revokes; the next `buy_price` call is refused | [`0xce17169d…`](https://explorer-test.qday.info/tx/0xce17169d97bf2d60e8771e749258f2f4a37f5b6bf580953416a2c7f2c8ec2095) |

## Try it locally in two minutes

Needs Node 22 or newer. Foundry is installed by `npm install`; nothing global is required.

```bash
npm install
```

```bash
npm test
```

```bash
npm run e2e
```

`npm run e2e` starts a local chain, deploys a mock token and the contract, opens a budget, lets the agent buy one price as a script and one through the MCP tool, checks that the agent pays a seller with the registered identity and refuses another, and then checks that a fake payment header gets a 402, that the agent refuses an overpriced request, and that a revoke refunds the owner and stops both the script and the MCP tool. It ends with the wallet-free demo run.

To click through the page against the local chain:

```bash
npm run dev
```

Then open `http://localhost:18402` and, in a second terminal:

```bash
npm run dev:agent
```

## Run it on Aevum

1. Create `.env` with three throwaway testnet keys: deployer, agent and owner. Private keys are written to the file and never printed.

   ```bash
   npm run keys
   ```

2. Claim test tokens for the **deployer** address. In the QDay Discord, `/faucet` with that address gives 1 tQDAY and 5 tUSD8, once per account. The web faucet at [faucet.qday.info](https://faucet.qday.info) also works, but only for addresses that hold a small balance on Ethereum mainnet.

3. Pass gas on to the agent and gas plus 4 tUSD8 to the owner, then deploy. The contract address is written into `.env`.

   ```bash
   npm run fund
   ```

   ```bash
   npm run deploy
   ```

   To use a browser wallet as the owner instead of the generated key, copy its address to the clipboard and run `npm run fund:owner`. It saves the address as `OWNER_ADDRESS` and funds it.

4. Start the gateway and open `http://localhost:8402`.

   ```bash
   npm start
   ```

5. Open a budget of 1 tUSD8, at most 0.005 per request, valid for 24 hours. From a terminal:

   ```bash
   npm run owner:open
   ```

   Or on the page: connect your wallet (it offers to add the Aevum network), paste the agent address from step 1, and choose "Approve and open budget". Without a wallet, the page still shows any budget and its activity when you paste the owner and agent addresses.

6. Let the agent buy a price:

   ```bash
   npm run agent
   ```

7. Revoke with `npm run owner:revoke` (or "Revoke and refund" on the page), run the agent again, and watch the contract refuse it. `npm run owner:status` shows the budget at any time.

### Confirmation of Payee (ERC-8004)

The seller is registered in the ERC-8004 identity registry on Aevum. Two places check it before money moves:

- **The page**, before the owner funds a budget: it reads the wallet registered for the seller's agent id, shows the registered name, and disables "Approve and open budget" if that wallet is not the seller address the budget would pay.
- **The agent and the MCP tool**, before every payment: they read the seller fixed in the budget and refuse to pay if it is not the wallet registered for the identity in their own configuration (`SELLER_AGENT_ID`).

So an owner sees who they are about to fund, and an agent pointed at a budget with the wrong seller stops instead of paying. To register your own seller, set `IDENTITY_REGISTRY` and run `node --env-file=.env scripts/identity.mjs register` followed by the https address of your registration file; it prints the agent id.

### Use it from an AI assistant (MCP)

The agent is also packaged as an MCP server with one tool, `buy_price`. An assistant calls the tool, the tool pays the 402 from the budget, and the assistant gets the price and a link to the payment. The assistant never holds a key, and it cannot change the seller, the caps or the expiry, because those are in the contract.

With the `.env` from the steps above and an open budget, add it to Claude Code from the repository folder:

```bash
claude mcp add agent-budget -- npm run -s mcp
```

Any other MCP client works the same way: start `npm run -s mcp` in the repository folder as a stdio server. Set `GATEWAY_URL` in `.env` to the gateway to buy from. Then ask the assistant for the Bitcoin price. After a revoke, the tool answers with the contract's refusal instead of data.

### Settings

| Variable | Used by | Meaning |
|---|---|---|
| `RPC_URL`, `CHAIN_ID`, `EXPLORER_URL` | all | Network. Defaults point at Aevum. |
| `TOKEN_ADDRESS`, `TOKEN_SYMBOL`, `TOKEN_DECIMALS` | deploy, gateway | The stablecoin. |
| `BUDGET_ADDRESS` | gateway, agent | The deployed contract. Written by `npm run deploy`. |
| `DEPLOYER_PRIVATE_KEY` | deploy | Pays gas for deployment. |
| `SELLER_ADDRESS` | gateway | Receives payments. |
| `PRICE_ATOMIC` | gateway | Price per request in atomic units. `2000` is 0.002 tUSD8. |
| `BLOCKSIZE_API_KEY` | gateway | Optional. Live prices when set, a labelled synthetic sample when not. |
| `GATEWAY_URL` | agent, MCP tool | The gateway to buy from. Defaults to `http://localhost:8402`. |
| `AGENT_PRIVATE_KEY` | agent, MCP tool | The agent's key. Holds gas only. |
| `OWNER_ADDRESS` | agent, MCP tool | Whose budget the agent spends from. |
| `OWNER_PRIVATE_KEY` | owner commands | Optional. Opens and revokes the budget from a terminal instead of a browser wallet. |
| `AGENT_MAX_PRICE_ATOMIC` | agent | The agent's own price ceiling. |
| `IDENTITY_REGISTRY`, `SELLER_AGENT_ID` | gateway, page, agent, MCP tool | Optional. The ERC-8004 registry and the seller's agent id, for Confirmation of Payee. |
| `DEMO_RUN` | gateway | Optional. `1` adds the "Run the live demo" button, which spends from `OWNER_PRIVATE_KEY`. Throwaway testnet keys only. |

## Gateway API

Ask for a price:

```bash
curl -i http://localhost:8402/v1/vwap/BTCUSD
```

```json
{
  "error": "payment_required",
  "accepts": {
    "scheme": "agent-budget",
    "chainId": 44005,
    "contract": "0x…",
    "token": "0x…",
    "seller": "0x…",
    "amount": "2000",
    "requestId": "0x…",
    "expiresInSeconds": 600
  }
}
```

Pay with `AgentBudget.pay(owner, requestId, amount)`, then repeat the request with the header `X-Payment-Request: <requestId>`. The answer contains the price and the receipt. A request id works once.

## Safety model

| Risk | What stops it |
|---|---|
| Agent key is stolen | The key holds no tUSD8. The thief can spend only the remaining budget, capped per request, and only with the seller the owner chose. The owner revokes in one transaction. |
| Prompt injection tells the agent to pay someone else | The seller address is fixed on-chain by the owner. The agent cannot change it. |
| The budget was opened for the wrong seller | The page shows the seller's registered ERC-8004 identity before the owner funds it, and the agent refuses a budget whose seller is not that identity's wallet. |
| The public demo button is abused | It takes no input, runs one flow at a time with a pause between runs and a daily limit, and uses throwaway testnet keys with a small balance. |
| A seller overcharges | The contract rejects anything above the per-request cap, and the agent refuses anything above its own `AGENT_MAX_PRICE_ATOMIC`. |
| A seller's 402 points at another contract or chain | The agent pays only the contract and chain in its own configuration. |
| Runaway loop | Spending ends at the deposit and at the expiry. |
| An assistant is talked into buying again and again, or from someone else | The MCP tool can only do one thing: buy a price from the configured gateway. Every call is a payment the contract caps, and the tool has no input for a seller, an amount or a key. |
| Replayed or forged payment proof | The gateway accepts only request ids it issued, checks the receipt on-chain, and serves each id once. |
| Owner approval scope | The page approves exactly the deposit, not an unlimited allowance. |

Contract tests cover each rule, including a fuzz test that the agent can never move more than the deposit and that funds only ever go to the seller or back to the owner.

## Known limits

- One seller per agent session. A second seller needs a second agent key or a re-scope by the owner.
- The gateway keeps issued request ids in memory. A restart forgets unredeemed ones.
- The agent pays its own gas in tQDAY.
- The contract assumes a plain ERC-20 such as tUSD8, not a fee-on-transfer token.
- The contract is unaudited and for testnet use.

## Roadmap

- Gas in tUSD8 through QDay's stablecoin paymaster and smart accounts, so the agent key needs no tQDAY.
- An x402 facilitator scheme for `AgentBudget`, so any x402 seller on QDay can accept budget payments without custom code.
- ERC-8004 identity for the agent as well, with receipts feeding the reputation registry.
- Agent Budget as a payment option on Blocksize's production MCP server.
- Budgets that cover several sellers with a cap for each.
- Mainnet deployment after QDay's launch, selling live Blocksize market data.

## What existed before the hackathon

Everything in this repository was written during the build window. The gateway fetches prices from the Blocksize Capital market data API, an existing service used here as an outside data source. Blocksize also sells this data to AI assistants through its own MCP server. That server is not part of this submission and does not take tUSD8; the MCP tool here is a separate, small one written for this build. Without an API key the gateway serves Blocksize's public sample response, which is clearly marked as synthetic.

## Technology

Solidity 0.8.28, Foundry (forge, anvil, cast), Node.js, viem, the MCP TypeScript SDK, tUSD8 on QDay Aevum.

## Licence

MIT
