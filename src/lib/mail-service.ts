import { DB } from "./db";
import { newId } from "./auth";
import { sanitizeHtmlBody, snippet } from "./sanitize";
import { normalizeSubject } from "./threading";
import {
  MailTransport,
  OutboundMessage,
  InboundMessage,
} from "./transport";

export type { InboundMessage };
import { checkSendQuota } from "./quota";
import { EventBus } from "./events";
import { getTransport as getTransportFn } from "./transport-factory";

export interface MessageRow {
  id: string;
  user_id: string;
  thread_id: string;
  direction: "in" | "out";
  folder: string;
  mailtrap_message_id: string | null;
  rfc_message_id: string | null;
  in_reply_to: string | null;
  references_header: string | null;
  from_addr: string | null;
  to_addr: string | null;
  cc_addr: string | null;
  bcc_addr: string | null;
  reply_to: string | null;
  subject: string | null;
  html_sanitized: string | null;
  text: string | null;
  snippet: string | null;
  is_read: number;
  is_starred: number;
  status: string;
  error: string | null;
  sent_at: string | null;
  received_at: string | null;
  deleted_at: string | null;
  created_at: string;
}

function serializeAddrs(addrs: { name?: string; email: string }[]): string {
  return JSON.stringify(addrs);
}

function genMessageId(): string {
  return `<${newId()}@${process.env.MAIL_FROM_DOMAIN || "localhost"}>`;
}

export interface IngestResult {
  ok: boolean;
  error?: string;
  messageId?: string;
  alreadyIngested?: boolean;
}

export function findMessageByMailtrapId(
  db: DB,
  userId: string,
  mailtrapMessageId: string,
): MessageRow | null {
  return (
    (db
      .prepare(
        "SELECT * FROM messages WHERE user_id = ? AND mailtrap_message_id = ?",
      )
      .get(userId, mailtrapMessageId) as MessageRow) ?? null
  );
}

function findOrCreateThread(db: DB, userId: string, subject: string): string {
  const norm = normalizeSubject(subject);
  const row = db
    .prepare(
      "SELECT id FROM threads WHERE user_id = ? AND subject_normalized = ? ORDER BY last_message_at DESC LIMIT 1",
    )
    .get(userId, norm) as { id: string } | undefined;
  if (row) return row.id;
  const id = newId();
  db.prepare(
    "INSERT INTO threads (id, user_id, subject_normalized, last_message_at) VALUES (?, ?, ?, ?)",
  ).run(id, userId, norm, new Date().toISOString());
  return id;
}

export function ingestMessage(
  db: DB,
  transport: MailTransport,
  userId: string,
  inbound: InboundMessage,
  bus?: EventBus,
): IngestResult {
  const existing = findMessageByMailtrapId(db, userId, inbound.mailtrapMessageId);
  if (existing) {
    return { ok: true, messageId: existing.id, alreadyIngested: true };
  }

  const { html, text } = sanitizeHtmlBody(inbound.html);
  const threadId = findOrCreateThread(db, userId, inbound.subject);
  const id = newId();
  const now = inbound.receivedAt || new Date().toISOString();
  const snippetText = snippet(text || inbound.text);

  db.prepare(
    `INSERT INTO messages (id, user_id, thread_id, direction, folder, mailtrap_message_id,
      rfc_message_id, in_reply_to, references_header, from_addr, to_addr, cc_addr, bcc_addr,
      reply_to, subject, html_sanitized, text, snippet, is_read, is_starred, status,
      received_at, created_at)
     VALUES (@id, @uid, @tid, 'in', 'inbox', @mmid, @rfc, @irt, @refs, @from, @to, @cc, @bcc,
      @reply, @subj, @html, @text, @snip, 0, 0, 'received', @now, @now)`,
  ).run({
    id,
    uid: userId,
    tid: threadId,
    mmid: inbound.mailtrapMessageId,
    rfc: inbound.rfcMessageId ?? null,
    irt: inbound.inReplyTo ?? null,
    refs: inbound.references ?? null,
    from: inbound.from.email,
    to: serializeAddrs(inbound.to.map((e) => ({ email: e }))),
    cc: serializeAddrs(inbound.cc.map((e) => ({ email: e }))),
    bcc: null,
    reply: inbound.replyTo ?? null,
    subj: inbound.subject,
    html,
    text,
    snip: snippetText,
    now,
  });

  for (const att of inbound.attachments) {
    db.prepare(
      `INSERT INTO attachments (id, message_id, filename, content_type, size_bytes, storage_path, content_id)
       VALUES (?, ?, ?, ?, ?, NULL, ?)`,
    ).run(newId(), id, att.filename, att.contentType ?? "application/octet-stream", att.content.length, att.contentId ?? null);
  }

  recordUsage(db, userId, "receive", inbound.mailtrapMessageId);
  touchThread(db, threadId, now);
  bus?.emit({ type: "message.new", userId, messageId: id });
  autoAddRecentContact(db, userId, inbound.from.email, inbound.from.name ?? "");

  return { ok: true, messageId: id };
}

function touchThread(db: DB, threadId: string, ts: string) {
  db.prepare("UPDATE threads SET last_message_at = ? WHERE id = ?").run(ts, threadId);
}

function recordUsage(db: DB, userId: string | null, kind: string, mmid?: string) {
  db.prepare(
    "INSERT INTO usage_events (id, user_id, kind, mailtrap_message_id, created_at) VALUES (?, ?, ?, ?, ?)",
  ).run(newId(), userId, kind, mmid ?? null, new Date().toISOString());
}

export function autoAddRecentContact(db: DB, userId: string, email: string, name: string) {
  const existing = db
    .prepare("SELECT id FROM contacts WHERE user_id = ? AND email = ?")
    .get(userId, email);
  if (existing) {
    db.prepare("UPDATE contacts SET last_used_at = ? WHERE id = ?").run(
      new Date().toISOString(),
      (existing as { id: string }).id,
    );
    return;
  }
  db.prepare(
    "INSERT INTO contacts (id, user_id, name, email, source, last_used_at) VALUES (?, ?, ?, ?, 'recent', ?)",
  ).run(newId(), userId, name, email, new Date().toISOString());
}

export interface SendInput {
  to: { name?: string; email: string }[];
  cc?: { name?: string; email: string }[];
  bcc?: { name?: string; email: string }[];
  subject: string;
  html: string;
  text: string;
  attachments?: { filename: string; content: Buffer; contentType?: string }[];
  inReplyTo?: string;
  references?: string;
}

export interface SendResultExtended {
  ok: boolean;
  error?: string;
  quota?: { allowed: boolean; reason?: string; used: number; limit: number; remaining: number; resetsAt: Date };
  message?: MessageRow;
}

export async function sendMessage(
  db: DB,
  transport: MailTransport,
  userId: string,
  user: { display_name: string; local_part: string; daily_send_cap: number | null; inbound_address: string | null },
  input: SendInput,
  bus?: EventBus,
): Promise<SendResultExtended> {
  const recipientCount = (input.to.length || 1) + (input.cc?.length ?? 0) + (input.bcc?.length ?? 0);
  const usedToday = countSendsToday(db, userId);
  const quota = checkSendQuota(usedToday, recipientCount, {
    perUserCap: user.daily_send_cap,
    defaultCap: Number(process.env.DEFAULT_DAILY_SEND_CAP || 25),
  });
  if (!quota.allowed) {
    return { ok: false, quota: { ...quota, allowed: false }, error: quota.reason };
  }

  const fromEmail = `${user.local_part}@${process.env.MAIL_FROM_DOMAIN || "localhost"}`;
  const rfcMessageId = genMessageId();
  const fromHeader = `"${user.display_name}" <${fromEmail}>`;
  const threadId = findOrCreateThread(db, userId, input.subject);
  const id = newId();
  const now = new Date().toISOString();
  const { html, text } = sanitizeHtmlBody(input.html);

  const outbound: OutboundMessage = {
    from: { name: user.display_name, email: fromEmail },
    replyTo: user.inbound_address ?? undefined,
    to: input.to,
    cc: input.cc,
    bcc: input.bcc,
    subject: input.subject,
    html,
    text: text || input.text,
    attachments: input.attachments,
    inReplyTo: input.inReplyTo,
    references: input.references,
    rfcMessageId,
  };

  const result = await transport.send(outbound);
  const persisted = persistOutbound(db, userId, threadId, id, outbound, fromHeader, now, result);
  bus?.emit({ type: "message.new", userId, messageId: persisted.id });
  return {
    ok: result.ok,
    error: result.error,
    quota: { ...quota, allowed: true },
    message: persisted,
  };
}

function persistOutbound(
  db: DB,
  userId: string,
  threadId: string,
  id: string,
  msg: OutboundMessage,
  fromHeader: string,
  now: string,
  result: Awaited<ReturnType<MailTransport["send"]>>,
): MessageRow {
  const status = result.ok ? "sent" : "failed";
  const folder = result.ok ? "sent" : "drafts";
  const { text } = sanitizeHtmlBody(msg.html);
  db.prepare(
    `INSERT INTO messages (id, user_id, thread_id, direction, folder, mailtrap_message_id,
      rfc_message_id, in_reply_to, references_header, from_addr, to_addr, cc_addr, bcc_addr,
      reply_to, subject, html_sanitized, text, snippet, is_read, is_starred, status, error,
      sent_at, created_at)
     VALUES (@id, @uid, @tid, 'out', @folder, @mmid, @rfc, @irt, @refs, @from, @to, @cc, @bcc,
      @reply, @subj, @html, @text, @snip, 1, 0, @status, @err, @now, @now)`,
  ).run({
    id,
    uid: userId,
    tid: threadId,
    folder,
    mmid: result.messageId ?? null,
    rfc: msg.rfcMessageId,
    irt: msg.inReplyTo ?? null,
    refs: msg.references ?? null,
    from: fromHeader,
    to: serializeAddrs(msg.to),
    cc: serializeAddrs(msg.cc ?? []),
    bcc: serializeAddrs(msg.bcc ?? []),
    reply: msg.replyTo ?? null,
    subj: msg.subject,
    html: msg.html,
    text,
    snip: snippet(text),
    status,
    err: result.error ?? null,
    now,
  });

  for (const att of msg.attachments ?? []) {
    db.prepare(
      "INSERT INTO attachments (id, message_id, filename, content_type, size_bytes, storage_path, content_id) VALUES (?, ?, ?, ?, ?, NULL, ?)",
    ).run(newId(), id, att.filename, att.contentType ?? "application/octet-stream", att.content.length, att.contentId ?? null);
  }
  recordUsage(db, userId, "send", result.messageId);
  touchThread(db, threadId, now);
  return db.prepare("SELECT * FROM messages WHERE id = ?").get(id) as MessageRow;
}

export function countSendsToday(db: DB, userId: string): number {
  const row = db
    .prepare(
      "SELECT COUNT(*) AS c FROM usage_events WHERE user_id = ? AND kind = 'send' AND created_at >= ?",
    )
    .get(userId, dayStartIso()) as { c: number };
  return row.c;
}

function dayStartIso(): string {
  const d = new Date();
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate())).toISOString();
}

export function deliverLocalUsers(
  db: DB,
  userId: string,
  user: { local_part: string; inbound_address: string | null },
  recipients: { email: string }[],
  inbound: {
    rfcMessageId: string;
    subject: string;
    html: string;
    text: string;
    fromEmail: string;
    fromName: string;
  },
  bus?: EventBus,
): number {
  const domain = process.env.MAIL_FROM_DOMAIN || "localhost";
  let delivered = 0;
  for (const r of recipients) {
    const email = (r.email || "").toLowerCase();
    let target = db
      .prepare("SELECT * FROM users WHERE LOWER(local_part || '@' || ?) = ?")
      .get(domain, email) as any;
    if (!target) {
      target = db
        .prepare("SELECT * FROM users WHERE inbound_address = ?")
        .get(email) as any;
    }
    if (!target || target.id === userId) continue;
    ingestMessage(db, getTransportFn(), target.id, {
      mailtrapMessageId: `mock-deliver-${newId()}`,
      inboxId: target.inbound_inbox_id,
      from: { email: inbound.fromEmail, name: inbound.fromName },
      to: [email],
      cc: [],
      replyTo: user.inbound_address ?? undefined,
      subject: inbound.subject,
      html: inbound.html,
      text: inbound.text,
      inReplyTo: undefined,
      references: undefined,
      rfcMessageId: inbound.rfcMessageId,
      attachments: [],
      receivedAt: new Date().toISOString(),
    }, bus);
    delivered += 1;
  }
  return delivered;
}