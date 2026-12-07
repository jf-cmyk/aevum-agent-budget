// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test} from "forge-std/Test.sol";
import {AgentBudget, IERC20} from "../src/AgentBudget.sol";
import {MockUSD} from "./MockUSD.sol";

contract AgentBudgetTest is Test {
    MockUSD usd;
    AgentBudget budget;

    address owner = makeAddr("owner");
    address agent = makeAddr("agent");
    address seller = makeAddr("seller");
    address stranger = makeAddr("stranger");

    uint128 constant DEPOSIT = 1_000_000; // 1.00
    uint128 constant CAP = 5_000; // 0.005
    uint64 expiry;

    function setUp() public {
        usd = new MockUSD();
        budget = new AgentBudget(IERC20(address(usd)));
        usd.mint(owner, 10 * DEPOSIT);
        vm.prank(owner);
        usd.approve(address(budget), type(uint256).max);
        expiry = uint64(block.timestamp + 1 days);
    }

    function _open() internal {
        vm.prank(owner);
        budget.open(agent, seller, DEPOSIT, CAP, expiry);
    }

    function _session() internal view returns (address s, uint128 bal, uint128 cap, uint64 exp) {
        return budget.sessions(owner, agent);
    }

    function test_open_escrows_deposit_and_stores_scope() public {
        _open();
        (address s, uint128 bal, uint128 cap, uint64 exp) = _session();
        assertEq(s, seller);
        assertEq(bal, DEPOSIT);
        assertEq(cap, CAP);
        assertEq(exp, expiry);
        assertEq(usd.balanceOf(address(budget)), DEPOSIT);
    }

    function test_open_again_tops_up_and_rescopes() public {
        _open();
        vm.prank(owner);
        budget.open(agent, seller, 500_000, 1_000, expiry + 1);
        (, uint128 bal, uint128 cap, uint64 exp) = _session();
        assertEq(bal, DEPOSIT + 500_000);
        assertEq(cap, 1_000);
        assertEq(exp, expiry + 1);
    }

    function test_open_rejects_past_expiry_and_zero_addresses() public {
        vm.startPrank(owner);
        vm.expectRevert(AgentBudget.Expired.selector);
        budget.open(agent, seller, DEPOSIT, CAP, uint64(block.timestamp));
        vm.expectRevert(AgentBudget.ZeroAddress.selector);
        budget.open(address(0), seller, DEPOSIT, CAP, expiry);
        vm.expectRevert(AgentBudget.ZeroAddress.selector);
        budget.open(agent, address(0), DEPOSIT, CAP, expiry);
    }

    function test_pay_moves_funds_to_seller_and_leaves_receipt() public {
        _open();
        bytes32 id = keccak256("req-1");

        vm.expectEmit(true, true, true, true);
        emit AgentBudget.Paid(owner, agent, seller, id, 2_000);
        vm.prank(agent);
        budget.pay(owner, id, 2_000);

        assertEq(usd.balanceOf(seller), 2_000);
        assertEq(budget.paid(seller, id), 2_000);
        (, uint128 bal,,) = _session();
        assertEq(bal, DEPOSIT - 2_000);
    }

    function test_pay_rejects_over_cap_and_zero() public {
        _open();
        vm.startPrank(agent);
        vm.expectRevert(AgentBudget.OverCap.selector);
        budget.pay(owner, "a", CAP + 1);
        vm.expectRevert(AgentBudget.OverCap.selector);
        budget.pay(owner, "a", 0);
    }

    function test_pay_rejects_more_than_remaining_budget() public {
        vm.prank(owner);
        budget.open(agent, seller, 3_000, CAP, expiry);
        vm.startPrank(agent);
        budget.pay(owner, "a", 2_000);
        vm.expectRevert(AgentBudget.InsufficientBudget.selector);
        budget.pay(owner, "b", 2_000);
    }

    function test_pay_rejects_same_request_twice() public {
        _open();
        vm.startPrank(agent);
        budget.pay(owner, "a", 2_000);
        vm.expectRevert(AgentBudget.AlreadyPaid.selector);
        budget.pay(owner, "a", 2_000);
    }

    function test_pay_stops_at_expiry() public {
        _open();
        vm.warp(expiry);
        vm.prank(agent);
        vm.expectRevert(AgentBudget.Expired.selector);
        budget.pay(owner, "a", 2_000);
    }

    function test_stranger_without_session_cannot_pay() public {
        _open();
        vm.prank(stranger);
        vm.expectRevert(AgentBudget.Expired.selector);
        budget.pay(owner, "a", 2_000);
    }

    function test_revoke_refunds_and_stops_the_agent() public {
        _open();
        vm.prank(agent);
        budget.pay(owner, "a", 2_000);

        uint256 before = usd.balanceOf(owner);
        vm.prank(owner);
        budget.revoke(agent);
        assertEq(usd.balanceOf(owner), before + DEPOSIT - 2_000);
        assertEq(usd.balanceOf(address(budget)), 0);

        vm.prank(agent);
        vm.expectRevert(AgentBudget.Expired.selector);
        budget.pay(owner, "b", 2_000);
    }

    function test_only_the_owner_of_a_session_can_revoke_it() public {
        _open();
        vm.prank(stranger);
        budget.revoke(agent); // revokes the stranger's own (empty) session, not the owner's
        (, uint128 bal,,) = _session();
        assertEq(bal, DEPOSIT);
        assertEq(usd.balanceOf(stranger), 0);
    }

    /// Whatever the agent tries, money only ever goes to the seller or back to the owner,
    /// and the total never exceeds the deposit.
    function testFuzz_agent_can_never_spend_more_than_deposit(uint128[8] memory amounts) public {
        _open();
        uint256 ownerBefore = usd.balanceOf(owner);
        for (uint256 i; i < amounts.length; i++) {
            vm.prank(agent);
            try budget.pay(owner, bytes32(i), amounts[i]) {} catch {}
        }
        (, uint128 bal,,) = _session();
        assertEq(usd.balanceOf(seller) + bal, DEPOSIT);
        assertLe(usd.balanceOf(seller), uint256(CAP) * amounts.length);

        vm.prank(owner);
        budget.revoke(agent);
        assertEq(usd.balanceOf(owner), ownerBefore + bal);
        assertEq(usd.balanceOf(address(budget)), 0);
    }
}
