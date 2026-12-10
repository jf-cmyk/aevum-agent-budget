// Human-readable ABI shared by the gateway, the agent and the web page (viem's parseAbi format).
export const budgetAbi = [
  'function token() view returns (address)',
  'function sessions(address owner, address agent) view returns (address seller, uint128 balance, uint128 maxPerCall, uint64 expiry)',
  'function paid(address seller, bytes32 requestId) view returns (uint256)',
  'function open(address agent, address seller, uint128 deposit, uint128 maxPerCall, uint64 expiry)',
  'function pay(address owner, bytes32 requestId, uint128 amount)',
  'function revoke(address agent)',
  'event SessionOpened(address indexed owner, address indexed agent, address indexed seller, uint128 balance, uint128 maxPerCall, uint64 expiry)',
  'event Paid(address indexed owner, address indexed agent, address indexed seller, bytes32 requestId, uint128 amount)',
  'event SessionRevoked(address indexed owner, address indexed agent, uint128 refunded)',
  'error ZeroAddress()',
  'error Expired()',
  'error OverCap()',
  'error InsufficientBudget()',
  'error AlreadyPaid()',
  'error TransferFailed()',
];

export const erc20Abi = [
  'function balanceOf(address) view returns (uint256)',
  'function allowance(address owner, address spender) view returns (uint256)',
  'function approve(address spender, uint256 amount) returns (bool)',
];

// ERC-8004 identity registry, the part used for Confirmation of Payee.
export const identityAbi = [
  'function getAgentWallet(uint256 agentId) view returns (address)',
  'function tokenURI(uint256 agentId) view returns (string)',
  'function register(string agentURI) returns (uint256)',
  'event Transfer(address indexed from, address indexed to, uint256 indexed tokenId)',
];
