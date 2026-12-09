import { NextRequest } from "next/server";
import { getDb } from "@/lib/db";
import { currentUser } from "@/lib/session";
import { newId } from "@/lib/auth";
import { json, jsonError } from "@/lib/http";
import { eventBus } from "@/lib/events";

async function getOwnedMessage(userId: string, id: string) {
  return getDb().prepare("SELECT * FROM messages WHERE id = ? AND user_id = ?").get(id, userId) as any;
}

export async function GET(req: NextRequest, { params }: { params: { id: string } }) {
  const user = currentUser();
  if (!user) return jsonError("Unauthorized", 401);
  const db = getDb();
  const m = await getOwnedMessage(user.id, params.id);
  if (!m) return jsonError("Not found", 404);

  const atts = db.prepare("SELECT id, filename, content_type, size_bytes, content_id FROM attachments WHERE message_id = ?").all(m.id);
  const labels = db
    .prepare(
      "SELECT l.id, l.name, l.color FROM labels l JOIN message_labels ml ON ml.label_id = l.id WHERE ml.message_id = ?",
    )
    .all(m.id);
  const thread = db
    .prepare(
      "SELECT id, subject, COALESCE(sent_at, received_at, created_at) AS ts, is_read, is_starred, from_addr, snippet FROM messages WHERE thread_id = ? ORDER BY COALESCE(sent_at, received_at, created_at) ASC",
    )
    .all(m.thread_id);

  return json({ message: m, attachments: atts, labels, thread });
}

export async function PATCH(req: NextRequest, { params }: { params: { id: string } }) {
  const user = currentUser();
  if (!user) return jsonError("Unauthorized", 401);
  const db = getDb();
  const m = await getOwnedMessage(user.id, params.id);
  if (!m) return jsonError("Not found", 404);

  const body = await req.json().catch(() => null);
  if (!body) return jsonError("Invalid JSON", 400);

  if ("is_read" in body) db.prepare("UPDATE messages SET is_read = ? WHERE id = ?").run(body.is_read ? 1 : 0, m.id);
  if ("is_starred" in body) db.prepare("UPDATE messages SET is_starred = ? WHERE id = ?").run(body.is_starred ? 1 : 0, m.id);

  if (body.folder === "trash") {
    db.prepare("UPDATE messages SET deleted_at = ? WHERE id = ?").run(new Date().toISOString(), m.id);
  } else if (body.folder === "inbox" && m.deleted_at) {
    db.prepare("UPDATE messages SET deleted_at = NULL WHERE id = ?").run(m.id);
  }

  if (body.addLabel) {
    let label = db.prepare("SELECT * FROM labels WHERE user_id = ? AND name = ?").get(user.id, body.addLabel) as any;
    if (!label) {
      label = { id: newId() };
      db.prepare("INSERT INTO labels (id, user_id, name) VALUES (?, ?, ?)").run(label.id, user.id, body.addLabel);
    }
    db.prepare("INSERT OR IGNORE INTO message_labels (message_id, label_id) VALUES (?, ?)").run(m.id, label.id);
  }
  if (body.removeLabel) {
    const label = db.prepare("SELECT * FROM labels WHERE user_id = ? AND name = ?").get(user.id, body.removeLabel) as any;
    if (label) db.prepare("DELETE FROM message_labels WHERE message_id = ? AND label_id = ?").run(m.id, label.id);
  }

  eventBus.emit({ type: "message.updated", userId: user.id, messageId: m.id });
  return json({ ok: true });
}

export async function DELETE(req: NextRequest, { params }: { params: { id: string } }) {
  const user = currentUser();
  if (!user) return jsonError("Unauthorized", 401);
  const db = getDb();
  const m = await getOwnedMessage(user.id, params.id);
  if (!m) return jsonError("Not found", 404);
  if (!m.deleted_at) return jsonError("Move to Trash first", 400);
  db.prepare("DELETE FROM messages WHERE id = ?").run(m.id);
  return json({ ok: true });
}