import { API_BASE } from "../config.js";
import { useState } from "react";
import { FiImage } from "react-icons/fi";
import "./AuctionImage.css";

function ListingImage({ url, alt, className }) {
  const [failed, setFailed] = useState(false);

  if (!url || failed) {
    return (
      <div className={`auction-photo-empty ${className}`}>
        <FiImage aria-hidden="true" />
        <span>No photo available</span>
      </div>
    );
  }

  return (
    <img
      className={className}
      src={url}
      alt={alt}
      loading="lazy"
      onError={() => setFailed(true)}
    />
  );
}

export default function AuctionImage({ src, alt, className = "" }) {
  const url = src?.startsWith("/uploads/") ? `${API_BASE}${src}` : src;

  return <ListingImage key={url} url={url} alt={alt} className={className} />;
}
