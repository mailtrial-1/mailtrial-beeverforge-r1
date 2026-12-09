"use client";

import { useEffect, useState } from "react";

export function ThreadView({
  userId,
  messageId,
  onBack,
  onReply,
  onForward,
  onChange,
}: {
  userId: string;
  messageId: string;
  onBack: () => void;
  onReply: (m: any) => void;
  onForward: (m: any) => void;
  onChange: () => void;
}) {
  const [message, setMessage] = useState<any>(null);
  const [thread, setThread] = useState<any[]>([]);
  const [showImages, setShowImages] = useState(false);

  useEffect(() => {
    fetch(`/api/messages/${messageId}`)
      .then((r) => r.json())
      .then((d) => {
        setMessage(d.message);
        setThread(d.thread ?? []);
      });
  }, [messageId]);

  if (!message) return <div style={{ padding: 16 }}>Loading…</div>;

  return (
    <div style={{ display: "flex", flexDirection: "column", height: "100%" }}>
      <div style={{ padding: 12, borderBottom: "1px solid var(--border)", display: "flex", gap: 8 }}>
        <button onClick={onBack} aria-label="Back to list">← Back</button>
        <button onClick={() => onReply(message)}>Reply</button>
        <button onClick={() => onForward(message)}>Forward</button>
        {!showImages && (
          <button onClick={() => setShowImages(true)}>Show images</button>
        )}
      </div>
      <div style={{ flex: 1, overflowY: "auto", padding: 16 }}>
        <h2 style={{ marginTop: 0 }}>{message.subject}</h2>
        {thread.map((m) => (
          <div
            key={m.id}
            style={{
              border: "1px solid var(--border)",
              borderRadius: 8,
              padding: 12,
              marginBottom: 12,
              background: m.id === messageId ? "var(--panel)" : "#f0f0f0",
            }}
          >
            <div style={{ fontSize: 13, color: "var(--muted)", marginBottom: 8 }}>
              <strong>{m.from_addr}</strong> · {new Date(m.ts).toLocaleString()}
            </div>
            {m.id === messageId ? (
              <div>
                <div
                  style={{ fontSize: 13, whiteSpace: "pre-wrap", marginBottom: 8 }}
                >
                  {message.text}
                </div>
                <iframe
                  title="Message body"
                  sandbox=""
                  srcDoc={message.html_sanitized}
                  style={{ width: "100%", height: 400, border: "1px solid var(--border)", borderRadius: 6 }}
                />
              </div>
            ) : (
              <div style={{ fontSize: 13, color: "var(--muted)" }}>{m.snippet}</div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}