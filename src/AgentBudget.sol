// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

interface IERC20 {
    function transfer(address to, uint256 amount) external returns (bool);
    function transferFrom(address from, address to, uint256 amount) external returns (bool);
}

/// @title AgentBudget
/// @notice A person escrows a stablecoin budget for one agent key. The agent can pay only the
///         seller the owner named, never more than a per-call cap, never after the expiry, and
///         never more than what was deposited. The owner can revoke at any time and gets the
///         unspent balance back. Every payment leaves a receipt the seller reads before serving.
/// @dev    The agent key never holds the stablecoin. A stolen agent key can at worst spend the
///         remaining balance, at the capped rate, with the one seller the owner chose.
contract AgentBudget {
    struct Session {
        address seller; // the only address this agent may pay
        uint128 balance; // budget left, in token units
        uint128 maxPerCall; // cap for a single payment
        uint64 expiry; // unix seconds; payments stop at this time
    }

    /// shortcut: assumes a plain ERC-20 such as tUSD8; a fee-on-transfer token would need balance-delta accounting
    IERC20 public immutable token;

    mapping(address owner => mapping(address agent => Session)) public sessions;

    /// @notice Amount paid for a request id, per seller. Zero means unpaid.
    mapping(address seller => mapping(bytes32 requestId => uint256 amount)) public paid;

    event SessionOpened(
        address indexed owner,
        address indexed agent,
        address indexed seller,
        uint128 balance,
        uint128 maxPerCall,
        uint64 expiry
    );
    event Paid(address indexed owner, address indexed agent, address indexed seller, bytes32 requestId, uint128 amount);
    event SessionRevoked(address indexed owner, address indexed agent, uint128 refunded);

    error ZeroAddress();
    error Expired();
    error OverCap();
    error InsufficientBudget();
    error AlreadyPaid();
    error TransferFailed();

    constructor(IERC20 token_) {
        if (address(token_) == address(0)) revert ZeroAddress();
        token = token_;
    }

    /// @notice Open a session for `agent`, or top up and re-scope an existing one.
    /// @param deposit Token amount to add to the budget; approve this contract first.
    function open(address agent, address seller, uint128 deposit, uint128 maxPerCall, uint64 expiry) external {
        if (agent == address(0) || seller == address(0)) revert ZeroAddress();
        if (expiry <= block.timestamp) revert Expired();

        Session storage s = sessions[msg.sender][agent];
        s.seller = seller;
        s.maxPerCall = maxPerCall;
        s.expiry = expiry;
        s.balance += deposit;

        emit SessionOpened(msg.sender, agent, seller, s.balance, maxPerCall, expiry);
        if (deposit > 0 && !token.transferFrom(msg.sender, address(this), deposit)) revert TransferFailed();
    }

    /// @notice Called by the agent: pay `amount` from `owner`'s budget to the session's seller.
    /// @param requestId The id the seller issued for this request; it can be paid only once.
    function pay(address owner, bytes32 requestId, uint128 amount) external {
        Session storage s = sessions[owner][msg.sender];
        // an address with no session has expiry 0, so it stops here too
        if (block.timestamp >= s.expiry) revert Expired();
        if (amount == 0 || amount > s.maxPerCall) revert OverCap();
        if (amount > s.balance) revert InsufficientBudget();
        address seller = s.seller;
        if (paid[seller][requestId] != 0) revert AlreadyPaid();

        s.balance -= amount;
        paid[seller][requestId] = amount;

        emit Paid(owner, msg.sender, seller, requestId, amount);
        if (!token.transfer(seller, amount)) revert TransferFailed();
    }

    /// @notice Called by the owner: end the agent's session now and take back what is left.
    function revoke(address agent) external {
        uint128 refund = sessions[msg.sender][agent].balance;
        delete sessions[msg.sender][agent];

        emit SessionRevoked(msg.sender, agent, refund);
        if (refund > 0 && !token.transfer(msg.sender, refund)) revert TransferFailed();
    }
}
