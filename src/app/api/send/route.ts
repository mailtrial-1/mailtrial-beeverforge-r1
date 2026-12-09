import { NextRequest } from "next/server";
import { getDb } from "@/lib/db";
import { currentUser } from "@/lib/session";
import { getTransport } from "@/lib/transport-factory";
import { sendMessage, deliverLocalUsers } from "@/lib/mail-service";
import { transportKind } from "@/lib/transport";
import { eventBus } from "@/lib/events";
import { json, jsonError } from "@/lib/http";

const BLOCKED_EXT = /\.(exe|bat|cmd|js|msi|scr)$/i;

export async function POST(req: NextRequest) {
  const user = currentUser();
  if (!user) return jsonError("Unauthorized", 401);

  const body = await req.json().catch(() => null);
  if (!body) return jsonError("Invalid JSON", 400);

  const { to, cc, bcc, subject, html, text, attachments, inReplyTo, references } = body;

  if (!to || !Array.isArray(to) || to.length === 0)
    return jsonError("At least one recipient is required", 400);
  if (attachments && (!Array.isArray(attachments) || attachments.length > 10))
    return jsonError("Maximum 10 attachments", 400);

  let totalSize = 0;
  const parsedAttachments = [];
  for (const att of attachments ?? []) {
    if (BLOCKED_EXT.test(att.filename))
      return jsonError(`Blocked executable type: ${att.filename}`, 400);
    if (typeof att.content !== "string") return jsonError("Attachment content must be base64", 400);
    const buf = Buffer.from(att.content, "base64");
    totalSize += buf.length;
    parsedAttachments.push({
      filename: att.filename,
      content: buf,
      contentType: att.contentType,
    });
  }
  if (totalSize > 2 * 1024 * 1024) return jsonError("Attachments exceed 2 MB total", 400);

  const result = await sendMessage(
    getDb(),
    getTransport(),
    user.id,
    {
      display_name: user.display_name,
      local_part: user.local_part,
      daily_send_cap: user.daily_send_cap,
      inbound_address: user.inbound_address,
    },
    {
      to: to.map((r: any) => ({ email: r.email, name: r.name })),
      cc: (cc ?? []).map((r: any) => ({ email: r.email, name: r.name })),
      bcc: (bcc ?? []).map((r: any) => ({ email: r.email, name: r.name })),
      subject: subject ?? "",
      html: html ?? "",
      text: text ?? "",
      attachments: parsedAttachments,
      inReplyTo,
      references,
    },
    eventBus,
  );

  if (!result.ok) {
    return jsonError(result.error ?? result.quota?.reason ?? "Send failed", 400);
  }

  const delivered = transportKind() === "mock" && result.message
    ? deliverLocalUsers(
        getDb(),
        user.id,
        { local_part: user.local_part, inbound_address: user.inbound_address },
        [...to.map((r: any) => ({ email: r.email })), ...(cc ?? []).map((r: any) => ({ email: r.email })),
          ...(bcc ?? []).map((r: any) => ({ email: r.email }))],
        {
          rfcMessageId: result.message.rfc_message_id ?? "",
          subject: subject ?? "",
          html: html ?? "",
          text: text ?? "",
          fromEmail: `${user.local_part}@${process.env.MAIL_FROM_DOMAIN || "localhost"}`,
          fromName: user.display_name,
        },
        eventBus,
      )
    : 0;

  return json({ ok: true, messageId: result.message?.id, quota: result.quota, delivered });
}