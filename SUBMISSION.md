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

A plain token approval only limits the total: the agent could still send it anywhere, all at once, with no end date. Agent Budget fixes the seller, caps every request, expires on its own, and gives the seller a per-request receipt to check before serving.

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
- Live demo (page and 402 gateway, runs until 15 Dec 2026): https://gateway-production-c31e7add.up.railway.app/?owner=0x17dA99D5ca1cDD1cA34C9Bf90D1FD8bE8D17DF15&agent=0xDF5B1AEF5638802AC6862DFbe6b6033F5a16385E
- Demo video: TODO
- Transactions shown in the demo video (run of 9 Dec 2026, owner steps clicked on the live page): [open budget](https://explorer-test.qday.info/tx/0x3a872fd5625207cc96f25e9b61ddcdef64a08df108af2fab9891c025a7d72240), [agent payment](https://explorer-test.qday.info/tx/0x22249271a46ad2c8eadc489dcf75b7cd3e5ab2c762a39bdc490eba9d2b411e79), [revoke and refund](https://explorer-test.qday.info/tx/0x5ed04cf7eb79f8b951c6f471a9d060f22527c940938f0fb3427b54fd81ed4e26)

## Demo video outline (3 to 5 minutes)

1. The problem in two sentences: agents with funded keys.
2. Terminal: `npm run owner:open` opens a budget of 1 tUSD8 with a 0.005 cap for 24 hours. Open both transaction links on the explorer. Show the page with the owner and agent addresses pasted in: the budget is Active.
3. Terminal: `npm run agent`. Show the 402, the payment transaction link, and the price that comes back.
4. The page: the balance dropped by 0.002 and the payment is in the activity list.
5. Terminal: run the agent with `AGENT_MAX_PRICE_ATOMIC=1000` and show it refusing the price.
6. Terminal: `npm run owner:revoke`. Open the refund transaction, show the page now says None, then run the agent again and show the contract refusing it.
7. Close with the safety table from the README and the roadmap line about QDay's paymaster and x402 facilitator.
