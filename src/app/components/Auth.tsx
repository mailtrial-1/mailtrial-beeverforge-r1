"use client";

import { useState } from "react";

export function Auth({ onAuthed }: { onAuthed: (u: any) => void }) {
  const [mode, setMode] = useState<"login" | "signup">("signup");
  const [displayName, setDisplayName] = useState("");
  const [localPart, setLocalPart] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    const res = await fetch("/api/auth", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: mode, displayName, localPart, password }),
    });
    const data = await res.json().catch(() => null);
    if (!res.ok) {
      setError(data?.error ?? "Request failed");
      return;
    }
    fetch("/api/me")
      .then((r) => (r.ok ? r.json() : null))
      .then((m) => onAuthed(m?.user));
  }

  return (
    <div style={{ maxWidth: 400, margin: "80px auto", padding: 24 }} role="main">
      <h1>MailTrial</h1>
      <div style={{ display: "flex", gap: 8, marginBottom: 16 }}>
        <button
          type="button"
          className={mode === "signup" ? "primary" : ""}
          onClick={() => setMode("signup")}
        >
          Sign up
        </button>
        <button
          type="button"
          className={mode === "login" ? "primary" : ""}
          onClick={() => setMode("login")}
        >
          Log in
        </button>
      </div>
      <form onSubmit={submit} noValidate>
        {mode === "signup" && (
          <div style={{ marginBottom: 12 }}>
            <label htmlFor="displayName">Display name</label>
            <input
              id="displayName"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              required
            />
          </div>
        )}
        <div style={{ marginBottom: 12 }}>
          <label htmlFor="localPart">Username</label>
          <input
            id="localPart"
            value={localPart}
            onChange={(e) => setLocalPart(e.target.value)}
            autoComplete="username"
            required
          />
        </div>
        <div style={{ marginBottom: 16 }}>
          <label htmlFor="password">Password {mode === "signup" && "(min 12 characters)"}</label>
          <input
            id="password"
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoComplete={mode === "signup" ? "new-password" : "current-password"}
            required
          />
        </div>
        {error && <p style={{ color: "var(--danger)" }}>{error}</p>}
        <button type="submit" className="primary" style={{ width: "100%" }}>
          {mode === "signup" ? "Create account" : "Log in"}
        </button>
      </form>
    </div>
  );
}