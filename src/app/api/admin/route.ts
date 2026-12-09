import { NextRequest } from "next/server";
import { getDb } from "@/lib/db";
import { currentUser } from "@/lib/session";
import { updateUser } from "@/lib/auth";
import { countSendsToday } from "@/lib/mail-service";
import { json, jsonError } from "@/lib/http";

export async function GET() {
  const user = currentUser();
  if (!user) return jsonError("Unauthorized", 401);
  if (user.role !== "admin") return jsonError("Forbidden", 403);
  const db = getDb();
  const users = db.prepare("SELECT id, local_part, display_name, role, status, daily_send_cap, inbound_address, created_at FROM users ORDER BY created_at").all() as any[];
  const enriched = users.map((u) => ({
    ...u,
    sendsToday: countSendsToday(db, u.id),
  }));
  return json({
    users: enriched,
    limits: {
      daily: Number(process.env.ACCOUNT_DAILY_SEND_LIMIT || 150),
      monthly: Number(process.env.ACCOUNT_MONTHLY_LIMIT || 4000),
    },
  });
}

export async function PATCH(req: NextRequest) {
  const user = currentUser();
  if (!user) return jsonError("Unauthorized", 401);
  if (user.role !== "admin") return jsonError("Forbidden", 403);
  const body = await req.json().catch(() => null);
  if (!body?.id) return jsonError("id required", 400);
  const patch: any = {};
  if (body.status && ["active", "disabled"].includes(body.status)) patch.status = body.status;
  if (body.daily_send_cap !== undefined) patch.daily_send_cap = body.daily_send_cap === null ? null : Number(body.daily_send_cap);
  updateUser(getDb(), body.id, patch);
  return json({ ok: true });
}