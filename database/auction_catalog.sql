BEGIN;

ALTER TABLE auctions
    ADD COLUMN IF NOT EXISTS category TEXT,
    ADD COLUMN IF NOT EXISTS item_condition TEXT;

CREATE INDEX IF NOT EXISTS idx_bids_auction_bid ON bids (auction_id, bid_id);
CREATE INDEX IF NOT EXISTS idx_bids_bidder_time ON bids (bidder_id, bid_time);

COMMIT;
