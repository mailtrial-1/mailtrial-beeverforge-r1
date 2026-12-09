"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { MessageList } from "./MessageList";
import { ThreadView } from "./ThreadView";
import { Compose } from "./Compose";

export interface MailUser {
  id: string;
  local_part: string;
  display_name: string;
  role: string;
  inbound_address: string | null;
}

const FOLDERS = ["inbox", "drafts", "sent", "starred", "trash"];

export function MailApp({ user }: { user: MailUser }) {
  const [folder, setFolder] = useState("inbox");
  const [selected, setSelected] = useState<string | null>(null);
  const [composing, setComposing] = useState<null | { reply?: string; forward?: string }>(null);
  const [unread, setUnread] = useState(0);
  const [quota, setQuota] = useState<{ usedToday: number; limit: number; remaining: number } | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);
  const [landsOnInbox, setLandsOnInbox] = useState(0);

  const refresh = useCallback(() => setRefreshKey((k) => k + 1), []);
  const handleUnread = useCallback((n: number) => setUnread(n), []);

  useEffect(() => {
    fetch("/api/quota")
      .then((r) => (r.ok ? r.json() : null))
      .then((q) => setQuota(q));
  }, [refreshKey]);

  useEffect(() => {
    const es = new EventSource("/api/events");
    es.onmessage = (ev) => {
      try {
        const data = JSON.parse(ev.data);
        if (data.type === "message.new" || data.type === "message.updated" || data.type === "quota.updated") {
          setRefreshKey((k) => k + 1);
          if (data.type === "message.new") setLandsOnInbox((n) => n + 1);
        }
      } catch {}
    };
    es.onerror = () => {
      es.close();
    };
    return () => es.close();
  }, []);

  useEffect(() => {
    if (unread > 0) document.title = `(${unread}) MailTrial`;
    else document.title = "MailTrial";
  }, [unread]);

  return (
    <div style={{ display: "flex", height: "100vh", overflow: "hidden" }}>
      <nav style={{ width: 180, borderRight: "1px solid var(--border)", padding: 12, background: "var(--panel)" }} aria-label="Mailbox folders">
        <h2 style={{ fontSize: 16 }}>MailTrial</h2>
        <button className="primary" style={{ width: "100%", marginBottom: 12 }} onClick={() => setComposing({})}>
          Compose
        </button>
        <ul style={{ listStyle: "none", padding: 0 }}>
          {FOLDERS.map((f) => (
            <li key={f}>
              <button
                style={{ width: "100%", textAlign: "left", fontWeight: folder === f ? 700 : 400, border: "none", background: "transparent" }}
                onClick={() => { setFolder(f); setSelected(null); }}
                aria-pressed={folder === f}
              >
                {f[0].toUpperCase() + f.slice(1)}
              </button>
            </li>
          ))}
        </ul>
        <div style={{ marginTop: 24, fontSize: 13, color: "var(--muted)" }}>
          {quota && (
            <p aria-live="polite">
              {quota.usedToday} of {quota.limit} sends today
            </p>
          )}
          {user.role === "admin" && (
            <a href="/admin" style={{ display: "block", marginTop: 8 }}>Admin</a>
          )}
          <a href="/api/auth/logout" onClick={(e) => { e.preventDefault(); fetch("/api/auth/logout", { method: "POST" }).then(() => location.reload()); }} style={{ display: "block", marginTop: 8 }}>
            Log out
          </a>
        </div>
      </nav>

      <section style={{ flex: 1, display: "flex", flexDirection: "column", minWidth: 0 }}>
        {composing ? (
          <Compose user={user} onClose={() => setComposing(null)} onSent={() => { setComposing(null); refresh(); }} replyTo={composing.reply} forward={composing.forward} />
        ) : selected ? (
          <ThreadView key={selected} userId={user.id} messageId={selected} onBack={() => setSelected(null)} onReply={(m) => setComposing({ reply: m })} onForward={(m) => setComposing({ forward: m })} onChange={refresh} />
        ) : (
          <MessageList key={`${folder}-${refreshKey}-${landsOnInbox}`} folder={folder} onSelect={setSelected} onUnread={handleUnread} onCompose={() => setComposing({})} />
        )}
      </section>
    </div>
  );
}