import { useEffect, useState } from "react";
import { Navigate, useLocation } from "react-router-dom";
import { API_BASE } from "../config.js";

export default function ProtectedRoute({ children }) {
  const location = useLocation();
  const [session, setSession] = useState("loading");
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    fetch(`${API_BASE}/api/me`, {
      credentials: "include",
      signal: controller.signal,
    })
      .then((response) => {
        if (response.status === 401) return "signed-out";
        if (!response.ok) throw new Error("Session check failed");
        return "signed-in";
      })
      .then((status) => setSession(status))
      .catch((error) => {
        if (error.name !== "AbortError") setSession("unavailable");
      });
    return () => controller.abort();
  }, [attempt]);

  if (session === "loading") return <p role="status">Checking your session…</p>;

  if (session === "unavailable") {
    return (
      <div className="session-notice" role="alert">
        <p>Could not check your session. Please try again.</p>
        <button type="button" onClick={() => {
          setSession("loading");
          setAttempt((count) => count + 1);
        }}>Try again</button>
      </div>
    );
  }

  if (session === "signed-out") {
    return <Navigate to="/login" replace state={{ returnTo: location }} />;
  }

  return children;
}
