import { NextRequest } from "next/server";
import { getDb } from "@/lib/db";
import { currentUser } from "@/lib/session";
import { json, jsonError } from "@/lib/http";

export async function GET(req: NextRequest) {
  const user = currentUser();
  if (!user) return jsonError("Unauthorized", 401);
  const db = getDb();
  const sp = req.nextUrl.searchParams;
  const q = sp.get("q") ?? "";
  const hasAttachment = sp.get("hasAttachment") === "1";
  const unread = sp.get("unread") === "1";

  if (!q && !hasAttachment && !unread) return json({ messages: [], total: 0 });

  const clauses: string[] = ["m.user_id = ?"];
  const args: unknown[] = [user.id];

  if (q) {
    clauses.push(
      `(m.id IN (SELECT rowid FROM messages_fts WHERE messages_fts MATCH ?)
        OR a.filename LIKE ?)`,
    );
    args.push(`"${q.replace(/"/g, '""')}"*`, `%${q}%`);
  }
  if (hasAttachment) clauses.push("EXISTS (SELECT 1 FROM attachments a2 WHERE a2.message_id = m.id)");
  if (unread) clauses.push("m.is_read = 0");

  const rows = db
    .prepare(
      `SELECT DISTINCT m.id, m.thread_id, m.direction, m.folder, m.from_addr, m.to_addr,
        m.subject, m.snippet, m.is_read, m.is_starred, m.status,
        COALESCE(m.sent_at, m.received_at, m.created_at) AS ts
       FROM messages m
       LEFT JOIN attachments a ON a.message_id = m.id
       WHERE ${clauses.join(" AND ")}
       ORDER BY ts DESC LIMIT 200`,
    )
    .all(...args);

  return json({ messages: rows, total: rows.length });
}