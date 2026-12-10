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
- Live demo (page and 402 gateway with live Blocksize prices, runs until 25 Dec 2026): https://gateway-production-c31e7add.up.railway.app/?owner=0x17dA99D5ca1cDD1cA34C9Bf90D1FD8bE8D17DF15&agent=0xDF5B1AEF5638802AC6862DFbe6b6033F5a16385E
- Wallet-free demo: the live page has a "Run the live demo" button that runs open, pay, two refusals, revoke and a refused payment on Aevum from the server, with a transaction link per step.
- ERC-8004 Confirmation of Payee: the seller is agent #1884 in QDay's identity registry ([registration](https://explorer-test.qday.info/tx/0x99b20c2845a4c8aa9a4d29636d93b688abff6e495cd2cf2ce808c644e01932f2)). The page shows the identity before the owner funds a budget and the agent refuses any other wallet.
- MCP tool: `mcp/server.mjs` lets an AI assistant buy a price from the budget with one tool, `buy_price`. Run of 10 Dec 2026 against the live gateway: [payment](https://explorer-test.qday.info/tx/0xb53b75181b46f753078db6951b50a3641a956b407319829ccfa1ea5fb9b1eda5), then [revoke](https://explorer-test.qday.info/tx/0xce17169d97bf2d60e8771e749258f2f4a37f5b6bf580953416a2c7f2c8ec2095), after which the tool was refused. The MCP tool is not shown in the video.
- Demo video (direct .mp4, kept on the `media` branch): https://raw.githubusercontent.com/jf-cmyk/aevum-agent-budget/media/agent-budget-demo.mp4
- Transactions shown in the demo video (run of 9 Dec 2026, owner steps clicked on the live page, live price bought from the live gateway): [open budget](https://explorer-test.qday.info/tx/0xbb4ee43be7e669b6a76ddf5d320ad12e99c82242ca1246894c523ba038435937), [agent payment](https://explorer-test.qday.info/tx/0x106e34bcf9c138baa2bc2961fe5fce7cbaecddaff3444d65cd27ea6909a90300), [revoke and refund](https://explorer-test.qday.info/tx/0x78bbd4155b10f383510294d661f71329d1145375c9ae0ad475760c1d033964b7)

## Demo video contents (3 min 43 s, subtitles, no voice)

1. The problem, the idea, and a comparison with a funded key and a plain token approval.
2. How a purchase works: HTTP 402, paid through the budget contract.
3. Live page: the owner connects, approves exactly 1 tUSD8 and opens a budget with a 0.005 cap for 24 hours. In the recording the wallet is a test signer standing in for a browser wallet; the page is the deployed one. The open transaction on the explorer.
4. Terminal: the agent buys a live BTCUSD price from the live gateway: the 402, the payment, the data with its receipt. The pay transaction on the explorer, then the page with the balance at 0.998 and the payment in the activity list.
5. Terminal: the agent refuses a price above its own limit.
6. Live page: the owner revokes with one click. The refund on the explorer.
7. Terminal: the agent tries again and the contract refuses the payment.
8. The contract: 97 lines, verified, 12 tests. What existed before the challenge and what was built for it. Live demo and repository links.
