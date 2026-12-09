import { NextRequest } from "next/server";
import { getDb } from "@/lib/db";
import { currentUser } from "@/lib/session";
import { countSendsToday } from "@/lib/mail-service";
import { effectiveDailyCap, nextDayStartUtc } from "@/lib/quota";
import { json, jsonError } from "@/lib/http";

export async function GET() {
  const user = currentUser();
  if (!user) return jsonError("Unauthorized", 401);
  const db = getDb();
  const used = countSendsToday(db, user.id);
  const limit = effectiveDailyCap(user.daily_send_cap, Number(process.env.DEFAULT_DAILY_SEND_CAP || 25));
  return json({
    usedToday: used,
    limit,
    remaining: Math.max(0, limit - used),
    resetsAt: nextDayStartUtc().toISOString(),
  });
}