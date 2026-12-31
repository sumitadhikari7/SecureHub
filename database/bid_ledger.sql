BEGIN;

CREATE TABLE IF NOT EXISTS bid_chain_anchors (
    bid_id INTEGER PRIMARY KEY REFERENCES bids(bid_id) ON DELETE CASCADE,
    chain_id TEXT NOT NULL CHECK (chain_id ~ '^[1-9][0-9]*$'),
    contract_address TEXT NOT NULL CHECK (contract_address ~ '^0x[0-9a-f]{40}$'),
    commitment TEXT NOT NULL UNIQUE CHECK (commitment ~ '^0x[0-9a-f]{64}$'),
    salt TEXT NOT NULL CHECK (salt ~ '^0x[0-9a-f]{64}$'),
    signed_transaction TEXT,
    transaction_hash TEXT CHECK (transaction_hash ~ '^0x[0-9a-f]{64}$'),
    confirmed_block BIGINT,
    confirmed_at TIMESTAMPTZ,
    attempts INTEGER NOT NULL DEFAULT 0,
    next_attempt_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CHECK (
        (confirmed_at IS NULL AND confirmed_block IS NULL
         AND (signed_transaction IS NULL) = (transaction_hash IS NULL))
        OR (confirmed_at IS NOT NULL AND confirmed_block IS NOT NULL
            AND transaction_hash IS NOT NULL AND signed_transaction IS NULL)
    )
);

CREATE INDEX IF NOT EXISTS idx_bid_chain_anchors_pending
    ON bid_chain_anchors (chain_id, contract_address, next_attempt_at, bid_id)
    WHERE confirmed_at IS NULL;

COMMIT;
