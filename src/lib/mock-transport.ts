import { MailTransport, OutboundMessage, SendResult, InboundMessage } from "./transport";

export class MockTransport implements MailTransport {
  private inboxes = new Map<string, { inboxId: string; address: string }>();
  private messages: InboundMessage[] = [];
  private sent: OutboundMessage[] = [];
  private counter = 0;

  async send(msg: OutboundMessage): Promise<SendResult> {
    this.sent.push(msg);
    this.counter += 1;
    return { ok: true, messageId: `mock-${this.counter}` };
  }

  async createInbox(name: string): Promise<{ inboxId: string; address: string }> {
    const inboxId = `mock-inbox-${this.counter + 1000}-${name}`;
    this.counter += 1;
    const address = `${name}-${this.counter}@inbound-mailtrap.io`;
    const inbox = { inboxId, address };
    this.inboxes.set(name, inbox);
    return inbox;
  }

  async listMessages(inboxId?: string, since?: string): Promise<InboundMessage[]> {
    if (!since) return this.messages;
    return this.messages.filter((m) => m.receivedAt > since);
  }

  async getMessage(id: string, inboxId?: string): Promise<InboundMessage | null> {
    return this.messages.find((m) => m.mailtrapMessageId === id) ?? null;
  }

  async getAttachment(messageId: string, contentId: string): Promise<Buffer | null> {
    const m = this.messages.find((x) => x.mailtrapMessageId === messageId);
    if (!m) return null;
    const a = m.attachments.find((x) => x.contentId === contentId);
    return a?.content ?? null;
  }

  pushInbound(msg: InboundMessage) {
    this.messages.push(msg);
  }

  get sentCount() {
    return this.sent.length;
  }
}