import { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { FiArrowDown, FiArrowUpRight, FiClock, FiPackage, FiSearch, FiStar } from "react-icons/fi";
import toast, { Toaster } from "react-hot-toast";
import auctionOptions from "../../../shared/auctionOptions.json";
import heroImage from "../assets/marketplace-hero.webp";
import AuctionImage from "../components/AuctionImage";
import Navbar from "../components/Navbar";
import Footer from "../components/Footer";
import { socket } from "../socket";
import "./BrowseAuction.css";

const API_BASE = import.meta.env.VITE_API_URL || "http://localhost:5000";
const { categories, conditions } = auctionOptions;
const statusLabels = { active: "Live", upcoming: "Upcoming", ended: "Ended" };
const statusOrder = { active: 0, upcoming: 1, ended: 2 };
const formatPrice = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });
const formatDate = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" });

function getStatus(auction, now) {
  if (now >= Date.parse(auction.end_time)) return "ended";
  if (now < Date.parse(auction.start_time)) return "upcoming";
  return "active";
}

function BrowseAuction() {
  const [auctions, setAuctions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [reload, setReload] = useState(0);
  const [searchTerm, setSearchTerm] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [categoryFilter, setCategoryFilter] = useState("all");
  const [watchlistedIds, setWatchlistedIds] = useState(() => new Set());
  const [pendingIds, setPendingIds] = useState(() => new Set());
  const [isLoggedIn, setIsLoggedIn] = useState(false);
  const [now, setNow] = useState(Date.now);
  const loginDialog = useRef(null);
  const navigate = useNavigate();

  useEffect(() => {
    const controller = new AbortController();

    async function loadAuctions() {
      try {
        const response = await fetch(`${API_BASE}/api/auctions`, { signal: controller.signal });
        if (!response.ok) throw new Error("Failed to load auctions");

        const listings = await response.json();
        setAuctions((previous) => {
          const loadedIds = new Set(listings.map((item) => item.auction_id));
          return [...listings, ...previous.filter((item) => !loadedIds.has(item.auction_id))];
        });
      } catch (error) {
        if (error.name !== "AbortError") setError("Auctions couldn’t be loaded. Please try again.");
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }

    loadAuctions();
    return () => controller.abort();
  }, [reload]);

  useEffect(() => {
    const controller = new AbortController();

    async function loadAccount() {
      const options = { credentials: "include", signal: controller.signal };
      try {
        const response = await fetch(`${API_BASE}/api/me`, options);
        if (!response.ok || !(await response.json()).userId) return;

        setIsLoggedIn(true);
        const watchlist = await fetch(`${API_BASE}/api/watchlist`, options);
        if (watchlist.ok) {
          setWatchlistedIds(new Set((await watchlist.json()).map((item) => item.auction_id)));
        }
      } catch (error) {
        if (error.name !== "AbortError") console.error("Could not load account state:", error);
      }
    }

    loadAccount();
    return () => controller.abort();
  }, []);

  const auctionIds = auctions.map((item) => item.auction_id).join(",");
  useEffect(() => {
    if (!isLoggedIn || !auctionIds) return;
    const ids = auctionIds.split(",");
    const join = () => ids.forEach((id) => socket.emit("joinAuction", id));

    if (socket.connected) join();
    socket.on("connect", join);

    return () => {
      socket.off("connect", join);
      if (socket.connected) ids.forEach((id) => socket.emit("leaveAuction", id));
    };
  }, [auctionIds, isLoggedIn]);

  useEffect(() => {
    function handleBidUpdate({ auction_id, current_price }) {
      setAuctions((previous) =>
        previous.map((item) => item.auction_id === auction_id ? { ...item, current_price } : item)
      );
    }

    function handleNewAuction(auction) {
      setAuctions((previous) =>
        previous.some((item) => item.auction_id === auction.auction_id)
          ? previous
          : [auction, ...previous]
      );
    }

    socket.on("bidUpdate", handleBidUpdate);
    socket.on("newAuction", handleNewAuction);
    return () => {
      socket.off("bidUpdate", handleBidUpdate);
      socket.off("newAuction", handleNewAuction);
    };
  }, []);

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  async function toggleWatchlist(auctionId) {
    if (!isLoggedIn) {
      loginDialog.current.showModal();
      return;
    }

    setPendingIds((previous) => new Set(previous).add(auctionId));
    try {
      const response = await fetch(`${API_BASE}/api/watchlist/${auctionId}/toggle`, {
        method: "POST",
        credentials: "include",
      });
      if (response.status === 401) {
        setIsLoggedIn(false);
        loginDialog.current.showModal();
        return;
      }

      const data = await response.json();
      if (!response.ok) throw new Error(data.message || "Could not update your watchlist.");

      setWatchlistedIds((previous) => {
        const updated = new Set(previous);
        if (data.watchlisted) updated.add(auctionId);
        else updated.delete(auctionId);
        return updated;
      });
      toast.success(data.watchlisted ? "Added to watchlist" : "Removed from watchlist");
    } catch (error) {
      toast.error(error.message);
    } finally {
      setPendingIds((previous) => {
        const updated = new Set(previous);
        updated.delete(auctionId);
        return updated;
      });
    }
  }

  function clearFilters() {
    setSearchTerm("");
    setCategoryFilter("all");
    setStatusFilter("all");
  }

  const search = searchTerm.trim().toLowerCase();
  const hasFilters = Boolean(search || categoryFilter !== "all" || statusFilter !== "all");
  const visibleAuctions = auctions
    .map((item) => ({ ...item, status: getStatus(item, now) }))
    .filter((item) =>
      (statusFilter === "all" || item.status === statusFilter) &&
      (categoryFilter === "all" || item.category === categoryFilter) &&
      [item.title, item.description, categories[item.category], conditions[item.item_condition]]
        .some((value) => value?.toLowerCase().includes(search))
    )
    .sort((left, right) => {
      const order = statusOrder[left.status] - statusOrder[right.status];
      if (order) return order;
      if (left.status === "upcoming") return Date.parse(left.start_time) - Date.parse(right.start_time);
      if (left.status === "ended") return Date.parse(right.end_time) - Date.parse(left.end_time);
      return Date.parse(left.end_time) - Date.parse(right.end_time);
    });

  return (
    <>
      <Navbar />
      <Toaster position="top-right" />

      <main className="browse-page">
        <section className="market-hero" aria-labelledby="market-title">
          <div className="market-hero-copy">
            <h1 id="market-title">Browse auctions</h1>
            <p>Explore items from sellers and place your bid when an auction goes live.</p>
            <div className="market-hero-actions">
              <a href="#auction-listings">Explore listings <FiArrowDown aria-hidden="true" /></a>
              <Link to={isLoggedIn ? "/create-auction" : "/login"}>
                List an item <FiArrowUpRight aria-hidden="true" />
              </Link>
            </div>
          </div>
          <img className="market-hero-image" src={heroImage} alt="" fetchPriority="high" />
        </section>

        <section className="market-listings" id="auction-listings" aria-labelledby="listings-title">
          <div className="market-section-heading">
            <h2 id="listings-title">Auction listings</h2>
            <p aria-live="polite">
              {!loading && !error && `${visibleAuctions.length} ${visibleAuctions.length === 1 ? "listing" : "listings"}`}
            </p>
          </div>

          <div className="market-filters">
            <label>
              Search
              <span className="market-search">
                <FiSearch aria-hidden="true" />
                <input
                  type="search"
                  placeholder="Search by item or keyword"
                  value={searchTerm}
                  onChange={(event) => setSearchTerm(event.target.value)}
                />
              </span>
            </label>
            <label>
              Category
              <select value={categoryFilter} onChange={(event) => setCategoryFilter(event.target.value)}>
                <option value="all">All categories</option>
                {Object.entries(categories).map(([value, label]) => (
                  <option key={value} value={value}>{label}</option>
                ))}
              </select>
            </label>
            <label>
              Status
              <select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)}>
                <option value="all">All statuses</option>
                {Object.entries(statusLabels).map(([value, label]) => (
                  <option key={value} value={value}>{label}</option>
                ))}
              </select>
            </label>
          </div>

          {loading ? (
            <p className="market-state" role="status">Loading auctions…</p>
          ) : error ? (
            <div className="market-state">
              <p role="alert">{error}</p>
              <button type="button" onClick={() => {
                setError("");
                setLoading(true);
                setReload((count) => count + 1);
              }}>Try again</button>
            </div>
          ) : visibleAuctions.length ? (
            <div className="market-grid">
              {visibleAuctions.map((item) => {
                const saved = watchlistedIds.has(item.auction_id);
                const unavailable = item.status === "ended" && !saved;
                const date = item.status === "upcoming" ? item.start_time : item.end_time;
                const dateLabel = { active: "Ends", upcoming: "Starts", ended: "Ended" }[item.status];
                const priceLabel = { active: "Current price", upcoming: "Starting price", ended: "Final price" }[item.status];
                const watchlistLabel = saved ? "Remove from watchlist" : "Add to watchlist";

                return (
                  <article className="market-card" key={item.auction_id}>
                    <div className="market-card-media">
                      <AuctionImage src={item.image_url} alt={item.title} className="market-card-image" />
                      <span className={`market-status market-status--${item.status}`}>{statusLabels[item.status]}</span>
                      <button
                        type="button"
                        className="market-watch"
                        onClick={() => toggleWatchlist(item.auction_id)}
                        disabled={unavailable || pendingIds.has(item.auction_id)}
                        aria-pressed={saved}
                        aria-label={`${watchlistLabel}: ${item.title}`}
                        title={unavailable ? "Auction ended" : watchlistLabel}
                      >
                        <FiStar aria-hidden="true" />
                      </button>
                    </div>
                    <div className="market-card-body">
                      <p className="market-specs">
                        {[categories[item.category], conditions[item.item_condition]].filter(Boolean).join(" · ")}
                      </p>
                      <h3>{item.title}</h3>
                      <p className="market-card-price">
                        <span>{priceLabel}</span>
                        <strong>{formatPrice.format(item.current_price ?? item.starting_price)}</strong>
                      </p>
                      <p className="market-card-date">
                        <FiClock aria-hidden="true" />
                        {dateLabel} <time dateTime={date}>{formatDate.format(new Date(date))}</time>
                      </p>
                      <button type="button" className="market-card-link" onClick={() => {
                        if (isLoggedIn) navigate(`/auction/${item.auction_id}`);
                        else loginDialog.current.showModal();
                      }}>
                        View auction <FiArrowUpRight aria-hidden="true" />
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          ) : (
            <div className="market-state">
              <span className="market-state-icon"><FiPackage aria-hidden="true" /></span>
              <h3>{hasFilters ? "No matching auctions" : "No auctions listed yet"}</h3>
              <p>{hasFilters ? "Try another search or clear your filters." : "Seller listings will appear here as soon as they’re published."}</p>
              {hasFilters && <button type="button" onClick={clearFilters}>Clear filters</button>}
            </div>
          )}
        </section>

        <dialog className="market-dialog" ref={loginDialog} aria-labelledby="market-login-title">
          <h2 id="market-login-title">Log in to continue</h2>
          <p>Log in to view auction details, save items, or place a bid.</p>
          <div className="market-dialog-actions">
            <form method="dialog"><button type="submit" autoFocus>Cancel</button></form>
            <Link to="/login">Log in <FiArrowUpRight aria-hidden="true" /></Link>
          </div>
        </dialog>
      </main>

      <Footer />
    </>
  );
}

export default BrowseAuction;
