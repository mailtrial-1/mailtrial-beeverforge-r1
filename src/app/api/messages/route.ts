import { NextRequest } from "next/server";
import { getDb } from "@/lib/db";
import { currentUser } from "@/lib/session";
import { json, jsonError } from "@/lib/http";

export async function GET(req: NextRequest) {
  const user = currentUser();
  if (!user) return jsonError("Unauthorized", 401);

  const sp = req.nextUrl.searchParams;
  const folder = sp.get("folder") ?? "inbox";
  const page = Math.max(1, Number(sp.get("page") ?? 1));
  const pageSize = Math.min(100, Math.max(1, Number(sp.get("pageSize") ?? 50)));
  const offset = (page - 1) * pageSize;

  const db = getDb();

  let where = "user_id = ?";
  const args: unknown[] = [user.id];
  if (folder === "starred") {
    where += " AND is_starred = 1 AND deleted_at IS NULL";
  } else if (folder === "trash") {
    where += " AND deleted_at IS NOT NULL";
  } else {
    where += " AND folder = ? AND deleted_at IS NULL";
    args.push(folder);
  }

  const rows = db
    .prepare(
      `SELECT id, thread_id, direction, folder, from_addr, to_addr, subject, snippet,
        is_read, is_starred, status,
        COALESCE(sent_at, received_at, created_at) AS ts
       FROM messages
       WHERE ${where}
       ORDER BY COALESCE(sent_at, received_at, created_at) DESC
       LIMIT ? OFFSET ?`,
    )
    .all(...args, pageSize, offset) as any[];

  const total = (
    db.prepare(`SELECT COUNT(*) AS c FROM messages WHERE ${where}`).get(...args) as { c: number }
  ).c;

  // attach flags for attachments
  const withAttach = rows.map((r) => {
    const a = db
      .prepare("SELECT COUNT(*) AS c FROM attachments WHERE message_id = ?")
      .get(r.id) as { c: number };
    return { ...r, has_attach: a.c > 0 ? 1 : 0 };
  });

  return json({ messages: withAttach, total, page, pageSize, folder });
}