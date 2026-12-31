import { useEffect, useState } from "react";
import { FiDownload, FiExternalLink } from "react-icons/fi";
import "./BidHistory.css";

const statusLabels = {
  pending: "Queued for blockchain",
  submitting: "Awaiting confirmation",
  confirmed: "Anchored on blockchain",
  mismatch: "Bid no longer matches its receipt",
};

const transactionExplorers = {
  1: "https://etherscan.io/tx/",
  11155111: "https://sepolia.etherscan.io/tx/",
};

function downloadBidProof(receipt) {
  const { proof, commitment, transactionHash } = receipt;
  const blob = new Blob([JSON.stringify({ proof, commitment, transactionHash }, null, 2)], {
    type: "application/json",
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `securehub-bid-${receipt.bidId}.json`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function BidAnchor({ receipt }) {
  const { status, chainId, transactionHash, proof } = receipt;
  const explorer = transactionExplorers[chainId];

  return (
    <div className="bid-anchor">
      <span className={`bid-anchor-badge bid-anchor-badge--${status}`}>{statusLabels[status]}</span>
      {status === "confirmed" && transactionHash && (
        explorer ? (
          <a href={`${explorer}${transactionHash}`} target="_blank" rel="noreferrer">
            View transaction <FiExternalLink aria-hidden="true" />
          </a>
        ) : (
          <span className="bid-anchor-network" title={transactionHash}>
            Chain {chainId} · {transactionHash.slice(0, 10)}…
          </span>
        )
      )}
      {proof && (
        <button type="button" onClick={() => downloadBidProof(receipt)}>
          <FiDownload aria-hidden="true" /> Download proof
        </button>
      )}
    </div>
  );
}

export default function BidHistory({ apiBase, auctionId, bids }) {
  const [ledger, setLedger] = useState(null);
  const bidIds = (bids ?? []).map((bid) => bid.bid_id).filter(Boolean).join(",");

  useEffect(() => {
    if (!auctionId || !bidIds) return;

    const controller = new AbortController();
    let timer;

    async function refreshAnchors() {
      try {
        const response = await fetch(`${apiBase}/api/auctions/${auctionId}/bid-anchors`, {
          credentials: "include",
          signal: controller.signal,
        });
        if (!response.ok) throw new Error("Could not load bid receipts");
        const records = await response.json();
        if (controller.signal.aborted) return;

        setLedger({ auctionId, receipts: new Map(records.map((receipt) => [receipt.bidId, receipt])) });
        if (records.some(({ status }) => status === "pending" || status === "submitting")) {
          timer = setTimeout(refreshAnchors, 5000);
        }
      } catch {
        if (!controller.signal.aborted) timer = setTimeout(refreshAnchors, 10_000);
      }
    }

    void refreshAnchors();
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [apiBase, auctionId, bidIds]);

  if (!bids?.length) return null;

  return (
    <div className="bid-history bid-ledger-history">
      <h3>Recent bids</h3>
      <ul>
        {bids.map((bid) => {
          const receipt = ledger?.auctionId === auctionId ? ledger.receipts.get(bid.bid_id) : undefined;
          return (
            <li key={bid.bid_id ?? `${bid.bidder_name}-${bid.bid_time}`}>
              <span className="bidder">{bid.bidder_name}</span>
              <span className="amount">${bid.bid_amount}</span>
              <time className="time" dateTime={bid.bid_time}>{new Date(bid.bid_time).toLocaleString()}</time>
              {receipt && <BidAnchor receipt={receipt} />}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
