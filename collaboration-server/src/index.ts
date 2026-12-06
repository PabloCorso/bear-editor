import { routePartykitRequest } from "partyserver";
import type { Connection, ConnectionContext, WSMessage } from "partyserver";
import { YServer } from "y-partyserver";

const roomPath =
  /^\/parties\/rooms\/bear-editor-v1-[a-f0-9-]{36}\.[a-f0-9-]{36}$/;
const maxMessage = 8 * 1024 * 1024;

export class Rooms extends YServer {
  // The shared document stays in memory, with no onSave/onLoad persistence.
  static options = { hibernate: false };
  private budgets = new Map<
    string,
    { start: number; messages: number; bytes: number }
  >();

  onConnect(connection: Connection, context: ConnectionContext) {
    if ([...this.getConnections()].length > 8) {
      connection.close(1008, "Room is full");
      return;
    }
    super.onConnect(connection, context);
  }

  onMessage(connection: Connection, message: WSMessage) {
    if (typeof message === "string" || message.byteLength > maxMessage) {
      connection.close(1009, "Invalid message size or format");
      return;
    }
    const now = Date.now();
    let budget = this.budgets.get(connection.id);
    if (!budget || now - budget.start >= 10000) {
      budget = { start: now, messages: 0, bytes: 0 };
      this.budgets.set(connection.id, budget);
    }
    budget.messages++;
    budget.bytes += message.byteLength;
    if (budget.messages > 500 || budget.bytes > 16 * 1024 * 1024) {
      connection.close(1008, "Rate limit exceeded");
      return;
    }
    super.onMessage(connection, message);
  }

  onClose(
    connection: Connection,
    code: number,
    reason: string,
    clean: boolean,
  ) {
    this.budgets.delete(connection.id);
    super.onClose(connection, code, reason, clean);
  }
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === "/health") return new Response("OK");
    if (!roomPath.test(url.pathname))
      return new Response("Not found", { status: 404 });
    if (request.headers.get("Upgrade")?.toLowerCase() !== "websocket")
      return new Response("WebSocket required", { status: 426 });
    const origin = request.headers.get("Origin");
    const previewOrigin =
      origin &&
      new RegExp(
        `^https://(deploy-preview-[0-9]+--)?${env.NETLIFY_SITE.replace(/[^a-z0-9-]/g, "")}\\.netlify\\.app$`,
      ).test(origin);
    if (
      !origin ||
      (!previewOrigin &&
        !/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$|^https:\/\/(www\.)?beareditor\.com$/.test(
          origin,
        ))
    )
      return new Response("Origin not allowed", { status: 403 });
    const { success } = await env.CONNECT_LIMIT.limit({
      key: request.headers.get("CF-Connecting-IP") || "local",
    });
    if (!success) return new Response("Too many connections", { status: 429 });
    return (
      (await routePartykitRequest(request, env)) ||
      new Response("Not found", { status: 404 })
    );
  },
} satisfies ExportedHandler<Env>;
