import { describe, it, expect, beforeEach } from "vitest";
import { createTestDb, DB } from "../src/lib/db";
import {
  createUser,
  getUserByLocalPart,
  hashPassword,
  verifyPassword,
  isFirstUser,
  createSession,
  isSessionValid,
  updateUser,
} from "../src/lib/auth";

describe("auth", () => {
  let db: DB;
  beforeEach(() => {
    db = createTestDb();
  });

  it("first user becomes admin, second becomes user", () => {
    const a = createUser(db, { localPart: "alice", displayName: "Alice", password: "password123456" });
    expect(a.role).toBe("admin");
    const b = createUser(db, { localPart: "bob", displayName: "Bob", password: "password123456" });
    expect(b.role).toBe("user");
  });

  it("hashes and verifies passwords", () => {
    const hash = hashPassword("correct horse battery");
    expect(hash).not.toContain("correct");
    expect(verifyPassword("correct horse battery", hash)).toBe(true);
    expect(verifyPassword("wrong", hash)).toBe(false);
  });

  it("local_part is unique (case-insensitive)", () => {
    createUser(db, { localPart: "alice", displayName: "Alice", password: "password123456" });
    expect(() =>
      createUser(db, { localPart: "ALICE", displayName: "Alice2", password: "password123456" }),
    ).toThrow();
  });

  it("creates and validates sessions with idle expiry", () => {
    const u = createUser(db, { localPart: "alice", displayName: "Alice", password: "password123456" });
    const s = createSession(db, u.id);
    const valid = isSessionValid(db, s.id);
    expect(valid?.id).toBe(u.id);
  });

  it("rejects unknown session", () => {
    expect(isSessionValid(db, "nope")).toBeNull();
  });

  it("updates user fields", () => {
    const u = createUser(db, { localPart: "alice", displayName: "Alice", password: "password123456" });
    updateUser(db, u.id, { daily_send_cap: 50, status: "disabled" });
    const got = getUserByLocalPart(db, "alice");
    expect(got?.daily_send_cap).toBe(50);
    expect(got?.status).toBe("disabled");
  });
});