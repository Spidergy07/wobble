// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

interface IArbitrable { function rule(uint256 disputeID, uint256 ruling) external; }

/// @title A stand-in for the Kleros court while building. The wallet that deploys it gives the rulings.
/// @dev Follows the placeholder in the Kleros 101 workshop slides. Never use it with real users: its owner decides everything.
contract PracticeCourt {
    uint256 public constant FEE = 0.001 ether;
    address payable public immutable judge = payable(msg.sender);
    IArbitrable[] public disputes;

    function arbitrationCost(bytes calldata) external pure returns (uint256) { return FEE; }

    function createDispute(uint256, bytes calldata) external payable returns (uint256 id) {
        require(msg.value == FEE, "Wrong fee");
        (bool ok,) = judge.call{value: msg.value}("");   // practice money goes round again
        require(ok, "Judge refused the fee");
        id = disputes.length;
        disputes.push(IArbitrable(msg.sender));
    }

    function giveRuling(uint256 id, uint256 ruling) external {
        require(msg.sender == judge, "Only the judge");
        disputes[id].rule(id, ruling);
    }
}
