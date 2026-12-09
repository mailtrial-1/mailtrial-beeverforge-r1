import { describe, it, expect, beforeEach } from "vitest";
import { createTestDb, DB } from "../src/lib/db";
import { createUser, UserRow } from "../src/lib/auth";
import { MockTransport } from "../src/lib/mock-transport";
import { sendMessage, ingestMessage, deliverLocalUsers, InboundMessage } from "../src/lib/mail-service";
import { EventBus } from "../src/lib/events";

describe("mail service", () => {
  let db: DB;
  let transport: MockTransport;
  const bus = new EventBus();

  beforeEach(() => {
    db = createTestDb();
    transport = new MockTransport();
  });

  function makeUser(lp: string, name: string): UserRow {
    return createUser(db, { localPart: lp, displayName: name, password: "password123456" });
  }

  function inboundFor(userId: string, mmid: string, overrides: Partial<InboundMessage> = {}): InboundMessage {
    return {
      mailtrapMessageId: mmid,
      inboxId: "inbox",
      from: { email: "ext@example.com", name: "External" },
      to: ["alice@localhost"],
      cc: [],
      subject: "Hello there",
      html: "<p>hi</p>",
      text: "hi",
      attachments: [],
      receivedAt: new Date().toISOString(),
      ...overrides,
    };
  }

  it("sends store message in Sent with status sent", async () => {
    const u = makeUser("alice", "Alice");
    const r = await sendMessage(db, transport, u.id, u, {
      to: [{ email: "bob@localhost" }],
      subject: "Test",
      html: "<p>Hello</p>",
      text: "Hello",
    });
    expect(r.ok).toBe(true);
    expect(r.message?.folder).toBe("sent");
    expect(r.message?.status).toBe("sent");
    expect(r.message?.direction).toBe("out");
  });

  it("ingests inbound into inbox and is idempotent on mailtrap id", () => {
    const u = makeUser("alice", "Alice");
    const one = ingestMessage(db, transport, u.id, inboundFor(u.id, "mm-1"), bus);
    expect(one.ok).toBe(true);
    const two = ingestMessage(db, transport, u.id, inboundFor(u.id, "mm-1"), bus);
    expect(two.alreadyIngested).toBe(true);
    const count = (db.prepare("SELECT COUNT(*) AS c FROM messages").get() as { c: number }).c;
    expect(count).toBe(1);
  });

  it("strips malicious HTML on ingest", () => {
    const u = makeUser("alice", "Alice");
    ingestMessage(db, transport, u.id, inboundFor(u.id, "mm-2", {
      html: '<p>x</p><script>alert(1)</script><a href="javascript:x">l</a>',
    }), bus);
    const m = (db.prepare("SELECT * FROM messages").get() as any);
    expect(m.html_sanitized).not.toContain("script");
    expect(m.html_sanitized).not.toContain("javascript:");
  });

  it("refuses the 26th send of the day", async () => {
    const u = makeUser("alice", "Alice");
    // simulate 25 sends already this day
    for (let i = 0; i < 25; i++) {
      await sendMessage(db, transport, u.id, u, {
        to: [{ email: "b@x" }],
        subject: "s",
        html: "",
        text: "",
      });
    }
    const r = await sendMessage(db, transport, u.id, u, {
      to: [{ email: "c@x" }],
      subject: "s2",
      html: "",
      text: "",
    });
    expect(r.ok).toBe(false);
    expect(r.quota?.allowed).toBe(false);
  });

  it("delivers mock send between two local users", async () => {
    const a = makeUser("alice", "Alice");
    const b = makeUser("bob", "Bob");
    process.env.MAIL_FROM_DOMAIN = "localhost";
    const delivered = deliverLocalUsers(
      db,
      a.id,
      { local_part: "alice", inbound_address: "alice@inbound-mailtrap.io" },
      [{ email: "bob@localhost" }],
      {
        rfcMessageId: "<x@localhost>",
        subject: "Hello Bob",
        html: "<p>hi bob</p>",
        text: "hi bob",
        fromEmail: "alice@localhost",
        fromName: "Alice",
      },
      bus,
    );
    expect(delivered).toBe(1);
    const inboxMsgs = (db.prepare("SELECT * FROM messages WHERE user_id = ? AND direction = 'in'").all(b.id) as any[]);
    expect(inboxMsgs.length).toBe(1);
    expect(inboxMsgs[0].folder).toBe("inbox");
    expect(inboxMsgs[0].from_addr).toBe("alice@localhost");
  });
});