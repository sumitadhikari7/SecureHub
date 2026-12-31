/* eslint-disable react-hooks/exhaustive-deps */
import { API_BASE } from "../config.js";
import { useState, useEffect, useRef } from "react";
import "./Dashboard.css";
import Navbar from "../components/Navbar";
import Footer from "../components/Footer";
import AuctionImage from "../components/AuctionImage";
import AuctionPreview from "../components/AuctionPreview";
import { socket } from "../socket";
import useAuctionRooms from "../useAuctionRooms";
import { Link } from "react-router-dom";
import { FiArrowRight, FiPackage } from "react-icons/fi";
// 1. IMPORT TOAST AND TOASTER
import toast, { Toaster } from "react-hot-toast";

function toDate(value) {
  if (!value) return null;
  const normalized =
    typeof value === "string" ? value.replace(" ", "T") : value;
  const d = new Date(normalized);
  return isNaN(d.getTime()) ? null : d;
}

function AuctionTimer({ startTime, endTime, onEnded, onStarted }) {
  const formatMs = (diff) => {
    const days = Math.floor(diff / (1000 * 60 * 60 * 24));
    const hours = Math.floor((diff / (1000 * 60 * 60)) % 24);
    const minutes = Math.floor((diff / 1000 / 60) % 60);
    const seconds = Math.floor((diff / 1000) % 60);

    return days > 0
      ? `${days}d ${hours}h ${minutes}m`
      : `${hours}h ${minutes}m ${seconds}s`;
  };

  const calculateTimeLeft = () => {
    if (!endTime) {
      return { text: "No Time Set", phase: "ended" };
    }

    try {
      const start = toDate(startTime);
      const end = toDate(endTime);

      if (!start || !end) {
        return { text: "Format Error", phase: "ended" };
      }

      const now = new Date();

      if (start > now) {
        return {
          text: formatMs(start - now),
          phase: "upcoming",
        };
      }

      if (end <= now) {
        return {
          text: "Auction Ended",
          phase: "ended",
        };
      }

      return {
        text: formatMs(end - now),
        phase: "live",
      };
    } catch {
      return {
        text: "Format Error",
        phase: "ended",
      };
    }
  };

  const [state, setState] = useState(calculateTimeLeft());
  const prevPhaseRef = useRef(state.phase);

  useEffect(() => {
    const interval = setInterval(() => {
      const value = calculateTimeLeft();
      setState(value);

      if (value.phase !== prevPhaseRef.current) {
        if (value.phase === "ended" && onEnded) {
          onEnded();
        }

        if (value.phase === "live" && onStarted) {
          onStarted();
        }

        prevPhaseRef.current = value.phase;
      }
    }, 1000);

    return () => clearInterval(interval);
  }, [startTime, endTime]);

  const isEnded = state.phase === "ended";
  const isUpcoming = state.phase === "upcoming";

  return (
    <div
      className={`timer-badge ${
        isEnded ? "ended" : isUpcoming ? "upcoming" : "live"
      }`}
    >
      {isEnded
        ? "Ended"
        : isUpcoming
        ? `Starts In: ${state.text}`
        : `${state.text}`}
    </div>
  );
}

function Dashboard() {
  const [stats, setStats] = useState({
    activeAuctions: 0,
    activeBids: 0,
    watchlist: 0,
  });

  const [featuredAuctions, setFeaturedAuctions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [now, setNow] = useState(Date.now);
  const [bidInputs, setBidInputs] = useState({});
  const [endedAuctions, setEndedAuctions] = useState(() => new Set());
  const [upcomingAuctions, setUpcomingAuctions] = useState(() => new Set());
  const [selectedAuctionId, setSelectedAuctionId] = useState(null);
  const [fetchError, setFetchError] = useState(null);
  // 🆕 Tracks which auction_ids the current user has starred, so the toggle
  // button on each card renders filled/empty correctly.
  const [watchlistedIds, setWatchlistedIds] = useState(() => new Set());

  const fetchDashboardData = async () => {
    try {
      const response = await fetch(`${API_BASE}/api/dashboard`, {
        credentials: "include",
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(
          data?.message || data?.error || "Failed to load dashboard"
        );
      }

      setStats(data.stats);
      setFeaturedAuctions(data.featured);
      setFetchError(null);

      const initialBids = {};
      const initialUpcoming = new Set();
      const initialWatchlist = new Set();

      data.featured.forEach((auction) => {
        const currentPrice = Number(
          auction.current_price ?? auction.currentPrice ?? 0
        );

        const startingPrice = Number(
          auction.starting_price ?? auction.startingPrice ?? 0
        );

        initialBids[auction.auction_id] =
          currentPrice > 0 ? currentPrice + 1 : startingPrice;

        const start = toDate(auction.start_time ?? auction.startTime);

        if (start && start > new Date()) {
          initialUpcoming.add(auction.auction_id);
        }

        if (auction.is_watchlisted) {
          initialWatchlist.add(auction.auction_id);
        }
      });

      setBidInputs(initialBids);
      setUpcomingAuctions(initialUpcoming);
      setWatchlistedIds(initialWatchlist);
      setLoading(false);
    } catch (error) {
      console.error("Dashboard fetch error:", error);
      setFetchError(error.message || "Failed to load dashboard");
      setLoading(false);
    }
  };

  useEffect(() => {
    //eslint-disable-next-line 
    fetchDashboardData();
  }, []);

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  useAuctionRooms(featuredAuctions.map((item) => item.auction_id));

  useEffect(() => {
    const handleBidUpdate = ({ auction_id, current_price }) => {
      setFeaturedAuctions((prev) =>
        prev.map((a) =>
          a.auction_id === auction_id ? { ...a, current_price } : a
        )
      );

      setBidInputs((prev) => ({
        ...prev,
        [auction_id]: current_price + 1,
      }));
    };

    socket.on("bidUpdate", handleBidUpdate);
    return () => socket.off("bidUpdate", handleBidUpdate);
  }, []);

  useEffect(() => {
    const handleNewAuction = (auction) => {
      setFeaturedAuctions((prev) => [auction, ...prev]);

      setBidInputs((prev) => ({
        ...prev,
        [auction.auction_id]: Number(
          auction.starting_price ?? auction.startingPrice ?? 0
        ),
      }));

      const start = toDate(auction.start_time ?? auction.startTime);
      if (start && start > new Date()) {
        setUpcomingAuctions((prev) => new Set(prev).add(auction.auction_id));
      }

    };

    socket.on("newAuction", handleNewAuction);
    return () => socket.off("newAuction", handleNewAuction);
  }, []);
  
  const markAuctionEnded = (id) => {
    setEndedAuctions((prev) => new Set(prev).add(id));
  };

  const markAuctionStarted = (id) => {
    setUpcomingAuctions((prev) => {
      const updated = new Set(prev);
      updated.delete(id);
      return updated;
    });
  };

  const handleIncrement = (id) => {
    setBidInputs((prev) => ({
      ...prev,
      [id]: (Number(prev[id]) || 0) + 1,
    }));
  };

  const handleDecrement = (id, min) => {
    const value = Number(bidInputs[id]) || 0;
    if (value > min) {
      setBidInputs((prev) => ({
        ...prev,
        [id]: value - 1,
      }));
    }
  };

  const handleInputChange = (id, value) => {
    setBidInputs((prev) => ({
      ...prev,
      [id]: value === "" ? "" : Number(value),
    }));
  };

  const handleInputBlur = (id, min) => {
    const raw = bidInputs[id];
    const value = raw === "" || raw === undefined ? NaN : Number(raw);

    if (isNaN(value) || value < min) {
      setBidInputs((prev) => ({
        ...prev,
        [id]: min,
      }));
    }
  };

  // 2. REPLACED ALL ALERT() CALLS WITH TOAST NOTIFICATIONS
  const handlePlaceBid = async (id, title, minAllowed) => {
    if (upcomingAuctions.has(id)) {
      toast.error("Bidding has not started yet!");
      return;
    }

    if (endedAuctions.has(id)) {
      toast.error("Auction already ended.");
      return;
    }

    const amount = Number(bidInputs[id]);

    if (isNaN(amount) || amount < minAllowed) {
      toast.error(`Minimum bid is $${minAllowed}`);
      return;
    }

    try {
      const response = await fetch(`${API_BASE}/api/auctions/${id}/bid`, {
        method: "POST",
        credentials: "include",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ amount }),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.message || data.error || "Bid failed");
      }

      toast.success(`Bid of $${amount} placed on ${title}`);
      fetchDashboardData();
    } catch (error) {
      console.error(error);
      toast.error(`${error.message}`);
    }
  };

  // 🆕 Adds or removes an auction from the watchlist. e.stopPropagation()
  // keeps the click from also triggering the card's "open modal" handler.
  const handleToggleWatchlist = async (e, auctionId) => {
    e.stopPropagation();

    try {
      const response = await fetch(
        `${API_BASE}/api/watchlist/${auctionId}/toggle`,
        {
          method: "POST",
          credentials: "include",
        }
      );

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.message || "Failed to update watchlist");
      }

      setWatchlistedIds((prev) => {
        const updated = new Set(prev);
        if (data.watchlisted) {
          updated.add(auctionId);
        } else {
          updated.delete(auctionId);
        }
        return updated;
      });

      setStats((prev) => ({
        ...prev,
        watchlist: Math.max(0, prev.watchlist + (data.watchlisted ? 1 : -1)),
      }));

      toast.success(
        data.watchlisted ? "Added to your watchlist" : "Removed from watchlist"
      );
    } catch (error) {
      console.error(error);
      toast.error(error.message || "Failed to update watchlist");
    }
  };

  const renderAuctionBody = (auction, { expanded = false } = {}) => {
    const currentPrice = Number(
      auction.current_price ?? auction.currentPrice ?? 0
    );

    const startingPrice = Number(
      auction.starting_price ?? auction.startingPrice ?? 0
    );

    const minBid = currentPrice > 0 ? currentPrice + 1 : startingPrice;
    const seller = auction.seller_name ?? auction.sellerName ?? "Unknown";
    const inputValue = bidInputs[auction.auction_id] ?? minBid;

    // FIX: endedAuctions is only populated when the countdown timer
    // transitions from live -> ended WHILE the page is open. An auction
    // that was already over at page load never fires that transition, so
    // relying on the Set alone let an already-ended card's bid button
    // stay enabled until someone actually tried to bid (the backend would
    // reject it, but the button shouldn't offer it at all). Checking the
    // raw end_time directly closes that gap regardless of when it ended.
    const endTime = toDate(auction.end_time ?? auction.endTime);
    const isEnded =
      endedAuctions.has(auction.auction_id) ||
      (endTime ? endTime <= new Date() : false);
    const isUpcoming = upcomingAuctions.has(auction.auction_id);
    const isWatchlisted = watchlistedIds.has(auction.auction_id);
    // A fresh watchlist add only makes sense for something not yet over -
    // once it's ended there's nothing left to track. Items already
    // watchlisted before ending remain removable (see the star's onClick).
    const blockNewWatchlist = isEnded && !isWatchlisted;

    return (
      <>
        <div className="card-media-box">
          <button
            className={`watchlist-toggle-btn ${isWatchlisted ? "active" : ""}`}
            onClick={(e) => handleToggleWatchlist(e, auction.auction_id)}
            disabled={blockNewWatchlist}
            aria-label={
              isWatchlisted ? "Remove from watchlist" : "Add to watchlist"
            }
            title={
              blockNewWatchlist
                ? "This auction has ended — can't add to watchlist"
                : isWatchlisted
                ? "Remove from watchlist"
                : "Add to watchlist"
            }
          >
            {isWatchlisted ? "★" : "☆"}
          </button>

          <AuctionImage
            src={auction.image_url ?? auction.imageUrl}
            alt={auction.title}
            className="auction-img"
          />

          <AuctionTimer
            startTime={auction.start_time ?? auction.startTime}
            endTime={auction.end_time ?? auction.endTime}
            onEnded={() => markAuctionEnded(auction.auction_id)}
            onStarted={() => markAuctionStarted(auction.auction_id)}
          />
        </div>

        <div className="auction-info-box">
          <div className="title-row">
            <h3>
              {expanded ? auction.title : (
                <button
                  type="button"
                  className="auction-preview-trigger"
                  aria-haspopup="dialog"
                  onClick={(event) => {
                    event.stopPropagation();
                    setSelectedAuctionId(auction.auction_id);
                  }}
                >
                  {auction.title}
                </button>
              )}
            </h3>
            <span className="seller-tag">👤 {seller}</span>
          </div>

          <p className={`auction-description ${expanded ? "expanded" : ""}`}>
            {auction.description || "No description available."}
          </p>

          <div
            className="card-interactive"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="price-tag-box">
              <span>
                {currentPrice > 0 ? "Current High Bid" : "Starting Price"}
              </span>
              <strong>${currentPrice || startingPrice}</strong>
            </div>

            <div className="bid-controller">
              <button
                className="control-btn minus"
                aria-label="Decrease bid amount"
                disabled={isEnded || isUpcoming || inputValue <= minBid}
                onClick={() => handleDecrement(auction.auction_id, minBid)}
              >
                -
              </button>

              <input
                type="number"
                className="bid-number-input"
                aria-label="Bid amount"
                value={inputValue}
                disabled={isEnded || isUpcoming}
                onChange={(e) =>
                  handleInputChange(auction.auction_id, e.target.value)
                }
                onBlur={() => handleInputBlur(auction.auction_id, minBid)}
              />

              <button
                className="control-btn plus"
                aria-label="Increase bid amount"
                disabled={isEnded || isUpcoming}
                onClick={() => handleIncrement(auction.auction_id)}
              >
                +
              </button>
            </div>

            <button
              className="place-bid-btn"
              disabled={isEnded || isUpcoming}
              onClick={() =>
                handlePlaceBid(auction.auction_id, auction.title, minBid)
              }
            >
              {isEnded
                ? "Auction Ended"
                : isUpcoming
                ? "Locked Until Start"
                : "Submit Bid"}
            </button>
          </div>
        </div>
      </>
    );
  };

  const activeAuctions = featuredAuctions.filter((a) => {
    const start = toDate(a.start_time);
    const end = toDate(a.end_time);
    return start && end && start <= now && end > now;
  });

  const upcomingAuctionsList = featuredAuctions.filter((a) => {
    const start = toDate(a.start_time);
    if (!start) return false;
    const minutes = (start - now) / (1000 * 60);
    return minutes > 0 && minutes <= 30;
  });

  const recentlyEndedAuctions = featuredAuctions.filter((a) => {
    const end = toDate(a.end_time);
    if (!end) return false;
    const minutes = (now - end) / (1000 * 60);
    return minutes >= 0 && minutes <= 30;
  });

  if (loading) {
    return <div className="loading">Loading SecureHub Dashboard...</div>;
  }

  const selectedAuction = featuredAuctions.find(
    (a) => a.auction_id === selectedAuctionId
  );

  return (
    <>
      <Navbar />

      {/* 3. TOASTER CONTAINER PLACED HERE */}
      <Toaster 
        position="top-right" 
        toastOptions={{
          duration: 3000,
          style: {
            background: '#333',
            color: '#fff',
          },
        }} 
      />

      <main className="dashboard">
        <section className="hero" aria-labelledby="dashboard-title">
          <h1 id="dashboard-title">Auction dashboard</h1>
          <p>Track your bids, saved listings, and upcoming auctions.</p>
          <Link to="/browse-auction" className="hero-cta">Browse auctions</Link>
        </section>

        {fetchError && (
          <div className="fetch-error-banner">
            {fetchError}! User may not be logged in or session expired. Please log in again.
          </div>
        )}

        <section className="stats">
          <div className="card">
            <h3>Active Auctions</h3>
            <p>{stats.activeAuctions}</p>
          </div>

          <div className="card">
            <h3>My Active Bids</h3>
            <p>{stats.activeBids}</p>
          </div>

          {/* 🆕 Now a real link into the dedicated Watchlist page */}
          <Link to="/watchlist" className="card-stat-link">
            <div className="card">
              <h3>Watchlist Items</h3>
              <p>{stats.watchlist}</p>
            </div>
          </Link>
        </section>

        <div className="featured dashboard-auction-sections">
          {[
            { id: "active-auctions", title: "Active auctions", listings: activeAuctions, status: "" },
            { id: "starting-soon", title: "Starting in the next 30 minutes", listings: upcomingAuctionsList, status: "upcoming" },
            { id: "recently-ended", title: "Recently ended", listings: recentlyEndedAuctions, status: "ended" },
          ].filter(({ id, listings }) => id === "active-auctions" || listings.length > 0)
            .map(({ id, title, listings, status }) => (
              <section className="dashboard-auction-section" key={id} aria-labelledby={id}>
                <h2 id={id}>{title}</h2>
                {listings.length > 0 ? (
                  <div className="auction-container">
                    {listings.map((auction) => (
                      <article
                        key={auction.auction_id}
                        className={`auction-card ${status}`.trim()}
                        onClick={() => setSelectedAuctionId(auction.auction_id)}
                      >
                        {renderAuctionBody(auction)}
                      </article>
                    ))}
                  </div>
                ) : (
                  <div className="dashboard-empty-state">
                    <div className="dashboard-empty-icon"><FiPackage aria-hidden="true" /></div>
                    <div>
                      <h3>No live auctions right now</h3>
                      <p>Browse the marketplace for upcoming listings.</p>
                    </div>
                    <Link to="/browse-auction">Explore listings <FiArrowRight aria-hidden="true" /></Link>
                  </div>
                )}
              </section>
            ))}
        </div>
      </main>

      {selectedAuction && (
        <AuctionPreview
          title={selectedAuction.title}
          status={
            endedAuctions.has(selectedAuction.auction_id)
              ? "ended"
              : upcomingAuctions.has(selectedAuction.auction_id) ? "upcoming" : ""
          }
          onClose={() => setSelectedAuctionId(null)}
        >
          {renderAuctionBody(selectedAuction, { expanded: true })}
        </AuctionPreview>
      )}

      <Footer />
    </>
  );
}

export default Dashboard;
