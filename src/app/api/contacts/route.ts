import { NextRequest } from "next/server";
import { getDb } from "@/lib/db";
import { currentUser } from "@/lib/session";
import { newId } from "@/lib/auth";
import { json, jsonError } from "@/lib/http";

export async function GET(req: NextRequest) {
  const user = currentUser();
  if (!user) return jsonError("Unauthorized", 401);
  const db = getDb();
  const q = req.nextUrl.searchParams.get("q") ?? "";
  const rows = db
    .prepare(
      `SELECT id, name, email, source FROM contacts
       WHERE user_id = ? AND (name LIKE ? OR email LIKE ?)
       ORDER BY (source = 'saved') DESC, last_used_at DESC LIMIT 20`,
    )
    .all(user.id, `%${q}%`, `%${q}%`);
  return json({ contacts: rows });
}

export async function POST(req: NextRequest) {
  const user = currentUser();
  if (!user) return jsonError("Unauthorized", 401);
  const body = await req.json().catch(() => null);
  if (!body?.email) return jsonError("Email required", 400);
  const db = getDb();
  const existing = db.prepare("SELECT id FROM contacts WHERE user_id = ? AND email = ?").get(user.id, body.email) as any;
  if (existing) {
    db.prepare("UPDATE contacts SET name = ?, source = 'saved', last_used_at = ? WHERE id = ?").run(body.name ?? "", new Date().toISOString(), existing.id);
  } else {
    db.prepare("INSERT INTO contacts (id, user_id, name, email, source, last_used_at) VALUES (?, ?, ?, ?, 'saved', ?)").run(newId(), user.id, body.name ?? "", body.email, new Date().toISOString());
  }
  return json({ ok: true });
}

export async function DELETE(req: NextRequest) {
  const user = currentUser();
  if (!user) return jsonError("Unauthorized", 401);
  const body = await req.json().catch(() => null);
  if (!body?.id) return jsonError("id required", 400);
  getDb().prepare("DELETE FROM contacts WHERE id = ? AND user_id = ?").run(body.id, user.id);
  return json({ ok: true });
}