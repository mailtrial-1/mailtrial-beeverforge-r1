import { NextRequest } from "next/server";
import { getDb } from "@/lib/db";
import { ingestMessage, InboundMessage } from "@/lib/mail-service";
import { getTransport } from "@/lib/transport-factory";
import { transportKind } from "@/lib/transport";
import { eventBus } from "@/lib/events";
import { json, jsonError } from "@/lib/http";

export async function POST(req: NextRequest) {
  if (transportKind() !== "mock") return jsonError("Only available in mock mode", 404);

  const body = await req.json().catch(() => null);
  if (!body) return jsonError("Invalid JSON", 400);

  const db = getDb();
  const transport = getTransport();
  const user = db
    .prepare("SELECT * FROM users WHERE inbound_address = ? OR inbound_inbox_id = ?")
    .get(body.recipient, body.recipient) as any;

  if (!user) return jsonError("No local user for recipient", 404);

  const inbound: InboundMessage = {
    mailtrapMessageId: body.mailtrapMessageId ?? `mock-${Date.now()}`,
    inboxId: user.inbound_inbox_id,
    from: body.from ?? { email: "external@example.com" },
    to: [body.recipient],
    cc: body.cc ?? [],
    replyTo: body.replyTo,
    subject: body.subject ?? "",
    html: body.html ?? "",
    text: body.text ?? "",
    inReplyTo: body.inReplyTo,
    references: body.references,
    rfcMessageId: body.rfcMessageId,
    attachments: (body.attachments ?? []).map((a: any) => ({
      filename: a.filename,
      content: Buffer.from(a.content ?? "", "base64"),
      contentType: a.contentType,
    })),
    receivedAt: new Date().toISOString(),
  };

  const result = ingestMessage(db, transport, user.id, inbound, eventBus);
  return json({ ok: result.ok, alreadyIngested: !!result.alreadyIngested, messageId: result.messageId });
}