// SPDX-License-Identifier: MIT
pragma solidity ^0.8.30;

/// @notice Records commitments to bids accepted by a SecureHub deployment.
contract BidLedger {
    error InvalidRecorder();
    error UnauthorizedRecorder();
    error InvalidCommitment();
    error AlreadyAnchored();

    address public immutable recorder;
    mapping(bytes32 => uint256) public anchoredBlock;

    event BidAnchored(bytes32 indexed commitment);

    constructor(address recorderAddress) {
        if (recorderAddress == address(0)) revert InvalidRecorder();
        recorder = recorderAddress;
    }

    function anchor(bytes32 commitment) external {
        if (msg.sender != recorder) revert UnauthorizedRecorder();
        if (commitment == bytes32(0)) revert InvalidCommitment();
        if (anchoredBlock[commitment] != 0) revert AlreadyAnchored();

        anchoredBlock[commitment] = block.number;
        emit BidAnchored(commitment);
    }
}
