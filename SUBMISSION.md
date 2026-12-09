# DoraHacks submission text

Copy these into the submission form for Aevum Builder Challenge #1. Items marked TODO need a value that only exists after deployment.

## Name

Agent Budget

## One-line description

A capped, expiring, revocable tUSD8 allowance that lets an AI agent buy data per request on Aevum without ever holding your money.

## Description

Agents that pay for API calls are usually handed a funded private key. If that key leaks, or a prompt injection redirects the agent, the whole balance can go anywhere.

Agent Budget replaces the funded key with an on-chain allowance. The owner deposits tUSD8 into the AgentBudget contract and names one agent key and one seller. The agent can then pay only that seller, at most a per-request cap, at most the deposit, and only until an expiry. The owner can revoke at any moment and gets the unspent balance back in the same transaction.

Each payment leaves an on-chain receipt. The seller's gateway answers a request with HTTP 402 and a request id, the agent pays that id through the contract, and the gateway checks the receipt on-chain before serving. No facilitator or shared secret sits between buyer and seller.

The demo sells one crypto price per request for 0.002 tUSD8 from the Blocksize Capital market data service, which already sells the same data to agents on other networks.

What is in the repository:

- AgentBudget.sol with 12 Foundry tests, including a fuzz test that the agent can never move more than the deposit.
- A seller gateway that issues the 402, verifies the on-chain receipt and serves the price.
- An agent script that pays from the budget and enforces its own price ceiling.
- A web page to open, top up, watch and revoke a budget from a browser wallet, with explorer links for every transaction.
- A one-command local end-to-end check.

## Problem it solves

Safe spending for autonomous agents: least privilege, spend caps, expiry, instant revocation and a full on-chain audit trail, with stablecoin micropayments per API call.

## Technologies used

Solidity, Foundry, QDay Aevum testnet, tUSD8, Node.js, viem.

## Links

- GitHub: https://github.com/jf-cmyk/aevum-agent-budget
- Contract on the Aevum explorer (source verified): https://explorer-test.qday.info/address/0x3C64BEb096DE184E72130a4bFc0ddb9302A64337
- Example payment transaction: https://explorer-test.qday.info/tx/0x8d9dff9108980d357c71b353a1af6588fc507fb3f6cea07a86b45ab362124359
- Live demo: TODO
- Demo video: TODO
- Transactions shown in the demo video (run of 9 Dec 2026): [open budget](https://explorer-test.qday.info/tx/0x4e8ce3ad8b441611b6d600f910534465a1e4e9eedc90682e2f4de60fd0b6fa54), [agent payment](https://explorer-test.qday.info/tx/0x8be4911b09af771826dcd7e02178cbb01aa41e08241f102bc6488606efd88055), [revoke and refund](https://explorer-test.qday.info/tx/0x00aaefc470fc1da081c8c553dfbe098e1d848b69ff87c91afef5f07dae1800e4)

## Demo video outline (3 to 5 minutes)

1. The problem in two sentences: agents with funded keys.
2. Terminal: `npm run owner:open` opens a budget of 1 tUSD8 with a 0.005 cap for 24 hours. Open both transaction links on the explorer. Show the page with the owner and agent addresses pasted in: the budget is Active.
3. Terminal: `npm run agent`. Show the 402, the payment transaction link, and the price that comes back.
4. The page: the balance dropped by 0.002 and the payment is in the activity list.
5. Terminal: run the agent with `AGENT_MAX_PRICE_ATOMIC=1000` and show it refusing the price.
6. Terminal: `npm run owner:revoke`. Open the refund transaction, show the page now says None, then run the agent again and show the contract refusing it.
7. Close with the safety table from the README and the roadmap line about QDay's paymaster and x402 facilitator.
