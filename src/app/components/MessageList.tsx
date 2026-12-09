"use client";

import { useEffect, useState } from "react";

export interface MessageSummary {
  id: string;
  thread_id: string;
  direction: string;
  folder: string;
  from_addr: string;
  to_addr: string;
  subject: string;
  snippet: string;
  is_read: number;
  is_starred: number;
  has_attach?: number;
  ts: string;
}

export function MessageList({
  folder,
  onSelect,
  onUnread,
  onCompose,
}: {
  folder: string;
  onSelect: (id: string) => void;
  onUnread: (n: number) => void;
  onCompose: () => void;
}) {
  const [messages, setMessages] = useState<MessageSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState<string | null>(null);
  const [search, setSearch] = useState("");

  useEffect(() => {
    setLoading(true);
    fetch(`/api/messages?folder=${folder}`)
      .then((r) => r.json())
      .then((d) => {
        setMessages(d.messages ?? []);
        const unread = (d.messages ?? []).filter((m: MessageSummary) => !m.is_read).length;
        onUnread(folder === "inbox" ? unread : 0);
      })
      .finally(() => setLoading(false));
  }, [folder, onUnread]);

  async function doSearch(q: string) {
    if (!q) return;
    const res = await fetch(`/api/search?q=${encodeURIComponent(q)}`);
    const d = await res.json();
    setMessages(d.messages ?? []);
  }

  function action(m: MessageSummary, body: Record<string, unknown>) {
    return fetch(`/api/messages/${m.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }).then(() => {
      setMessages((prev) => prev.map((x) => (x.id === m.id ? { ...x, ...body } : x)));
    });
  }

  function toggleRead(m: MessageSummary) {
    action(m, { is_read: m.is_read ? 0 : 1 });
  }
  function toggleStar(m: MessageSummary) {
    action(m, { is_starred: m.is_starred ? 0 : 1 });
  }
  function trash(m: MessageSummary) {
    action(m, { folder: folder === "trash" ? "inbox" : "trash" });
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", height: "100%" }}>
      <div style={{ padding: 12, borderBottom: "1px solid var(--border)", display: "flex", gap: 8 }}>
        <input
          aria-label="Search mail"
          placeholder="Search mail…"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter") doSearch(search); }}
          style={{ flex: 1 }}
        />
        <button onClick={() => doSearch(search)}>Search</button>
      </div>
      <div style={{ flex: 1, overflowY: "auto" }} role="list" aria-label={`${folder} messages`}>
        {loading && <p style={{ padding: 16 }}>Loading…</p>}
        {!loading && messages.length === 0 && <p style={{ padding: 16 }}>No messages</p>}
        {messages.map((m) => (
          <div
            key={m.id}
            role="listitem"
            style={{
              padding: "10px 12px",
              borderBottom: "1px solid var(--border)",
              cursor: "pointer",
              display: "flex",
              gap: 8,
              alignItems: "center",
              background: m.is_read ? "var(--panel)" : "var(--accent-soft)",
            }}
            onClick={() => { onSelect(m.id); if (!m.is_read) action(m, { is_read: 1 }); }}
            onKeyDown={(e) => e.key === "Enter" && onSelect(m.id)}
            tabIndex={0}
          >
            <button
              aria-label={m.is_starred ? "Unstar" : "Star"}
              onClick={(e) => { e.stopPropagation(); toggleStar(m); }}
              style={{ border: "none", background: "transparent", color: m.is_starred ? "#f59e0b" : "#ccc" }}
            >
              ★
            </button>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontWeight: m.is_read ? 400 : 700 }}>{m.from_addr || m.to_addr}</div>
              <div style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                {m.subject} — {m.snippet}
                {m.has_attach ? " 📎" : ""}
              </div>
            </div>
            <div style={{ fontSize: 12, color: "var(--muted)", display: "flex", gap: 8, alignItems: "center" }}>
              {new Date(m.ts).toLocaleDateString()}
              <button
                aria-label={m.is_read ? "Mark unread" : "Mark read"}
                onClick={(e) => { e.stopPropagation(); toggleRead(m); }}
                style={{ border: "none", background: "transparent" }}
              >
                {m.is_read ? "○" : "●"}
              </button>
              <button
                aria-label="Delete"
                onClick={(e) => { e.stopPropagation(); trash(m); }}
                style={{ border: "none", background: "transparent", color: "var(--danger)" }}
              >
                🗑
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}