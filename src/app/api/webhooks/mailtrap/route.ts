import { NextRequest } from "next/server";
import { getDb } from "@/lib/db";
import { verifyWebhookSignature } from "@/lib/webhook";
import { ingestMessage } from "@/lib/mail-service";
import { getTransport } from "@/lib/transport-factory";
import { eventBus } from "@/lib/events";
import { json, jsonError } from "@/lib/http";

export async function POST(req: NextRequest) {
  const raw = await req.text();
  const sig = req.headers.get("Mailtrap-Signature") ?? req.headers.get("mailtrap-signature") ?? "";
  const secret = process.env.MAILTRAP_WEBHOOK_SECRET || "";

  if (!verifyWebhookSignature(raw, sig, secret)) {
    return jsonError("Invalid signature", 401);
  }

  let payload: any;
  try {
    payload = JSON.parse(raw);
  } catch {
    return jsonError("Invalid payload", 400);
  }

  const db = getDb();
  const transport = getTransport();

  // The payload references event/message ids. Resolve to a user by inbox id.
  const inboxId = payload.inbox_id ?? payload.inbox?.id ?? payload.data?.inbox_id;
  const messageId = payload.message_id ?? payload.data?.message_id ?? payload.id;

  const user = inboxId
    ? (db.prepare("SELECT * FROM users WHERE inbound_inbox_id = ?").get(inboxId) as any)
    : null;
  if (!user) {
    // We still ack to avoid Mailtrap retry storms; polling will recover.
    return json({ received: true, resolved: false });
  }

  const parsed = await transport.getMessage(messageId);
  if (!parsed) {
    return json({ received: true, ingested: false, reason: "message not found yet" });
  }

  const result = ingestMessage(db, transport, user.id, parsed, eventBus);
  return json({ received: true, ingested: result.ok, alreadyIngested: !!result.alreadyIngested });
}