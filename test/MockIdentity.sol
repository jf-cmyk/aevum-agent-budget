// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

// Stand-in for the ERC-8004 identity registry in the local end-to-end check.
contract MockIdentity {
    mapping(uint256 => address) public getAgentWallet;

    function set(uint256 agentId, address wallet) external {
        getAgentWallet[agentId] = wallet;
    }
}
