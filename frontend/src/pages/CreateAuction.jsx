import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import toast, { Toaster } from "react-hot-toast";
import auctionOptions from "../../../shared/auctionOptions.json";
import Footer from "../components/Footer";
import Navbar from "../components/Navbar";
import "./CreateAuction.css";

const API_BASE = import.meta.env.VITE_API_URL || "http://localhost:5000";

function CreateAuction() {
  const navigate = useNavigate();
  const [imagePreview, setImagePreview] = useState("");
  const [startTime, setStartTime] = useState("");
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    return () => {
      if (imagePreview) URL.revokeObjectURL(imagePreview);
    };
  }, [imagePreview]);

  function startNow() {
    const now = new Date();
    const localTime = new Date(now.getTime() - now.getTimezoneOffset() * 60_000);
    setStartTime(localTime.toISOString().slice(0, 16));
  }

  async function handleSubmit(event) {
    event.preventDefault();
    if (submitting) return;

    const form = new FormData(event.currentTarget);
    const starts = new Date(form.get("startTime"));
    const ends = new Date(form.get("endTime"));
    const now = Date.now();

    if (!Number.isFinite(+starts) || +starts < now - 60_000) {
      toast.error("Choose a start time now or in the future.");
      return;
    }
    if (!Number.isFinite(+ends) || ends <= starts || +ends <= now) {
      toast.error("Choose an end time after the start time.");
      return;
    }

    form.set("startTime", starts.toISOString());
    form.set("endTime", ends.toISOString());
    setSubmitting(true);
    try {
      const response = await fetch(`${API_BASE}/api/auctions`, {
        method: "POST",
        credentials: "include",
        body: form,
      });
      const auction = await response.json();
      if (!response.ok) throw new Error(auction.message || "Could not create the auction.");
      navigate(`/auction/${auction.auction_id}`);
    } catch (error) {
      toast.error(error.message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <>
      <Navbar />
      <Toaster position="top-right" />

      <main className="create-auction">
        <header className="create-auction-hero">
          <h1>Create auction</h1>
          <p>Describe your item and schedule bidding.</p>
        </header>

        <div className="create-auction-form-section">
          <form className="create-auction-form" onSubmit={handleSubmit}>
            <label htmlFor="title">Item title</label>
            <input id="title" name="title" type="text" maxLength={255} required />

            <div className="form-group">
              <div className="form-field">
                <label htmlFor="category">Category</label>
                <select id="category" name="category" defaultValue="" required>
                  <option value="" disabled>Choose a category</option>
                  {Object.entries(auctionOptions.categories).map(([value, label]) => (
                    <option key={value} value={value}>{label}</option>
                  ))}
                </select>
              </div>
              <div className="form-field">
                <label htmlFor="item-condition">Condition</label>
                <select id="item-condition" name="itemCondition" defaultValue="" required>
                  <option value="" disabled>Choose a condition</option>
                  {Object.entries(auctionOptions.conditions).map(([value, label]) => (
                    <option key={value} value={value}>{label}</option>
                  ))}
                </select>
              </div>
            </div>

            <label htmlFor="description">Description</label>
            <textarea id="description" name="description" rows={4} required />

            <label htmlFor="image">Item photo (optional)</label>
            <input
              id="image"
              name="image"
              type="file"
              accept="image/*"
              onChange={(event) => {
                const file = event.target.files[0];
                setImagePreview(file ? URL.createObjectURL(file) : "");
              }}
            />
            {imagePreview && <img src={imagePreview} alt="Listing photo preview" className="image-preview" />}

            <label htmlFor="starting-price">Starting price (USD)</label>
            <input id="starting-price" name="startingPrice" type="number" min="0" max="9999999999.99" step="0.01" required />

            <div className="form-group">
              <div className="form-field">
                <label htmlFor="start-time">Start time</label>
                <input
                  id="start-time"
                  name="startTime"
                  type="datetime-local"
                  value={startTime}
                  onChange={(event) => setStartTime(event.target.value)}
                  required
                />
                <button type="button" onClick={startNow} className="start-now-btn">Start now</button>
              </div>
              <div className="form-field">
                <label htmlFor="end-time">End time</label>
                <input id="end-time" name="endTime" type="datetime-local" min={startTime} required />
              </div>
            </div>

            <button type="submit" className="submit-btn" disabled={submitting}>
              {submitting ? "Publishing…" : "Publish auction"}
            </button>
          </form>
        </div>
      </main>

      <Footer />
    </>
  );
}

export default CreateAuction;
