"use strict";

const { Contract, FetchRequest, JsonRpcProvider, getAddress } = require("ethers");

const BID_LEDGER_ABI = [
  "function recorder() view returns (address)",
  "function anchoredBlock(bytes32 commitment) view returns (uint256)",
  "function anchor(bytes32 commitment)",
  "event BidAnchored(bytes32 indexed commitment)",
];

function createProvider(url) {
  const request = new FetchRequest(url);
  request.timeout = 10_000;
  return new JsonRpcProvider(request, undefined, { batchMaxCount: 1 });
}

async function assertChain(provider, chainId) {
  const network = await provider.getNetwork();
  if (network.chainId !== BigInt(chainId)) {
    throw new Error("RPC network does not match the expected bid ledger chain");
  }
}

async function findCanonicalAnchor(contract, commitment) {
  const block = await contract.anchoredBlock(commitment);
  if (block === 0n) return null;

  const blockNumber = Number(block);
  const logs = await contract.queryFilter(contract.filters.BidAnchored(commitment), blockNumber, blockNumber);
  if (logs.length !== 1) throw new Error("Bid anchor event could not be verified");

  return { transactionHash: logs[0].transactionHash, blockNumber };
}

function readLedgerContract(address, runner) {
  return new Contract(getAddress(address), BID_LEDGER_ABI, runner);
}

module.exports = { assertChain, createProvider, findCanonicalAnchor, readLedgerContract };
