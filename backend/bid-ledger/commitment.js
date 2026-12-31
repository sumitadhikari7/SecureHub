"use strict";

const { AbiCoder, id, keccak256, parseUnits } = require("ethers");

const DOMAIN_V1 = id("SecureHub.bid.v1");
const ABI_CODER = AbiCoder.defaultAbiCoder();
const COMMITMENT_TYPES = [
  "bytes32", "uint256", "address", "uint256", "uint256", "uint256", "uint256", "string", "bytes32",
];

function buildBidProof(bid, { chainId, contractAddress }, salt) {
  return {
    version: 1,
    chainId: String(chainId),
    contractAddress,
    bidId: String(bid.bid_id),
    auctionId: String(bid.auction_id),
    bidderId: String(bid.bidder_id),
    amountMinor: parseUnits(bid.bid_amount, 2).toString(),
    acceptedAt: bid.accepted_at,
    salt,
  };
}

function hashBidProof(proof) {
  if (proof.version !== 1) throw new Error("Unsupported bid proof version");

  return keccak256(ABI_CODER.encode(COMMITMENT_TYPES, [
    DOMAIN_V1,
    proof.chainId,
    proof.contractAddress,
    proof.bidId,
    proof.auctionId,
    proof.bidderId,
    proof.amountMinor,
    proof.acceptedAt,
    proof.salt,
  ]));
}

module.exports = { buildBidProof, hashBidProof };
