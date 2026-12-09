import { NextRequest } from "next/server";
import { getDb } from "@/lib/db";
import { currentUser } from "@/lib/session";
import { newId } from "@/lib/auth";
import { sanitizeHtmlBody, snippet } from "@/lib/sanitize";
import { json, jsonError } from "@/lib/http";

export async function POST(req: NextRequest) {
  const user = currentUser();
  if (!user) return jsonError("Unauthorized", 401);
  const body = await req.json().catch(() => null);
  if (!body) return jsonError("Invalid JSON", 400);

  const db = getDb();
  const id = body.id ? String(body.id) : newId();
  const now = new Date().toISOString();
  const { text } = sanitizeHtmlBody(body.html ?? "");

  db.prepare(
    `INSERT INTO messages (id, user_id, thread_id, direction, folder, from_addr,
      to_addr, cc_addr, bcc_addr, subject, html_sanitized, text, snippet, is_read,
      is_starred, status, created_at)
     VALUES (@id, @uid, @tid, 'out', 'drafts', @from, @to, @cc, @bcc, @subj, @html,
      @text, @snip, 0, 0, 'draft', @now)
     ON CONFLICT(id) DO UPDATE SET
      to_addr=@to, cc_addr=@cc, bcc_addr=@bcc, subject=@subj, html_sanitized=@html,
      text=@text, snippet=@snip`,
  ).run({
    id,
    uid: user.id,
    tid: body.threadId ?? null,
    from: null,
    to: JSON.stringify(body.to ?? []),
    cc: JSON.stringify(body.cc ?? []),
    bcc: JSON.stringify(body.bcc ?? []),
    subj: body.subject ?? "",
    html: body.html ?? "",
    text,
    snip: snippet(text),
    now,
  });

  return json({ ok: true, id });
}