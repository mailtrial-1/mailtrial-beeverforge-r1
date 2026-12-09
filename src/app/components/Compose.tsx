"use client";

import { useEffect, useRef, useState } from "react";
import type { MailUser } from "./MailApp";

export function Compose({
  user,
  onClose,
  onSent,
  replyTo,
  forward,
}: {
  user: MailUser;
  onClose: () => void;
  onSent: () => void;
  replyTo?: string;
  forward?: string;
}) {
  const [to, setTo] = useState("");
  const [cc, setCc] = useState("");
  const [bcc, setBcc] = useState("");
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [error, setError] = useState("");
  const [sending, setSending] = useState(false);
  const [contacts, setContacts] = useState<any[]>([]);
  const draftIdRef = useRef<string | null>(null);

  useEffect(() => {
    const t = setTimeout(() => {
      if (to || subject || body) {
        fetch("/api/drafts", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ id: draftIdRef.current ?? undefined, to: parseAddrs(to), cc: parseAddrs(cc), bcc: parseAddrs(bcc), subject, html: `<p>${escapeHtml(body).replace(/\n/g, "</p><p>")}</p>` }),
        })
          .then((r) => r.json())
          .then((d) => { draftIdRef.current = d.id; })
          .catch(() => {});
      }
    }, 10000);
    return () => clearTimeout(t);
  }, [to, cc, bcc, subject, body]);

  useEffect(() => {
    if (forward) {
      fetch(`/api/messages/${forward}`)
        .then((r) => r.json())
        .then((d) => {
          setSubject("Fwd: " + d.message.subject);
          setBody("\n\n—— Forwarded message ——\n" + d.message.text);
        });
    }
  }, [forward]);

  useEffect(() => {
    if (replyTo) {
      fetch(`/api/messages/${replyTo}`)
        .then((r) => r.json())
        .then((d) => {
          setSubject("Re: " + d.message.subject);
          setTo(d.message.reply_to || extractEmail(d.message.from_addr) || "");
          setBody("\n\n" + quoteText(d.message.text));
        });
    }
  }, [replyTo]);

  async function autocomplete(q: string, field: "to" | "cc" | "bcc") {
    if (!q) { setContacts([]); return; }
    const res = await fetch(`/api/contacts?q=${encodeURIComponent(q)}`);
    const d = await res.json();
    setContacts(d.contacts ?? []);
  }

  async function send(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setSending(true);
    const attachments = await Promise.all(
      files.map(async (f) => ({
        filename: f.name,
        contentType: f.type,
        content: await fileToBase64(f),
      })),
    );
    const res = await fetch("/api/send", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        to: parseAddrs(to),
        cc: parseAddrs(cc),
        bcc: parseAddrs(bcc),
        subject,
        html: `<p>${escapeHtml(body).replace(/\n/g, "</p><p>")}</p>`,
        text: body,
        attachments,
        inReplyTo: replyTo ? await fetchMessageId(replyTo) : undefined,
      }),
    });
    const data = await res.json().catch(() => null);
    setSending(false);
    if (!res.ok) {
      setError(data?.error ?? "Send failed");
      return;
    }
    onSent();
  }

  return (
    <div style={{ height: "100%", display: "flex", flexDirection: "column" }}>
      <div style={{ padding: 12, borderBottom: "1px solid var(--border)", display: "flex", gap: 8 }}>
        <h2 style={{ margin: 0, fontSize: 16, flex: 1 }}>New message</h2>
        <button onClick={onClose}>Cancel</button>
        <button className="primary" form="compose-form" type="submit" disabled={sending}>
          {sending ? "Sending…" : "Send"}
        </button>
      </div>
      <form id="compose-form" onSubmit={send} style={{ flex: 1, overflowY: "auto", padding: 16 }}>
        <div style={{ marginBottom: 8 }}>
          <label htmlFor="to">To</label>
          <input id="to" value={to} onChange={(e) => { setTo(e.target.value); autocomplete(e.target.value, "to"); }} placeholder="recipient@example.com" required />
        </div>
        <div style={{ marginBottom: 8 }}>
          <label htmlFor="cc">Cc</label>
          <input id="cc" value={cc} onChange={(e) => { setCc(e.target.value); autocomplete(e.target.value, "cc"); }} />
        </div>
        <div style={{ marginBottom: 8 }}>
          <label htmlFor="bcc">Bcc</label>
          <input id="bcc" value={bcc} onChange={(e) => { setBcc(e.target.value); autocomplete(e.target.value, "bcc"); }} />
        </div>
        {contacts.length > 0 && (
          <ul role="listbox" style={{ listStyle: "none", border: "1px solid var(--border)", padding: 0, margin: "0 0 8px" }}>
            {contacts.map((c) => (
              <li key={c.id}>
                <button type="button" style={{ width: "100%", textAlign: "left", border: "none" }} onClick={() => setTo((t) => (t ? t.split(",").slice(0, -1).join(",") : "") + (c.email + " ").trim())}>
                  {c.name} &lt;{c.email}&gt;
                </button>
              </li>
            ))}
          </ul>
        )}
        <div style={{ marginBottom: 8 }}>
          <label htmlFor="subject">Subject</label>
          <input id="subject" value={subject} onChange={(e) => setSubject(e.target.value)} />
        </div>
        <div style={{ marginBottom: 8 }}>
          <label htmlFor="body">Message</label>
          <textarea id="body" rows={12} value={body} onChange={(e) => setBody(e.target.value)} />
        </div>
        <div style={{ marginBottom: 8 }}>
          <label htmlFor="files">Attachments (max 10, 2 MB total)</label>
          <input id="files" type="file" multiple onChange={(e) => setFiles(Array.from(e.target.files ?? []))} />
        </div>
        {error && <p style={{ color: "var(--danger)" }}>{error}</p>}
      </form>
    </div>
  );
}

function parseAddrs(s: string): { email: string; name?: string }[] {
  return s
    .split(/[,;]/)
    .map((x) => x.trim())
    .filter(Boolean)
    .map((x) => {
      const m = x.match(/^(.*?)\s*<([^>]+)>$/);
      if (m) return { name: m[1].trim(), email: m[2] };
      return { email: x };
    });
}

function extractEmail(s: string): string | null {
  const m = s.match(/<([^>]+)>/);
  return m ? m[1] : s.includes("@") ? s : null;
}

function escapeHtml(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

function quoteText(s: string): string {
  return (s ?? "")
    .split("\n")
    .map((l) => "> " + l)
    .join("\n");
}

function fileToBase64(f: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve((reader.result as string).split(",")[1]);
    reader.onerror = reject;
    reader.readAsDataURL(f);
  });
}

async function fetchMessageId(id: string): Promise<string | undefined> {
  const r = await fetch(`/api/messages/${id}`);
  const d = await r.json();
  return d.message?.rfc_message_id ?? undefined;
}