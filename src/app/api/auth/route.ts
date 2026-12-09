import { NextRequest } from "next/server";
import { getDb } from "@/lib/db";
import { createUser, createSession, getUserByLocalPart, verifyPassword } from "@/lib/auth";
import { getTransport } from "@/lib/transport-factory";
import { json, jsonError } from "@/lib/http";
import { SESSION_COOKIE } from "@/lib/session";

const LOGIN_FAILURES = new Map<string, { count: number; since: number }>();
const FAIL_WINDOW_MS = 15 * 60 * 1000;
const MAX_FAILURES = 5;

function rateLimited(key: string): boolean {
  const now = Date.now();
  const rec = LOGIN_FAILURES.get(key);
  if (!rec || now - rec.since > FAIL_WINDOW_MS) return false;
  return rec.count >= MAX_FAILURES;
}

function recordFailure(key: string) {
  const now = Date.now();
  const rec = LOGIN_FAILURES.get(key);
  if (!rec || now - rec.since > FAIL_WINDOW_MS) {
    LOGIN_FAILURES.set(key, { count: 1, since: now });
  } else {
    rec.count += 1;
  }
}

function clearFailures(key: string) {
  LOGIN_FAILURES.delete(key);
}

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => null);
  if (!body) return jsonError("Invalid JSON", 400);
  const { displayName, localPart, password, action } = body;

  if (action === "login") {
    if (!localPart || !password) return jsonError("Missing fields", 400);
    if (rateLimited(localPart.toLowerCase()))
      return jsonError("Too many failed attempts. Try again later.", 429);
    const db = getDb();
    const user = getUserByLocalPart(db, localPart);
    if (!user || !verifyPassword(password, user.password_hash)) {
      recordFailure(localPart.toLowerCase());
      return jsonError("Invalid credentials", 401);
    }
    if (user.status === "disabled") return jsonError("Account disabled", 403);
    clearFailures(localPart.toLowerCase());
    const session = createSession(db, user.id);
    const res = json({ id: user.id, role: user.role });
    res.headers.set(
      "Set-Cookie",
      `${SESSION_COOKIE}=${session.id}; HttpOnly; Path=/; SameSite=Lax; Max-Age=${7 * 24 * 60 * 60}`,
    );
    return res;
  }

  // sign-up
  if (!displayName || !localPart || !password) return jsonError("Missing fields", 400);
  if (!/^[a-z0-9]([a-z0-9._-]*[a-z0-9])?$/.test(localPart))
    return jsonError("Local-part must be lowercase letters, digits, dot, dash, underscore", 400);
  if (password.length < 12) return jsonError("Password must be at least 12 characters", 400);

  const db = getDb();
  if (getUserByLocalPart(db, localPart)) return jsonError("Local-part already taken", 409);

  const transport = getTransport();
  let inboxId: string | undefined;
  let address: string | undefined;
  try {
    const inbox = await transport.createInbox(localPart);
    inboxId = inbox.inboxId;
    address = inbox.address;
  } catch (e) {
    return jsonError(
      `Could not provision inbound inbox: ${e instanceof Error ? e.message : String(e)}`,
      502,
    );
  }

  try {
    const user = createUser(db, { localPart, displayName, password, inboundInboxId: inboxId, inboundAddress: address });
    const session = createSession(db, user.id);
    const res = json({ id: user.id, role: user.role, inboundAddress: user.inbound_address });
    res.headers.set(
      "Set-Cookie",
      `${SESSION_COOKIE}=${session.id}; HttpOnly; Path=/; SameSite=Lax; Max-Age=${7 * 24 * 60 * 60}`,
    );
    return res;
  } catch (e) {
    return jsonError(e instanceof Error ? e.message : String(e), 500);
  }
}