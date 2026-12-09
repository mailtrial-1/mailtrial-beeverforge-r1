import { getDb } from "./db";
import { getTransport } from "./transport-factory";
import { ingestMessage } from "./mail-service";
import { eventBus } from "./events";
import { transportKind } from "./transport";

export async function runPollOnce(): Promise<{ ingested: number }> {
  const db = getDb();
  const transport = getTransport();

  const users = db
    .prepare("SELECT * FROM users WHERE status = 'active' AND inbound_inbox_id IS NOT NULL")
    .all() as any[];

  let ingested = 0;
  for (const user of users) {
    const sync = db
      .prepare("SELECT last_cursor FROM sync_state WHERE inbox_id = ?")
      .get(user.inbound_inbox_id) as { last_cursor: string } | undefined;

    const since = sync?.last_cursor;
    const messages = await transport.listMessages(user.inbound_inbox_id, since);
    for (const m of messages) {
      const result = ingestMessage(db, transport, user.id, m, eventBus);
      if (result.ok && !result.alreadyIngested) ingested += 1;
    }

    // advance cursor to newest seen
    let maxCursor = since || "";
    for (const m of messages) {
      if (m.receivedAt > maxCursor) maxCursor = m.receivedAt;
    }
    db.prepare(
      "INSERT INTO sync_state (inbox_id, last_cursor, last_polled_at) VALUES (?, ?, ?) ON CONFLICT(inbox_id) DO UPDATE SET last_cursor=excluded.last_cursor, last_polled_at=excluded.last_polled_at",
    ).run(user.inbound_inbox_id, maxCursor, new Date().toISOString());
  }

  return { ingested };
}

export function pollingEnabled(): boolean {
  const seconds = Number(process.env.INBOUND_POLL_SECONDS ?? 60);
  return seconds > 0 && transportKind() !== "mock";
}