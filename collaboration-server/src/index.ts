import { routePartykitRequest } from "partyserver";
import type { Connection, ConnectionContext, WSMessage } from "partyserver";
import { YServer } from "y-partyserver";
import * as Y from "yjs";
import * as awareness from "y-protocols/awareness";

const roomPath =
  /^\/parties\/rooms\/bear-editor-(?:v1-[a-f0-9-]{36}\.[a-f0-9-]{36}|name-[a-z0-9][a-z0-9-]{0,31})$/;
const maxMessage = 8 * 1024 * 1024;
const retention = 24 * 60 * 60 * 1000;
const chunkSize = 64 * 1024;
type PresenceState = { __ypsAwarenessIds?: number[]; presence?: number[] };

export class Rooms extends YServer {
  static options = { hibernate: true };
  declare document: InstanceType<typeof YServer>["document"];
  private ended = false;
  private generation?: string;
  private needsFreshDocument = false;
  private resetting?: Promise<void>;
  private writes = 0;
  private budgets = new Map<
    string,
    { start: number; messages: number; bytes: number }
  >();

  async onLoad() {
    this.ctx.setWebSocketAutoResponse(
      new WebSocketRequestResponsePair("__YPS:ping", "__YPS:pong"),
    );
    const sql = this.ctx.storage.sql;
    sql.exec(
      "CREATE TABLE IF NOT EXISTS updates (id INTEGER PRIMARY KEY, data BLOB NOT NULL)",
    );
    this.ended = Boolean(await this.ctx.storage.get("ended"));
    if (this.name.startsWith("bear-editor-name-")) {
      sql.exec(
        "CREATE TABLE IF NOT EXISTS room_generation (id TEXT PRIMARY KEY)",
      );
      this.generation = sql
        .exec<{ id: string }>("SELECT id FROM room_generation")
        .toArray()[0]?.id;
    }
    const rows = sql
      .exec<{ data: ArrayBuffer }>("SELECT data FROM updates ORDER BY id")
      .toArray();
    // Each stored sequence is a complete Yjs update (large updates are split by
    // the storage layer below and reassembled before applying).
    let pieces: Uint8Array[] = [];
    for (const { data } of rows) {
      const bytes = new Uint8Array(data);
      pieces.push(bytes.subarray(1));
      if (bytes[0] === 1) {
        const update = new Uint8Array(pieces.reduce((n, p) => n + p.length, 0));
        let offset = 0;
        for (const piece of pieces) {
          update.set(piece, offset);
          offset += piece.length;
        }
        Y.applyUpdate(this.document, update);
        pieces = [];
        this.writes++;
      }
    }
    for (const rawConnection of this.getConnections()) {
      const connection = rawConnection as Connection<PresenceState>;
      if (connection.state?.presence)
        awareness.applyAwarenessUpdate(
          this.document.awareness,
          Uint8Array.from(connection.state.presence),
          connection,
        );
    }
    // Persist synchronously before YServer broadcasts the update. A debounced
    // onSave alone could lose edits on eviction or explicit cleanup.
    this.document.on("update", (update: Uint8Array) => {
      if (this.ended) return;
      this.ctx.storage.transactionSync(() => {
        if (++this.writes >= 128 || (this.writes === 1 && this.generation)) {
          if (this.writes === 1 && this.generation)
            sql.exec(
              "INSERT INTO room_generation (id) VALUES (?)",
              this.generation,
            );
          sql.exec("DELETE FROM updates");
          update = Y.encodeStateAsUpdate(this.document);
          this.writes = 1;
        }
        for (let offset = 0; offset < update.length; offset += chunkSize) {
          const piece = update.subarray(offset, offset + chunkSize);
          const row = new Uint8Array(piece.length + 1);
          row[0] = offset + piece.length === update.length ? 1 : 0;
          row.set(piece, 1);
          sql.exec("INSERT INTO updates (data) VALUES (?)", row.buffer);
        }
      });
    });
  }

  async onRequest(request: Request) {
    if (!this.name.startsWith("bear-editor-name-") || request.method !== "POST")
      return new Response("Not found", { status: 404 });
    if (this.needsFreshDocument && !this.resetting) {
      // A reused name must start with a completely new CRDT, not a cleared
      // Y.Map: deleted structs can still conflict with independent seeds.
      const SharedDocument = this.document
        .constructor as new () => InstanceType<typeof YServer>["document"];
      this.document.destroy();
      this.document = new SharedDocument();
      this.needsFreshDocument = false;
      this.resetting = Promise.resolve(super.onStart()).finally(() => {
        this.resetting = undefined;
      });
    }
    if (this.resetting) await this.resetting;
    if (this.ended) return new Response("Room ended", { status: 410 });
    if (this.generation)
      return Response.json({ created: false, generation: this.generation });
    const bytes = new Uint8Array(await request.arrayBuffer());
    if (bytes.length > maxMessage)
      return new Response("Level too large", { status: 413 });
    // Another request may have initialized the room while reading the body.
    if (this.ended) return new Response("Room ended", { status: 410 });
    if (this.generation)
      return Response.json({ created: false, generation: this.generation });
    const candidate = new Y.Doc();
    try {
      Y.applyUpdate(candidate, bytes);
      if (candidate.getMap("level").get("version") !== 1)
        return new Response("Invalid level", { status: 400 });
      this.ctx.storage.sql.exec(
        "CREATE TABLE IF NOT EXISTS updates (id INTEGER PRIMARY KEY, data BLOB NOT NULL)",
      );
      this.ctx.storage.sql.exec(
        "CREATE TABLE IF NOT EXISTS room_generation (id TEXT PRIMARY KEY)",
      );
      this.generation = crypto.randomUUID();
      Y.applyUpdate(this.document, bytes);
      await this.ctx.storage.setAlarm(Date.now() + retention);
      return Response.json({ created: true, generation: this.generation });
    } catch {
      return new Response("Invalid level", { status: 400 });
    } finally {
      candidate.destroy();
    }
  }

  async onConnect(connection: Connection, context: ConnectionContext) {
    if (
      this.ended ||
      (this.name.startsWith("bear-editor-name-") &&
        (!this.generation ||
          new URL(context.request.url).searchParams.get("generation") !==
            this.generation))
    ) {
      connection.close(4000, "Room ended");
      return;
    }
    if ([...this.getConnections()].length > 8) {
      connection.close(1008, "Room is full");
      return;
    }
    await this.ctx.storage.deleteAlarm();
    super.onConnect(connection, context);
  }

  onMessage(connection: Connection, message: WSMessage) {
    if (
      this.ended ||
      (this.name.startsWith("bear-editor-name-") &&
        (!connection.uri ||
          new URL(connection.uri).searchParams.get("generation") !==
            this.generation))
    )
      return;
    if (message === "__YPS:end") return this.endRoom();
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
    const bytes =
      message instanceof ArrayBuffer
        ? new Uint8Array(message)
        : new Uint8Array(
            message.buffer,
            message.byteOffset,
            message.byteLength,
          );
    if (bytes[0] === 1 && bytes.length > 1024) {
      connection.close(1009, "Presence message too large");
      return;
    }
    super.onMessage(connection, message);
    if (bytes[0] === 1) {
      const conn = connection as Connection<PresenceState>;
      const ids = conn.state?.__ypsAwarenessIds ?? [];
      const presence = awareness.encodeAwarenessUpdate(
        this.document.awareness,
        ids.filter((id) => this.document.awareness.getStates().has(id)),
      );
      conn.setState({
        __ypsAwarenessIds: Array.from(ids),
        presence: Array.from(presence),
      });
    }
  }

  async onClose(
    connection: Connection,
    code: number,
    reason: string,
    clean: boolean,
  ) {
    this.budgets.delete(connection.id);
    if (
      this.name.startsWith("bear-editor-name-") &&
      (!connection.uri ||
        new URL(connection.uri).searchParams.get("generation") !==
          this.generation)
    )
      return;
    super.onClose(connection, code, reason, clean);
    if (
      !this.ended &&
      ![...this.getConnections()].some(
        (c) => c !== connection && c.readyState === WebSocket.OPEN,
      )
    )
      await this.ctx.storage.setAlarm(Date.now() + retention);
  }

  async onAlarm() {
    if (
      this.ended ||
      ![...this.getConnections()].some((c) => c.readyState === WebSocket.OPEN)
    ) {
      this.ended = true;
      await this.ctx.storage.deleteAll();
      if (this.name.startsWith("bear-editor-name-")) {
        this.needsFreshDocument = true;
        this.writes = 0;
        this.generation = undefined;
        this.ended = false;
      }
    }
  }

  private async endRoom() {
    this.ended = true;
    for (const connection of this.getConnections())
      connection.close(4000, "Room ended");
    await this.ctx.storage.deleteAll();
    if (this.name.startsWith("bear-editor-name-")) {
      this.needsFreshDocument = true;
      this.writes = 0;
      this.generation = undefined;
      this.ended = false;
      return;
    }
    // A short-lived marker prevents disconnected clients from re-seeding an
    // explicitly ended room on automatic reconnect. No level data remains.
    await this.ctx.storage.put("ended", true);
    await this.ctx.storage.setAlarm(Date.now() + retention);
  }
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === "/health") return new Response("OK");
    if (!roomPath.test(url.pathname))
      return new Response("Not found", { status: 404 });
    const named = url.pathname.includes("/bear-editor-name-");
    const websocket =
      request.headers.get("Upgrade")?.toLowerCase() === "websocket";
    if (!websocket && !named)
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
    const cors = {
      "Access-Control-Allow-Origin": origin,
      "Access-Control-Allow-Methods": "POST, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type",
      Vary: "Origin",
    };
    if (named && request.method === "OPTIONS")
      return new Response(null, { status: 204, headers: cors });
    if (!websocket && request.method !== "POST")
      return new Response("Method not allowed", { status: 405, headers: cors });
    const { success } = await env.CONNECT_LIMIT.limit({
      key: request.headers.get("CF-Connecting-IP") || "local",
    });
    if (!success)
      return new Response("Too many connections", {
        status: 429,
        headers: cors,
      });
    const response =
      (await routePartykitRequest(request, env)) ||
      new Response("Not found", { status: 404 });
    if (websocket) return response;
    return new Response(response.body, {
      status: response.status,
      headers: { ...cors, "Content-Type": "application/json" },
    });
  },
} satisfies ExportedHandler<Env>;
