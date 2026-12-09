import bcrypt from "bcryptjs";
import { randomBytes } from "node:crypto";
import { getDb, DB } from "./db";

export function hashPassword(password: string): string {
  return bcrypt.hashSync(password, 12);
}

export function verifyPassword(password: string, hash: string): boolean {
  try {
    return bcrypt.compareSync(password, hash);
  } catch {
    return false;
  }
}

export function newId(): string {
  return randomBytes(16).toString("hex");
}

export function randomSessionToken(): string {
  return randomBytes(32).toString("hex");
}

export interface UserRow {
  id: string;
  local_part: string;
  display_name: string;
  password_hash: string;
  role: "admin" | "user";
  status: "active" | "disabled";
  daily_send_cap: number | null;
  inbound_inbox_id: string | null;
  inbound_address: string | null;
  created_at: string;
}

export interface CreateUserInput {
  localPart: string;
  displayName: string;
  password: string;
  inboundInboxId?: string;
  inboundAddress?: string;
}

export function isFirstUser(db: DB): boolean {
  const row = db.prepare("SELECT COUNT(*) AS c FROM users").get() as { c: number };
  return row.c === 0;
}

export function createUser(db: DB, input: CreateUserInput): UserRow {
  const role = isFirstUser(db) ? "admin" : "user";
  const id = newId();
  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO users (id, local_part, display_name, password_hash, role, status,
       daily_send_cap, inbound_inbox_id, inbound_address, created_at)
     VALUES (@id, @lp, @dn, @hash, @role, 'active', NULL, @inboxId, @inboxAddr, @now)`,
  ).run({
    id,
    lp: input.localPart.toLowerCase(),
    dn: input.displayName,
    hash: hashPassword(input.password),
    role,
    inboxId: input.inboundInboxId ?? null,
    inboxAddr: input.inboundAddress ?? null,
    now,
  });
  return getUserById(db, id)!;
}

export function getUserById(db: DB, id: string): UserRow | null {
  return (db.prepare("SELECT * FROM users WHERE id = ?").get(id) as UserRow) ?? null;
}

export function getUserByLocalPart(db: DB, localPart: string): UserRow | null {
  return (
    (db
      .prepare("SELECT * FROM users WHERE local_part = ?")
      .get(localPart.toLowerCase()) as UserRow) ?? null
  );
}

export function updateUser(db: DB, id: string, patch: Partial<UserRow>): void {
  const sets: string[] = [];
  const vals: unknown[] = [];
  const map: Record<string, string> = {
    display_name: "display_name",
    role: "role",
    status: "status",
    daily_send_cap: "daily_send_cap",
    inbound_inbox_id: "inbound_inbox_id",
    inbound_address: "inbound_address",
  };
  for (const [k, col] of Object.entries(map)) {
    if (k in patch && (patch as Record<string, unknown>)[k] !== undefined) {
      sets.push(`${col} = ?`);
      vals.push((patch as Record<string, unknown>)[k]);
    }
  }
  if (sets.length === 0) return;
  vals.push(id);
  db.prepare(`UPDATE users SET ${sets.join(", ")} WHERE id = ?`).run(...vals);
}

export interface SessionRow {
  id: string;
  user_id: string;
  expires_at: string;
  last_seen_at: string;
}

export const SESSION_IDLE_MS = 7 * 24 * 60 * 60 * 1000;

export function createSession(db: DB, userId: string): SessionRow {
  const id = randomSessionToken();
  const now = new Date();
  const expires = new Date(now.getTime() + SESSION_IDLE_MS).toISOString();
  db.prepare(
    "INSERT INTO sessions (id, user_id, expires_at, last_seen_at) VALUES (?, ?, ?, ?)",
  ).run(id, userId, expires, now.toISOString());
  return { id, user_id: userId, expires_at: expires, last_seen_at: now.toISOString() };
}

export function getSession(db: DB, id: string): SessionRow | null {
  return (db.prepare("SELECT * FROM sessions WHERE id = ?").get(id) as SessionRow) ?? null;
}

export function deleteSession(db: DB, id: string): void {
  db.prepare("DELETE FROM sessions WHERE id = ?").run(id);
}

export function isSessionValid(db: DB, sessionId: string): UserRow | null {
  const session = getSession(db, sessionId);
  if (!session) return null;
  const now = Date.now();
  const lastSeen = new Date(session.last_seen_at).getTime();
  const expires = new Date(session.expires_at).getTime();
  if (now > expires || now - lastSeen > SESSION_IDLE_MS) {
    deleteSession(db, sessionId);
    return null;
  }
  // touch last_seen
  db.prepare("UPDATE sessions SET last_seen_at = ? WHERE id = ?").run(
    new Date().toISOString(),
    sessionId,
  );
  return getUserById(db, session.user_id);
}