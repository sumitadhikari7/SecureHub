"use strict";

require("dotenv").config();

const { readFileSync } = require("node:fs");
const { join } = require("node:path");
const solc = require("solc");
const { ContractFactory, Wallet, getAddress } = require("ethers");
const { assertChain, createProvider } = require("./network");

async function main() {
  const { BID_LEDGER_RPC_URL: url, BID_LEDGER_CHAIN_ID: chainId, BID_LEDGER_PRIVATE_KEY: key } = process.env;
  if (!url || !chainId || !key) {
    throw new Error("Set BID_LEDGER_RPC_URL, BID_LEDGER_CHAIN_ID, and BID_LEDGER_PRIVATE_KEY");
  }

  const input = {
    language: "Solidity",
    sources: { "BidLedger.sol": { content: readFileSync(join(__dirname, "BidLedger.sol"), "utf8") } },
    settings: {
      evmVersion: "paris",
      outputSelection: { "*": { "*": ["abi", "evm.bytecode.object"] } },
    },
  };
  const output = JSON.parse(solc.compile(JSON.stringify(input)));
  const failures = output.errors?.filter((entry) => entry.severity === "error") ?? [];
  if (failures.length) throw new Error(failures.map((entry) => entry.formattedMessage).join("\n"));

  const provider = createProvider(url);
  try {
    await assertChain(provider, chainId);
    const wallet = new Wallet(key, provider);
    const recorder = getAddress(process.env.BID_LEDGER_RECORDER_ADDRESS || wallet.address);
    const { abi, evm } = output.contracts["BidLedger.sol"].BidLedger;
    const contract = await new ContractFactory(abi, evm.bytecode.object, wallet).deploy(recorder);
    const transaction = contract.deploymentTransaction();
    const receipt = await transaction.wait(1, 120_000);
    if (!receipt || receipt.status !== 1) throw new Error("Contract deployment was not confirmed");

    console.log(JSON.stringify({
      chainId,
      contractAddress: await contract.getAddress(),
      recorder,
      transactionHash: transaction.hash,
    }, null, 2));
  } finally {
    provider.destroy();
  }
}

main().catch((error) => {
  console.error("Bid ledger deployment failed:", error.code || error.shortMessage || error.message);
  process.exitCode = 1;
});
