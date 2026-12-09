import { NextRequest } from "next/server";
import { currentUser } from "@/lib/session";
import { eventBus, MailEvent } from "@/lib/events";
import { jsonError } from "@/lib/http";

export async function GET(req: NextRequest) {
  const user = currentUser();
  if (!user) return jsonError("Unauthorized", 401);

  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    start(controller) {
      const send = (data: unknown) => {
        controller.enqueue(encoder.encode(`data: ${JSON.stringify(data)}\n\n`));
      };
      send({ type: "hello" });
      const unsubscribe = eventBus.subscribe((event: MailEvent) => {
        if (event.userId === user.id) {
          send(event);
        }
      });
      const keepAlive = setInterval(() => send({ type: "ping" }), 15000);
      req.signal.addEventListener("abort", () => {
        clearInterval(keepAlive);
        unsubscribe();
        controller.close();
      });
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache",
      Connection: "keep-alive",
    },
  });
}