"use strict";

const assert = require("node:assert/strict");
const test = require("node:test");
const { buildBidProof, hashBidProof } = require("./commitment");

const bid = {
  bid_id: 21,
  auction_id: 5,
  bidder_id: 11,
  bid_amount: "123.45",
  accepted_at: "2026-12-31T12:00:00.654321Z",
};
const network = {
  chainId: "31337",
  contractAddress: "0x0000000000000000000000000000000000000001",
};
const salt = "0x" + "12".repeat(32);

test("builds a stable, exact minor-unit commitment through a JSON round-trip", () => {
  const proof = buildBidProof(bid, network, salt);
  assert.equal(proof.amountMinor, "12345");
  assert.equal(hashBidProof(JSON.parse(JSON.stringify(proof))), hashBidProof(proof));
});

test("binds the commitment to every bid and deployment field", () => {
  const proof = buildBidProof(bid, network, salt);
  const original = hashBidProof(proof);
  const changes = {
    chainId: "1",
    contractAddress: "0x0000000000000000000000000000000000000002",
    bidId: "22",
    auctionId: "6",
    bidderId: "12",
    amountMinor: "12346",
    acceptedAt: "2026-12-31T12:00:00.654322Z",
    salt: "0x" + "34".repeat(32),
  };

  for (const [field, value] of Object.entries(changes)) {
    assert.notEqual(hashBidProof({ ...proof, [field]: value }), original, field);
  }
  assert.throws(() => hashBidProof({ ...proof, version: 2 }), /Unsupported bid proof version/);
});
