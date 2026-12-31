"use strict";

const { randomBytes } = require("node:crypto");
const { getAddress, Wallet, ZeroAddress } = require("ethers");
const { buildBidProof, hashBidProof } = require("./commitment");

function loadBidLedgerConfig(env = process.env) {
  if (env.BID_LEDGER_ENABLED !== "true") return null;

  const rpcUrl = env.BID_LEDGER_RPC_URL;
  const privateKey = env.BID_LEDGER_PRIVATE_KEY;
  const chainId = Number(env.BID_LEDGER_CHAIN_ID);
  const confirmations = Number(env.BID_LEDGER_CONFIRMATIONS ?? 2);

  if (!rpcUrl || !privateKey || !env.BID_LEDGER_CONTRACT ||
      !Number.isSafeInteger(chainId) || chainId < 1 ||
      !Number.isSafeInteger(confirmations) || confirmations < 1) {
    throw new Error("Bid ledger requires an RPC URL, recorder key, contract, positive chain ID, and positive confirmation count");
  }

  try {
    const url = new URL(rpcUrl);
    if (!["http:", "https:"].includes(url.protocol)) throw new Error();
    const contractAddress = getAddress(env.BID_LEDGER_CONTRACT).toLowerCase();
    if (contractAddress === ZeroAddress) throw new Error();
    const signer = new Wallet(privateKey);

    return { rpcUrl, signer, chainId: String(chainId), contractAddress, confirmations };
  } catch {
    throw new Error("Invalid bid ledger RPC URL, recorder key, or contract address");
  }
}

async function enqueueBidAnchor(client, bid, config) {
  const salt = `0x${randomBytes(32).toString("hex")}`;
  const commitment = hashBidProof(buildBidProof(bid, config, salt));

  await client.query(
    `INSERT INTO bid_chain_anchors (bid_id, chain_id, contract_address, commitment, salt)
     VALUES ($1, $2, $3, $4, $5)`,
    [bid.bid_id, config.chainId, config.contractAddress, commitment, salt],
  );
}

async function listBidAnchors(pool, auctionId, viewerId) {
  let result;
  try {
    result = await pool.query(
      `WITH recent_bids AS (
        SELECT bid_id, auction_id, bidder_id, bid_amount,
               to_char(bid_time AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS accepted_at
        FROM bids
        WHERE auction_id = $1
        ORDER BY bid_id DESC
        LIMIT 5
      )
      SELECT b.*, anchor.chain_id, anchor.contract_address, anchor.commitment, anchor.salt,
             anchor.transaction_hash, anchor.confirmed_block, anchor.confirmed_at
      FROM recent_bids b
      JOIN bid_chain_anchors anchor USING (bid_id)`,
      [auctionId],
    );
  } catch (error) {
    if (error.code === "42P01") return [];
    throw error;
  }

  return result.rows.map((row) => {
    const proof = buildBidProof(row, { chainId: row.chain_id, contractAddress: row.contract_address }, row.salt);
    const fieldsMatch = hashBidProof(proof) === row.commitment;
    const status = !fieldsMatch ? "mismatch"
      : row.confirmed_at ? "confirmed"
      : row.transaction_hash ? "submitting"
      : "pending";

    return {
      bidId: row.bid_id,
      status,
      commitment: row.commitment,
      chainId: row.chain_id,
      contractAddress: row.contract_address,
      transactionHash: row.confirmed_at ? row.transaction_hash : null,
      blockNumber: row.confirmed_block,
      ...(status === "confirmed" && viewerId != null && String(row.bidder_id) === String(viewerId) ? { proof } : {}),
    };
  });
}

module.exports = { enqueueBidAnchor, listBidAnchors, loadBidLedgerConfig };
