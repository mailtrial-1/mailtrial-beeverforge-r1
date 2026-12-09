"use client";

import { useEffect, useState } from "react";
import Link from "next/link";

export default function AdminPage() {
  const [data, setData] = useState<any>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    fetch("/api/admin").then((r) => (r.ok ? r.json() : null)).then((d) => setData(d));
  }, []);

  if (!data) return <div style={{ padding: 24 }}>Loading…</div>;

  async function patch(id: string, body: any) {
    setError("");
    const res = await fetch("/api/admin", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, ...body }),
    });
    if (!res.ok) { setError("Update failed"); return; }
    fetch("/api/admin").then((r) => r.json()).then(setData);
  }

  return (
    <div style={{ padding: 24, maxWidth: 800 }}>
      <h1>Admin</h1>
      <Link href="/">← Back to mail</Link>
      <p style={{ color: "var(--muted)" }}>
        Account usage vs Mailtrap limits — daily {data.limits.daily}, monthly {data.limits.monthly}.
      </p>
      <table style={{ width: "100%", borderCollapse: "collapse" }}>
        <thead>
          <tr>
            <th>Name</th><th>Address</th><th>Created</th><th>Sends today</th><th>Status</th><th>Daily cap</th><th></th>
          </tr>
        </thead>
        <tbody>
          {data.users.map((u: any) => (
            <tr key={u.id}>
              <td>{u.display_name}</td>
              <td>{u.local_part}</td>
              <td>{new Date(u.created_at).toLocaleDateString()}</td>
              <td>{u.sendsToday}</td>
              <td>{u.status}</td>
              <td>
                <input
                  aria-label={`Cap for ${u.display_name}`}
                  type="number"
                  defaultValue={u.daily_send_cap ?? 25}
                  style={{ width: 80 }}
                  onBlur={(e) => patch(u.id, { daily_send_cap: Number(e.target.value) })}
                />
              </td>
              <td>
                <button onClick={() => patch(u.id, { status: u.status === "active" ? "disabled" : "active" })}>
                  {u.status === "active" ? "Disable" : "Enable"}
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {error && <p style={{ color: "var(--danger)" }}>{error}</p>}
    </div>
  );
}