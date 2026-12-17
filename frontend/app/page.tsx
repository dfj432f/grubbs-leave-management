"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { api, getUser, User } from "./lib/api";

export default function LoginPage() {
  const router = useRouter();
  const [portal, setPortal] = useState<"employee" | "hr" | null>(null);
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [forgotMode, setForgotMode] = useState(false);
  const [requestSent, setRequestSent] = useState(false);
  const [requestMessage, setRequestMessage] = useState("");

  useEffect(() => {
    if (getUser()) router.replace("/dashboard");
  }, [router]);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setLoading(true);
    setError("");
    try {
      const data = await api<{ access: string; refresh: string; user: User }>("/auth/login/", {
        method: "POST",
        body: JSON.stringify({ username, password }),
      });
      window.localStorage.setItem("leave_access", data.access);
      window.localStorage.setItem("leave_refresh", data.refresh);
      window.localStorage.setItem("leave_user", JSON.stringify(data.user));
      if (portal && data.user.role !== portal) {
        window.localStorage.removeItem("leave_access");
        window.localStorage.removeItem("leave_refresh");
        window.localStorage.removeItem("leave_user");
        setError(`This account is for the ${data.user.role} portal.`);
        return;
      }
      router.push("/dashboard");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Sign in failed");
    } finally {
      setLoading(false);
    }
  }

  async function requestPasswordHelp(event: React.FormEvent) {
    event.preventDefault();
    setLoading(true);
    setError("");
    try {
      const result = await api<{ detail: string }>("/auth/forgot-password/", {
        method: "POST",
        body: JSON.stringify({ username }),
      });
      setRequestSent(true);
      setError("");
      setRequestMessage(result.detail);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not send request");
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="login-shell">
      {portal ? (
        <section className="login-card" aria-labelledby="login-title">
          <button
            className="portal-back"
            type="button"
            onClick={() => {
              setPortal(null);
              setError("");
              setForgotMode(false);
              setRequestSent(false);
            }}
          >
            ← All portals
          </button>
          <div className="brand-mark" aria-hidden="true">G</div>
          <p className="eyebrow">{portal === "employee" ? "Employee portal" : "HR department"}</p>
          <h1 id="login-title">{portal === "employee" ? "Request leave" : "Manage leave"}</h1>
          <p className="muted">
            {portal === "employee"
              ? "Sign in to submit and track your time off."
              : "Sign in to manage employees and leave requests."}
          </p>

          {forgotMode ? (
            <section aria-labelledby="forgot-title">
              <h2 id="forgot-title">Request password help</h2>
              <p className="muted">HR will review your request and share a temporary password through your usual secure work channel.</p>
              {requestSent ? (
                <div className="alert success" role="status">{requestMessage}</div>
              ) : (
                <form onSubmit={requestPasswordHelp}>
                  <label htmlFor="forgot-username">Username</label>
                  <input
                    id="forgot-username"
                    value={username}
                    onChange={(event) => setUsername(event.target.value)}
                    autoComplete="username"
                    required
                  />
                  {error && <div className="alert error" role="alert">{error}</div>}
                  <button className="button primary wide" type="submit" disabled={loading}>
                    {loading ? "Sending request..." : "Send request to HR"}
                  </button>
                </form>
              )}
              {requestSent && error && <div className="alert error" role="alert">{error}</div>}
              <button
                className="button ghost wide"
                type="button"
                onClick={() => {
                  setForgotMode(false);
                  setRequestSent(false);
                  setError("");
                }}
              >
                Back to sign in
              </button>
            </section>
          ) : (
            <>
              <form onSubmit={submit} noValidate>
                <label htmlFor="username">Username</label>
                <input
                  id="username"
                  value={username}
                  onChange={(event) => setUsername(event.target.value)}
                  autoComplete="username"
                  required
                />

                <label htmlFor="password">Password</label>
                <input
                  id="password"
                  type="password"
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  autoComplete="current-password"
                  required
                />

                {error && <div className="alert error" role="alert">{error}</div>}

                <button className="button primary wide" type="submit" disabled={loading}>
                  {loading ? "Signing in..." : `Sign in to ${portal} portal`}
                </button>
              </form>

              {portal === "employee" && (
                <button
                  className="forgot-link"
                  type="button"
                  onClick={() => {
                    setForgotMode(true);
                    setRequestSent(false);
                    setRequestMessage("");
                    setError("");
                  }}
                >
                  Forgot your password? Request help from HR
                </button>
              )}

              <div className="demo-logins">
                <strong>Demo account</strong>
                {portal === "employee" ? (
                  <span>alex / Demo!Employee123</span>
                ) : (
                  <span>hr / Demo!Hr123</span>
                )}
              </div>
            </>
          )}
        </section>
      ) : (
        <section className="portal-shell" aria-labelledby="portal-title">
          <div className="portal-header">
            <div className="brand-mark" aria-hidden="true">G</div>
            <p className="eyebrow">Grubbs Co.</p>
            <h1 id="portal-title">Leave management</h1>
            <p className="muted">Choose where you would like to sign in.</p>
          </div>
          <div className="portal-grid">
            <button className="portal-card" type="button" onClick={() => setPortal("employee")}>
              <span className="portal-icon" aria-hidden="true">E</span>
              <span>
                <strong>Employee portal</strong>
                <small>Request leave and view your history</small>
              </span>
              <span className="portal-arrow" aria-hidden="true">→</span>
            </button>
            <button className="portal-card" type="button" onClick={() => setPortal("hr")}>
              <span className="portal-icon manager" aria-hidden="true">HR</span>
              <span>
                <strong>HR department</strong>
                <small>Review leave and manage employees</small>
              </span>
              <span className="portal-arrow" aria-hidden="true">→</span>
            </button>
          </div>
        </section>
      )}
    </main>
  );
}
