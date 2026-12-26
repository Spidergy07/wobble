// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {OwnUp, IArbitrator} from "../src/OwnUp.sol";
import {PracticeCourt} from "../src/PracticeCourt.sol";

interface Vm {
    function deal(address, uint256) external;
    function prank(address) external;
    function warp(uint256) external;
    function expectRevert() external;
    function createSelectFork(string calldata) external returns (uint256);
    function envOr(string calldata, string calldata) external returns (string memory);
    function skip(bool) external;
}

contract Refuser {   // a wallet that rejects incoming money
    receive() external payable { revert(); }
    function report(OwnUp o, bytes32 h) external payable returns (uint256) { return o.report{value: msg.value}(0, h, "x"); }
}

contract OwnUpTest {
    Vm constant vm = Vm(0x7109709ECfa91a80626fF3989D68f67F5b1DD12D);
    address constant AGENT = address(0xA11CE);
    address constant ANN = address(0xBEEF1);
    address constant BOB = address(0xBEEF2);
    uint256 constant BOUNTY = 0.01 ether;
    uint256 constant STAKE = 0.002 ether;
    uint256 constant BOND = 0.05 ether;
    PracticeCourt court;
    OwnUp o;
    uint256 fee;

    function setUp() public {
        court = new PracticeCourt();
        fee = court.FEE();
        o = new OwnUp(IArbitrator(address(court)), 21, 3, 1 hours, 1 hours);
        vm.deal(AGENT, 1 ether); vm.deal(ANN, 1 ether); vm.deal(BOB, 1 ether);
        vm.prank(AGENT); o.makePromise{value: BOND}("/case.json", BOUNTY, STAKE);
    }

    function eq(uint256 a, uint256 b, string memory why) internal pure { require(a == b, why); }
    function _report(address who, bytes32 h) internal returns (uint256) { vm.prank(who); return o.report{value: STAKE}(0, h, "rec"); }
    function _court() internal returns (uint256 d) {
        uint256 id = _report(ANN, "a");
        vm.prank(AGENT); o.reject(id, "no landing");
        vm.prank(ANN); d = o.goToCourt{value: fee}(id);
    }
    function _state() internal view returns (uint256 bond, uint256 locked, bool struck) { (,,, bond, locked,, struck,,,) = o.promises(0); }
    function _whole() internal view { (uint256 bond,,) = _state(); eq(address(o).balance, bond, "contract holds exactly the bond"); }

    function test_admitting_pays_bounty_and_stays_live() public {
        uint256 id = _report(ANN, "a");
        vm.prank(AGENT); o.admit(id);
        eq(ANN.balance, 1 ether + BOUNTY, "stake back plus bounty");
        require(o.live(0), "still live"); _whole();
    }

    function test_silence_counts_as_admitting() public {
        uint256 id = _report(ANN, "a");
        vm.prank(BOB); vm.expectRevert(); o.admit(id);
        vm.warp(block.timestamp + 1 hours + 1);
        vm.prank(AGENT); vm.expectRevert(); o.reject(id, "late");
        vm.prank(BOB); o.admit(id);
        eq(ANN.balance, 1 ether + BOUNTY, "paid");
    }

    function test_ruling_for_the_person_pays_everything_and_switches_off() public {
        uint256 d = _court();
        court.giveRuling(d, 1);
        eq(ANN.balance, 1 ether + BOUNTY, "stake, bounty and court fee");
        require(!o.live(0), "switched off");
        (uint256 bond, uint256 locked, bool struck) = _state();
        eq(bond, BOND - BOUNTY - fee, "bond paid bounty and fee"); eq(locked, 0, "nothing reserved"); require(struck, "struck");
        vm.prank(BOB); vm.expectRevert(); o.report{value: STAKE}(0, "b", "rec");
        vm.prank(AGENT); vm.expectRevert(); o.topUp{value: 1 ether}(0);
        vm.expectRevert(); court.giveRuling(d, 2);
        _whole();
        vm.prank(AGENT); o.withdrawBond(0);
        eq(address(o).balance, 0, "empty");
    }

    function test_ruling_for_the_app_keeps_it_on() public {
        uint256 d = _court();
        court.giveRuling(d, 2);
        eq(ANN.balance, 1 ether - STAKE - fee, "person pays stake and fee");
        eq(AGENT.balance, 1 ether - BOND + STAKE, "agent gets the stake");
        require(o.live(0), "live"); _whole();
    }

    function test_no_decision_returns_the_stake() public {
        uint256 d = _court();
        court.giveRuling(d, 0);
        eq(ANN.balance, 1 ether - fee, "only the court fee is gone");
        require(o.live(0), "live"); _whole();
    }

    function test_rejection_nobody_contests() public {
        uint256 id = _report(ANN, "a");
        vm.prank(AGENT); o.reject(id, "no");
        vm.expectRevert(); o.closeRejected(id);
        vm.warp(block.timestamp + 1 hours + 1);
        vm.prank(ANN); vm.expectRevert(); o.goToCourt{value: fee}(id);
        o.closeRejected(id);
        eq(AGENT.balance, 1 ether - BOND + STAKE, "agent gets the stake"); _whole();
    }

    function test_never_takes_more_reports_than_the_bond_can_pay() public {
        uint256 n = BOND / (BOUNTY + fee);
        for (uint256 i; i < n; i++) _report(ANN, bytes32(i + 1));
        vm.prank(ANN); vm.expectRevert(); o.report{value: STAKE}(0, "one more", "rec");
        require(o.live(0), "open reports alone must not switch the app off");
        for (uint256 i; i < n; i++) { vm.prank(AGENT); o.admit(i); }
        require(!o.live(0), "bond too small now");
        vm.prank(AGENT); o.topUp{value: BOND}(0);
        require(o.live(0), "topped up");
        (, uint256 locked,) = _state(); eq(locked, 0, "nothing reserved");
    }

    function test_same_recording_pays_once() public {
        _report(ANN, "a");
        vm.prank(BOB); vm.expectRevert(); o.report{value: STAKE}(0, "a", "rec");
    }

    function test_only_the_right_people() public {
        uint256 id = _report(ANN, "a");
        vm.prank(BOB); vm.expectRevert(); o.reject(id, "x");
        vm.prank(AGENT); o.reject(id, "x");
        vm.prank(BOB); vm.expectRevert(); o.goToCourt{value: fee}(id);
        vm.prank(ANN); uint256 d = o.goToCourt{value: fee}(id);
        vm.prank(ANN); vm.expectRevert(); o.rule(d, 1);
        vm.prank(BOB); vm.expectRevert(); court.giveRuling(d, 1);
        vm.prank(AGENT); vm.expectRevert(); o.withdrawBond(0);
        vm.prank(AGENT); vm.expectRevert(); o.admit(id);
    }

    function test_retiring_switches_off_but_still_answers_reports() public {
        vm.prank(AGENT); o.retire(0);
        require(!o.live(0), "off at once");
        uint256 id = _report(ANN, "a");
        vm.warp(block.timestamp + 1 hours + 1);
        vm.prank(BOB); vm.expectRevert(); o.report{value: STAKE}(0, "b", "rec");
        vm.prank(AGENT); o.withdrawBond(0);
        o.admit(id);
        eq(ANN.balance, 1 ether + BOUNTY, "reserved money was still there"); 
    }

    function test_a_wallet_that_refuses_money_cannot_block_the_ruling() public {
        Refuser bad = new Refuser();
        uint256 id = bad.report{value: STAKE}(o, "a");
        vm.prank(AGENT); o.admit(id);
        eq(o.owed(address(bad)), BOUNTY + STAKE, "kept for them");
    }

    receive() external payable {}
}

/// Runs against a copy of the live Gnosis chain: the real Kleros court takes the case and its address gives the ruling.
contract RealCourtForkTest {
    Vm constant vm = Vm(0x7109709ECfa91a80626fF3989D68f67F5b1DD12D);
    address constant KLEROS = 0x9C1dA9A04925bDfDedf0f6421bC7EEa8305F9002;

    function test_fork_real_court() public {
        string memory rpc = vm.envOr("GNOSIS_RPC", "");
        if (bytes(rpc).length == 0) { vm.skip(true); return; }
        vm.createSelectFork(rpc);
        OwnUp o = new OwnUp(IArbitrator(KLEROS), 21, 3, 1 hours, 1 hours);
        uint256 fee = o.courtFee();
        require(fee == 2.25 ether, "court 21, three jurors");
        address agent = address(0xA11CE); address ann = address(0xBEEF1);
        vm.deal(agent, 10 ether); vm.deal(ann, 10 ether);
        vm.prank(agent); o.makePromise{value: 5 ether}("/ipfs/x", 1 ether, 0.1 ether);
        vm.prank(ann); uint256 id = o.report{value: 0.1 ether}(0, "a", "/ipfs/y");
        vm.prank(agent); o.reject(id, "/ipfs/z");
        vm.prank(ann); uint256 d = o.goToCourt{value: fee}(id);
        require(d > 1000, "a real case number");
        vm.prank(KLEROS); o.rule(d, 1);
        require(ann.balance == 11 ether && !o.live(0), "paid in full, switched off");
    }
}
