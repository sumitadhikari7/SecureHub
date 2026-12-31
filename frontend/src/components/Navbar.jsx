import { API_BASE } from "../config.js";
import "./Navbar.css";
import { useState, useEffect } from "react";
import { NavLink, Link, useLocation } from "react-router-dom";
import { FiBookmark } from "react-icons/fi";

function Navbar() {
  const location = useLocation();
  const [user, setUser] = useState(null);

  useEffect(() => {
    fetch(`${API_BASE}/api/me`, {
      credentials: "include",
    })
      .then((res) => res.json())
      .then((data) => {
        if (data.userId) {
          setUser(data);
        }
      })
      .catch((err) => console.error("Auth check failed:", err));
  }, []);

  const navItems = [
    { label: "Dashboard", path: "/dashboard" },
    { label: "Browse Auctions", path: "/browse-auction" },
    { label: "Create Auction", path: "/create-auction" },
    { label: "My Bids", path: "/my-bids" },
    { label: "My Collateral", path: "/my-collateral" },
    { label: "Watchlist", path: "/watchlist", icon: FiBookmark },
  ];

  return (
    <nav className="navbar" aria-label="Main navigation">
      <div className="logo">
        <Link to={user ? "/dashboard" : "/"}>
          <h2>SecureHub</h2>
        </Link>
      </div>

      <ul className="nav-links">
        {navItems.map(({ label, path, icon: Icon }) => {
          const current = location.pathname === path ||
            (location.pathname === "/" && path === "/browse-auction");
          return (
            <li key={path}>
              <Link
                to={path}
                className={current ? "active" : undefined}
                aria-current={current ? "page" : undefined}
                aria-label={Icon ? label : undefined}
                title={Icon ? label : undefined}
              >
                {Icon ? <Icon aria-hidden="true" /> : label}
              </Link>
            </li>
          );
        })}

        <li className="auth-link">
          <NavLink to={user ? "/profile" : "/login"}>
            {user ? user.userName : "Log in"}
          </NavLink>
        </li>
      </ul>
    </nav>
  );
}

export default Navbar;
