export interface OutboundMessage {
  from: { name: string; email: string };
  replyTo?: string;
  to: { name?: string; email: string }[];
  cc?: { name?: string; email: string }[];
  bcc?: { name?: string; email: string }[];
  subject: string;
  html: string;
  text: string;
  attachments?: {
    filename: string;
    content: Buffer;
    contentType?: string;
    contentId?: string;
  }[];
  inReplyTo?: string;
  references?: string;
  rfcMessageId: string;
}

export interface SendResult {
  ok: boolean;
  messageId?: string;
  error?: string;
  retryable?: boolean;
}

export interface InboundMessage {
  mailtrapMessageId: string;
  inboxId: string;
  from: { name?: string; email: string };
  to: string[];
  cc: string[];
  replyTo?: string;
  subject: string;
  html: string;
  text: string;
  inReplyTo?: string;
  references?: string;
  rfcMessageId?: string;
  attachments: {
    filename: string;
    content: Buffer;
    contentType?: string;
    contentId?: string;
  }[];
  receivedAt: string;
}

export interface MailTransport {
  send(msg: OutboundMessage): Promise<SendResult>;
  createInbox(name: string): Promise<{ inboxId: string; address: string }>;
  listMessages(inboxId: string, since?: string): Promise<InboundMessage[]>;
  getMessage(id: string, inboxId?: string): Promise<InboundMessage | null>;
  getAttachment(messageId: string, contentId: string): Promise<Buffer | null>;
}

export function transportKind(): "mailtrap" | "mock" {
  const v = process.env.MAIL_TRANSPORT;
  if (v === "mailtrap") return "mailtrap";
  return "mock";
}