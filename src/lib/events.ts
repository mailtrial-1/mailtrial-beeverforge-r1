import { EventEmitter } from "node:events";

export type MailEvent =
  | { type: "message.new"; userId: string; messageId: string }
  | { type: "message.updated"; userId: string; messageId: string }
  | { type: "quota.updated"; userId: string; used: number; limit: number };

export class EventBus {
  private emitter = new EventEmitter();

  emit<E extends MailEvent>(event: E) {
    this.emitter.emit("event", event);
  }

  subscribe(listener: (event: MailEvent) => void): () => void {
    const fn = (e: MailEvent) => listener(e);
    this.emitter.on("event", fn);
    return () => this.emitter.off("event", fn);
  }
}

export const eventBus = new EventBus();