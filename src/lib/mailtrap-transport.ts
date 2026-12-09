import { MailTransport, OutboundMessage, SendResult, InboundMessage } from "./transport";

const ACCOUNT_BASE = "https://mailtrap.io";
const SEND_URL = "https://send.api.mailtrap.io/api/send";

function apiToken(): string {
  return process.env.MAILTRAP_API_TOKEN || "";
}

function accountId(): string {
  return process.env.MAILTRAP_ACCOUNT_ID || "";
}

function delay(ms: number) {
  return new Promise((r) => setTimeout(r, ms));
}

function parseAddr(raw: any): { name?: string; email: string } {
  if (typeof raw === "string") {
    const m = raw.match(/^(.*?)\s*<([^>]+)>$/);
    if (m) return { name: m[1].trim(), email: m[2] };
    return { email: raw };
  }
  if (raw && typeof raw === "object") {
    return { name: raw.name, email: raw.email ?? raw.address ?? "" };
  }
  return { email: "" };
}

function headerValue(msg: any, name: string): string | undefined {
  const headers = msg.headers ?? {};
  const key = Object.keys(headers).find((k) => k.toLowerCase() === name);
  if (!key) return undefined;
  const v = headers[key];
  return Array.isArray(v) ? v[0] : v;
}

async function request(
  url: string,
  init: RequestInit,
  opts: { retryable?: boolean } = {},
): Promise<{ status: number; json: unknown }> {
  const headers: Record<string, string> = {
    Authorization: `Bearer ${apiToken()}`,
    "Content-Type": "application/json",
    ...(init.headers as Record<string, string>),
  };
  const retryable = opts.retryable ?? true;
  let lastStatus = 0;
  let lastBody = "";
  for (let attempt = 0; attempt < 3; attempt++) {
    const res = await fetch(url, { ...init, headers });
    lastStatus = res.status;
    lastBody = await res.text();
    const isRetryable = res.status === 429 || res.status >= 500;
    if (!isRetryable || !retryable) break;
    if (attempt < 2) await delay(Math.pow(2, attempt) * 1000);
  }
  let json: unknown = null;
  try {
    json = lastBody ? JSON.parse(lastBody) : null;
  } catch {
    json = null;
  }
  return { status: lastStatus, json };
}

export class MailtrapTransport implements MailTransport {
  async send(msg: OutboundMessage): Promise<SendResult> {
    const payload = mailtrapSendPayload(msg);
    try {
      const { status, json } = await request(SEND_URL, {
        method: "POST",
        body: JSON.stringify(payload),
      });
      if (status >= 200 && status < 300) {
        const id = (json as any)?.message_id ?? (json as any)?.id ?? undefined;
        return { ok: true, messageId: id };
      }
      const retryable = status === 429 || status >= 500;
      const detail =
        (json as any)?.errors?.join("; ") || (json as any)?.message || `HTTP ${status}`;
      return { ok: false, error: detail, retryable };
    } catch (e) {
      return {
        ok: false,
        error: e instanceof Error ? e.message : String(e),
        retryable: true,
      };
    }
  }

  async createInbox(name: string): Promise<{ inboxId: string; address: string }> {
    const folder = process.env.MAILTRAP_INBOUND_FOLDER || `mailtrial`;
    const folderId = await this.ensureFolder(folder);
    const { status, json } = await request(
      `${ACCOUNT_BASE}/api/inbound/folders/${folderId}/inboxes`,
      { method: "POST", body: JSON.stringify({ name }) },
    );
    if (status >= 200 && status < 300) {
      const id = (json as any).id ?? (json as any).inbox_id;
      const address = (json as any).address ?? (json as any).email_address;
      return { inboxId: String(id), address: String(address) };
    }
    throw new Error(
      `Failed to create inbox: ${(json as any)?.errors?.join("; ") || `HTTP ${status}`}`,
    );
  }

  private async ensureFolder(name: string): Promise<string> {
    const { status, json } = await request(`${ACCOUNT_BASE}/api/inbound/folders`, {
      method: "POST",
      body: JSON.stringify({ name }),
    });
    if (status >= 200 && status < 300) {
      return String((json as any).id ?? (json as any).folder_id);
    }
    const list = await request(`${ACCOUNT_BASE}/api/inbound/folders`, { method: "GET" });
    const folders = (list.json as any)?.data ?? (list.json as any) ?? [];
    const found = (folders as any[]).find((f) => f.name === name);
    if (found) return String(found.id);
    throw new Error("Could not find or create inbound folder");
  }

  async listMessages(inboxId: string, since?: string): Promise<InboundMessage[]> {
    const qs = since ? `?since=${encodeURIComponent(since)}` : "";
    const { status, json } = await request(
      `${ACCOUNT_BASE}/api/inbound/inboxes/${inboxId}/messages${qs}`,
      { method: "GET" },
    );
    if (status !== 200) return [];
    const list = (json as any)?.data ?? (json as any) ?? [];
    const out: InboundMessage[] = [];
    for (const raw of list as any[]) {
      const full = await this.getMessage(raw.id, inboxId);
      if (full) out.push(full);
    }
    return out;
  }

  async getMessage(id: string, inboxId?: string): Promise<InboundMessage | null> {
    const inbox = inboxId ?? "";
    const { status, json } = await request(
      `${ACCOUNT_BASE}/api/inbound/inboxes/${inbox}/messages/${id}`,
      { method: "GET" },
    );
    if (status !== 200) return null;
    const m = json as any;
    return {
      mailtrapMessageId: String(m.id ?? id),
      inboxId: inbox,
      from: parseAddr(m.from ?? m.from_email),
      to: (m.to ?? []).map((x: any) => parseAddr(x).email),
      cc: (m.cc ?? []).map((x: any) => parseAddr(x).email),
      replyTo: m.reply_to ?? undefined,
      subject: m.subject ?? "",
      html: m.html_body ?? "",
      text: m.text_body ?? m.text ?? "",
      inReplyTo: headerValue(m, "in-reply-to"),
      references: headerValue(m, "references"),
      rfcMessageId: headerValue(m, "message-id"),
      attachments: (m.attachments ?? []).map((a: any) => ({
        filename: a.filename,
        content: Buffer.from(a.content ?? "", "base64"),
        contentType: a.content_type,
        contentId: a.content_id,
      })),
      receivedAt: m.created_at ?? new Date().toISOString(),
    };
  }

  async getAttachment(messageId: string, contentId: string): Promise<Buffer | null> {
    return null;
  }
}

function mailtrapSendPayload(msg: OutboundMessage) {
  return {
    from: { name: msg.from.name, email: msg.from.email },
    to: msg.to.map((t) => ({ email: t.email, name: t.name })),
    cc: (msg.cc ?? []).map((t) => ({ email: t.email, name: t.name })),
    bcc: (msg.bcc ?? []).map((t) => ({ email: t.email, name: t.name })),
    subject: msg.subject,
    text: msg.text,
    html: msg.html,
    attachments: (msg.attachments ?? []).map((a) => ({
      filename: a.filename,
      content: a.content.toString("base64"),
      type: a.contentType,
      disposition: "attachment",
    })),
    headers: {
      ...(msg.replyTo ? { "Reply-To": msg.replyTo } : {}),
      ...(msg.inReplyTo ? { "In-Reply-To": msg.inReplyTo } : {}),
      ...(msg.references ? { References: msg.references } : {}),
      "Message-ID": msg.rfcMessageId,
    },
  };
}