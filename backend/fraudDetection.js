"use strict";

const MODEL = require("../machine-learning/shill_model.json");

const DAYS_IN_MS = 24 * 60 * 60 * 1000;
const HISTORY_PRIOR_WEIGHT = 3;
const RECENT_OUTBID_COUNT = 3;
const winningRatioMean = MODEL.scaler_mean[MODEL.features.indexOf("Winning_Ratio")];

function scoreBid(features) {
  const logit = MODEL.features.reduce((sum, name, index) => {
    const value = features[name];
    if (!Number.isFinite(value)) throw new TypeError(`Invalid fraud feature: ${name}`);

    const scaled = (value - MODEL.scaler_mean[index]) / MODEL.scaler_scale[index];
    return sum + scaled * MODEL.coef[index];
  }, MODEL.intercept);

  return 1 / (1 + Math.exp(-logit));
}

function outbidPenalty(current, previous, earlier, startingPrice) {
  const elapsed = new Date(current.bid_time).getTime() - new Date(previous.bid_time).getTime();
  const rapid = elapsed >= 0 && elapsed <= 15_000;
  const currentPrice = Number(current.bid_amount);
  const previousPrice = Number(previous.bid_amount);
  const increase = currentPrice - previousPrice;
  const minimumIncrease = Math.max(startingPrice * 0.05, 5);

  let escalation = previousPrice > 0 && increase >= minimumIncrease
    ? currentPrice / previousPrice
    : 0;

  if (escalation < 2 && earlier) {
    const previousIncrease = previousPrice - Number(earlier.bid_amount);
    if (previousIncrease >= Math.max(previousPrice * 0.02, 2)) {
      escalation = increase / previousIncrease;
    }
  }

  const pricePenalty = escalation >= 3 ? 0.7 : escalation >= 2 ? 0.3 : 0;
  return Math.min(1, pricePenalty + (rapid ? 0.3 : 0));
}

async function computeFeatures(client, { auctionId, bidderId, bidId }) {
  // An auction's row lock serializes accepted bids. The recorded bid ID
  // therefore anchors the auction snapshot even when scoring runs later.
  const snapshot = await client.query(
    `SELECT bid.bidder_id, bid.bid_amount, bid.bid_time,
            auction.starting_price, auction.start_time, auction.end_time
     FROM bids target
     JOIN auctions auction ON auction.auction_id = target.auction_id
     JOIN bids bid ON bid.auction_id = target.auction_id AND bid.bid_id <= target.bid_id
     WHERE target.bid_id = $1 AND target.auction_id = $2 AND target.bidder_id = $3
     ORDER BY bid.bid_id`,
    [bidId, auctionId, bidderId]
  );
  const bids = snapshot.rows;
  const target = bids.at(-1);
  if (!target) return null;

  const start = new Date(target.start_time).getTime();
  const duration = new Date(target.end_time).getTime() - start;
  if (!Number.isFinite(duration) || duration <= 0) return null;

  const historical = await client.query(
    `WITH target AS (
        SELECT bid.bid_time, bid.bid_id, bid.auction_id, auction.seller_id
        FROM bids bid
        JOIN auctions auction ON auction.auction_id = bid.auction_id
        WHERE bid.bid_id = $1
     ),
     participation AS (
        SELECT bid.auction_id, COUNT(*) AS bid_count, MAX(bid.bid_amount) AS highest_bid
        FROM bids bid CROSS JOIN target
        WHERE bid.bidder_id = $2
          AND (bid.bid_time, bid.bid_id) <= (target.bid_time, target.bid_id)
        GROUP BY bid.auction_id
     ),
     outcomes AS (
        SELECT auction.seller_id = target.seller_id AS same_seller,
               CASE WHEN auction.auction_id <> target.auction_id AND auction.end_time <= target.bid_time
                 THEN participation.bid_count * 10 > (
                   SELECT COUNT(*) FROM bids
                   WHERE auction_id = auction.auction_id
                     AND bid_time <= target.bid_time
                 )
                 ELSE false
               END AS eligible,
               COALESCE(auction.winner_id = $2, participation.highest_bid = auction.current_price) AS won
        FROM participation
        JOIN auctions auction ON auction.auction_id = participation.auction_id
        CROSS JOIN target
     )
     SELECT COUNT(*) AS participated,
            COUNT(*) FILTER (WHERE same_seller) AS same_seller,
            COUNT(*) FILTER (WHERE eligible) AS eligible,
            COUNT(*) FILTER (WHERE eligible AND NOT won) AS losses
     FROM outcomes`,
    [bidId, bidderId]
  );
  const { participated, same_seller, eligible, losses } = historical.rows[0];

  const targetBidder = Number(bidderId);
  const myBids = bids.filter((bid) => Number(bid.bidder_id) === targetBidder);
  const recentPenalties = [];
  const startingPrice = Number(target.starting_price);
  for (let index = bids.length - 1; index > 0 && recentPenalties.length < RECENT_OUTBID_COUNT; index--) {
    const current = bids[index];
    const previous = bids[index - 1];
    if (Number(current.bidder_id) === targetBidder && Number(previous.bidder_id) !== targetBidder) {
      recentPenalties.push(outbidPenalty(current, previous, bids[index - 2], startingPrice));
    }
  }

  const elapsedFraction = (bid) => {
    const elapsed = new Date(bid.bid_time).getTime() - start;
    return Math.max(0, Math.min(1, elapsed / duration));
  };

  return {
    Bidder_Tendency: Number(participated) > 1 ? Number(same_seller) / Number(participated) : 0,
    Bidding_Ratio: myBids.length / bids.length,
    Successive_Outbidding: recentPenalties.reduce((sum, penalty) => sum + penalty, 0) /
      Math.max(recentPenalties.length, 1),
    Last_Bidding: elapsedFraction(target),
    Auction_Bids: bids.length / (bids.length + 5),
    Starting_Price_Average: startingPrice / Math.max(Number(target.bid_amount), startingPrice, 1),
    Early_Bidding: elapsedFraction(myBids[0]),
    // The training feature measures losses among auctions with substantial
    // participation. Shrink sparse histories toward the training mean.
    Winning_Ratio: (Number(losses) + HISTORY_PRIOR_WEIGHT * winningRatioMean) /
      (Number(eligible) + HISTORY_PRIOR_WEIGHT),
    Auction_Duration: duration / DAYS_IN_MS,
  };
}

module.exports = { scoreBid, computeFeatures, MODEL };
