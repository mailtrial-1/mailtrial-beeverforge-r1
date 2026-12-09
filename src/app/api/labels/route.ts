import { NextRequest } from "next/server";
import { getDb } from "@/lib/db";
import { currentUser } from "@/lib/session";
import { newId } from "@/lib/auth";
import { json, jsonError } from "@/lib/http";

export async function GET() {
  const user = currentUser();
  if (!user) return jsonError("Unauthorized", 401);
  const labels = getDb().prepare("SELECT id, name, color FROM labels WHERE user_id = ?").all(user.id);
  return json({ labels });
}

export async function POST(req: NextRequest) {
  const user = currentUser();
  if (!user) return jsonError("Unauthorized", 401);
  const body = await req.json().catch(() => null);
  if (!body?.name) return jsonError("name required", 400);
  const db = getDb();
  db.prepare("INSERT INTO labels (id, user_id, name, color) VALUES (?, ?, ?, ?)").run(newId(), user.id, body.name, body.color ?? null);
  return json({ ok: true });
}