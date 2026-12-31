"use strict";

require("dotenv").config();

const { readFileSync } = require("node:fs");
const { getAddress } = require("ethers");
const { assertChain, createProvider, findCanonicalAnchor, readLedgerContract } = require("./network");
const { hashBidProof } = require("./commitment");

async function main() {
  const file = process.argv[2];
  const {
    BID_LEDGER_RPC_URL: rpcUrl,
    BID_LEDGER_CHAIN_ID: chainId,
    BID_LEDGER_CONTRACT: contractAddress,
  } = process.env;
  if (!file || !rpcUrl || !chainId || !contractAddress) {
    throw new Error("Set the expected bid ledger RPC URL, chain ID, and contract, and pass a receipt JSON file");
  }

  const receipt = JSON.parse(readFileSync(file, "utf8"));
  if (BigInt(receipt.proof.chainId) !== BigInt(chainId) ||
      getAddress(receipt.proof.contractAddress) !== getAddress(contractAddress)) {
    throw new Error("The receipt belongs to a different bid ledger deployment");
  }

  const commitment = hashBidProof(receipt.proof);
  if (commitment !== receipt.commitment) throw new Error("Bid proof does not match its commitment");

  const provider = createProvider(rpcUrl);
  try {
    await assertChain(provider, chainId);
    const contract = readLedgerContract(contractAddress, provider);
    const anchor = await findCanonicalAnchor(contract, commitment);
    if (!anchor || anchor.transactionHash.toLowerCase() !== receipt.transactionHash?.toLowerCase()) {
      throw new Error("The supplied transaction does not match the on-chain anchor");
    }
    console.log(JSON.stringify({ verified: true, commitment, ...anchor }, null, 2));
  } finally {
    provider.destroy();
  }
}

main().catch((error) => {
  console.error("Bid verification failed:", error.code || error.shortMessage || error.message);
  process.exitCode = 1;
});
