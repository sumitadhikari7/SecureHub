"use strict";

const { Transaction } = require("ethers");
const { assertChain, createProvider, findCanonicalAnchor, readLedgerContract } = require("./network");

const POLL_MS = 2000;
const LOCK_NAMESPACE = 628512;
const LOCK_ID = 1;

function startBidAnchorWorker(pool, config) {
  const provider = createProvider(config.rpcUrl);
  const signer = config.signer.connect(provider);
  const contract = readLedgerContract(config.contractAddress, signer);
  let busy = false;

  async function defer(client, bidId, seconds) {
    await client.query(
      `UPDATE bid_chain_anchors SET next_attempt_at = NOW() + $2 * INTERVAL '1 second'
       WHERE bid_id = $1`,
      [bidId, seconds],
    );
  }

  async function processAnchor(client, job) {
    await assertChain(provider, config.chainId);

    const anchor = await findCanonicalAnchor(contract, job.commitment);
    if (anchor) {
      const confirmations = await provider.getBlockNumber() - anchor.blockNumber + 1;
      if (confirmations < config.confirmations) return defer(client, job.bid_id, 3);

      await client.query(
        `UPDATE bid_chain_anchors
         SET transaction_hash = $2, confirmed_block = $3, confirmed_at = NOW(), signed_transaction = NULL
         WHERE bid_id = $1`,
        [job.bid_id, anchor.transactionHash, anchor.blockNumber],
      );
      return;
    }

    if (job.signed_transaction) {
      const mined = await provider.getTransactionReceipt(job.transaction_hash);
      if (mined?.status === 0) {
        const confirmations = await provider.getBlockNumber() - mined.blockNumber + 1;
        if (confirmations < config.confirmations) return defer(client, job.bid_id, 3);

        await client.query(
          `UPDATE bid_chain_anchors
           SET transaction_hash = NULL, signed_transaction = NULL, next_attempt_at = NOW() + INTERVAL '30 seconds'
           WHERE bid_id = $1`,
          [job.bid_id],
        );
        console.warn("Bid ledger transaction reverted", job.bid_id);
        return;
      }

      if (mined) throw new Error("Recorded commitment is missing from the contract");
      if (!(await provider.getTransaction(job.transaction_hash))) {
        await provider.broadcastTransaction(job.signed_transaction);
      }
    } else {
      if ((await contract.recorder()).toLowerCase() !== signer.address.toLowerCase()) {
        throw new Error("The configured wallet is not the contract recorder");
      }

      const request = await contract.anchor.populateTransaction(job.commitment);
      const populated = await signer.populateTransaction(request);
      const signedTransaction = await signer.signTransaction(populated);
      const hash = Transaction.from(signedTransaction).hash;

      // Persist the signed transaction before broadcasting. A restart or
      // an ambiguous RPC response will retry the same transaction hash.
      await client.query(
        `UPDATE bid_chain_anchors SET signed_transaction = $2, transaction_hash = $3 WHERE bid_id = $1`,
        [job.bid_id, signedTransaction, hash],
      );
      await provider.broadcastTransaction(signedTransaction);
    }

    await defer(client, job.bid_id, 3);
  }

  async function poll() {
    if (busy) return;
    busy = true;
    let client;
    let locked = false;
    let unlockError;
    try {
      client = await pool.connect();
      const lock = await client.query("SELECT pg_try_advisory_lock($1, $2) AS locked", [LOCK_NAMESPACE, LOCK_ID]);
      locked = lock.rows[0].locked;
      if (!locked) return;

      // Keep one signed transaction in flight for the recorder so
      // multiple app instances cannot issue conflicting wallet nonces.
      const result = await client.query(
        `SELECT bid_id, commitment, transaction_hash, signed_transaction, attempts, next_attempt_at <= NOW() AS due
         FROM bid_chain_anchors
         WHERE chain_id = $1 AND contract_address = $2 AND confirmed_at IS NULL
           AND (signed_transaction IS NOT NULL OR next_attempt_at <= NOW())
         ORDER BY (signed_transaction IS NOT NULL) DESC, next_attempt_at, bid_id
         LIMIT 1`,
        [config.chainId, config.contractAddress],
      );

      const job = result.rows[0];
      if (!job?.due) return;
      try {
        await processAnchor(client, job);
      } catch (error) {
        const delay = Math.min(300, 5 * 2 ** Math.min(job.attempts, 6));
        await client.query(
          `UPDATE bid_chain_anchors SET attempts = attempts + 1, next_attempt_at = NOW() + $2 * INTERVAL '1 second'
           WHERE bid_id = $1`,
          [job.bid_id, delay],
        );
        console.warn("Bid anchor will be retried", job.bid_id, error.code || error.message.split("\n")[0]);
      }
    } catch (error) {
      console.error("Bid ledger worker could not poll the queue", error.code || error.name);
    } finally {
      if (locked) {
        try {
          await client.query("SELECT pg_advisory_unlock($1, $2)", [LOCK_NAMESPACE, LOCK_ID]);
        } catch (error) {
          unlockError = error;
        }
      }
      client?.release(unlockError);
      busy = false;
    }
  }

  const timer = setInterval(poll, POLL_MS);
  timer.unref();
  void poll();
}

module.exports = { startBidAnchorWorker };
