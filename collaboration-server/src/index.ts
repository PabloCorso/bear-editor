import { routePartykitRequest } from "partyserver";
import type { Connection, ConnectionContext, WSMessage } from "partyserver";
import { YServer } from "y-partyserver";
import * as Y from "yjs";
import * as awareness from "y-protocols/awareness";
import * as decoding from "lib0/decoding";
import { messageYjsSyncStep2, messageYjsUpdate } from "y-protocols/sync";
import {
  confirmedEditsReady,
  decodeRoomEdit,
  roomEditMessage,
} from "../../app/editor/collaboration/room-edit-message";
import { readRoomLevel } from "../../app/editor/collaboration/room-schema";

const roomPath =
  /^\/parties\/rooms\/bear-editor-(?:v1-[a-f0-9-]{36}\.[a-f0-9-]{36}|name-[a-z0-9][a-z0-9-]{0,31})$/;
const maxMessage = 8 * 1024 * 1024;
const dayInMilliseconds = 24 * 60 * 60 * 1000;
const emptyRoomRetention = 7 * dayInMilliseconds;
const chunkSize = 64 * 1024;
type PresenceState = { __ypsAwarenessIds?: number[]; presence?: number[] };
type Access = { owner: string; password?: string; salt?: string };
async function passwordHash(password: string, salt: string) {
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(password),
    "PBKDF2",
    false,
    ["deriveBits"],
  );
  const bits = await crypto.subtle.deriveBits(
    {
      name: "PBKDF2",
      hash: "SHA-256",
      salt: encoder.encode(salt),
      iterations: 100000,
    },
    key,
    256,
  );
  return Array.from(new Uint8Array(bits), (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("");
}

export class Rooms extends YServer {
  static options = { hibernate: true };
  declare document: InstanceType<typeof YServer>["document"];
  private ended = false;
  private generation?: string;
  private access?: Access;
  private grants = new Set<string>();
  private revoked = new Set<string>();
  private token(connection: Connection) {
    return (
      new URL(connection.uri ?? "https://invalid.invalid").searchParams.get(
        "token",
      ) ?? ""
    );
  }
  private saveAccess() {
    if (this.access) this.ctx.storage.kv.put("access", this.access);
    this.ctx.storage.kv.put("grants", [...this.grants]);
    this.ctx.storage.kv.put("revoked", [...this.revoked]);
  }
  private needsFreshDocument = false;
  private resetting?: Promise<void>;
  private validationDocument?: Y.Doc;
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
    this.access = this.ctx.storage.kv.get<Access>("access");
    this.grants = new Set(this.ctx.storage.kv.get<string[]>("grants") ?? []);
    this.revoked = new Set(this.ctx.storage.kv.get<string[]>("revoked") ?? []);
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
  }

  private persistUpdate(
    update: Uint8Array,
    candidate: Y.Doc,
    room?: { generation: string; access: Access; playerKey?: string },
  ) {
    const sql = this.ctx.storage.sql;
    const compact = this.writes + 1 >= 128 || room !== undefined;
    if (compact) update = Y.encodeStateAsUpdate(candidate);
    this.ctx.storage.transactionSync(() => {
      if (room) {
        const { generation, access, playerKey } = room;
        sql.exec("INSERT INTO room_generation (id) VALUES (?)", generation);
        this.ctx.storage.kv.put("access", access);
        this.ctx.storage.kv.put("grants", [access.owner]);
        this.ctx.storage.kv.put("lastPlayerNumber", 1);
        if (playerKey) this.ctx.storage.kv.put(playerKey, 1);
      }
      if (compact) sql.exec("DELETE FROM updates");
      for (let offset = 0; offset < update.length; offset += chunkSize) {
        const piece = update.subarray(offset, offset + chunkSize);
        const row = new Uint8Array(piece.length + 1);
        row[0] = offset + piece.length === update.length ? 1 : 0;
        row.set(piece, 1);
        sql.exec("INSERT INTO updates (data) VALUES (?)", row.buffer);
      }
    });
    this.writes = compact ? 1 : this.writes + 1;
  }

  private assignPlayerNumber(playerKey?: string) {
    const storage = this.ctx.storage.kv;
    return this.ctx.storage.transactionSync(() => {
      const assigned = playerKey ? storage.get<number>(playerKey) : undefined;
      if (assigned !== undefined) return assigned;
      const playerNumber = (storage.get<number>("lastPlayerNumber") ?? 0) + 1;
      storage.put("lastPlayerNumber", playerNumber);
      if (playerKey) storage.put(playerKey, playerNumber);
      return playerNumber;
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
    const token = request.headers.get("X-Room-Token") ?? "";
    if (!/^[a-f0-9-]{36}$/.test(token))
      return new Response("Invalid token", { status: 400 });
    const action = request.headers.get("X-Room-Action");
    const createLocked = action === "create-locked";
    const create = action === "create" || createLocked;
    if (action && !create) {
      const isOwner = () =>
        token === this.access?.owner &&
        request.headers.get("X-Room-Generation") === this.generation;
      if (!isOwner()) return new Response("Not allowed", { status: 403 });
      if (action === "end") {
        await this.endRoom();
        return Response.json({ ended: true });
      }
      if (action === "kick") {
        const id = Number(await request.text());
        if (!isOwner()) return new Response("Room changed", { status: 409 });
        const target = [...this.getConnections()].find((c) =>
          (c.state as PresenceState)?.__ypsAwarenessIds?.includes(id),
        );
        if (target) {
          const kicked = this.token(target);
          if (kicked === token)
            return new Response("Cannot remove the room owner", {
              status: 422,
            });
          this.grants.delete(kicked);
          this.revoked.add(kicked);
          this.saveAccess();
          for (const c of this.getConnections())
            if (this.token(c) === kicked) c.close(4001, "Removed from room");
        }
        return Response.json({});
      }
      if (action !== "lock")
        return new Response("Invalid action", { status: 400 });
      const password = await request.text();
      if (password.length > 128)
        return new Response("Password too long", { status: 400 });
      const previous = this.access;
      const salt = crypto.randomUUID();
      const hash = password ? await passwordHash(password, salt) : undefined;
      if (previous !== this.access || !isOwner())
        return new Response("Room changed", { status: 409 });
      this.access = {
        owner: token,
        password: hash,
        salt: hash ? salt : undefined,
      };
      this.saveAccess();
      this.broadcast(`__YPS:lock:${Boolean(hash)}`);
      return Response.json({ locked: Boolean(hash) });
    }
    const passwordHeader = request.headers.get("X-Room-Password") ?? "";
    const participant = new URL(request.url).searchParams.get("participant");
    if (participant !== null && !/^[a-f0-9-]{36}$/.test(participant))
      return new Response("Invalid participant", { status: 400 });
    const playerKey = participant ? `player:${participant}` : undefined;
    const authorize = async () => {
      if (createLocked)
        return new Response("Room already exists", { status: 409 });
      const access = this.access;
      const generation = this.generation;
      if (this.revoked.has(token))
        return new Response("Removed from room", { status: 403 });
      if (
        access?.password &&
        token !== access.owner &&
        !this.grants.has(token)
      ) {
        let password: string;
        try {
          password = decodeURIComponent(passwordHeader);
        } catch {
          return new Response("Invalid password", { status: 400 });
        }
        if (
          !password ||
          password.length > 128 ||
          (await passwordHash(password, access.salt!)) !== access.password
        )
          return new Response("Password required", { status: 401 });
      }
      if (
        access !== this.access ||
        generation !== this.generation ||
        this.revoked.has(token)
      )
        return new Response("Room changed", { status: 409 });
      this.grants.add(token);
      this.saveAccess();
      return Response.json({
        created: false,
        playerNumber: this.assignPlayerNumber(playerKey),
        generation,
        owner: token === access?.owner,
        locked: Boolean(access?.password),
      });
    };
    if (this.generation) return authorize();
    if (!create) return new Response("Room not found", { status: 404 });
    const access: Access = { owner: token };
    if (createLocked) {
      let password: string;
      try {
        password = decodeURIComponent(passwordHeader);
      } catch {
        return new Response("Invalid password", { status: 400 });
      }
      if (!password || password.length > 128)
        return new Response("Invalid password", { status: 400 });
      access.salt = crypto.randomUUID();
      access.password = await passwordHash(password, access.salt);
    }
    const bytes = new Uint8Array(await request.arrayBuffer());
    if (bytes.length > maxMessage)
      return new Response("Level too large", { status: 413 });
    // Another request may have initialized the room while reading the body.
    if (this.ended) return new Response("Room ended", { status: 410 });
    if (this.generation) return authorize();
    const candidate = new Y.Doc();
    try {
      Y.applyUpdate(candidate, bytes);
      if (candidate.store.pendingStructs || candidate.store.pendingDs)
        return new Response("Invalid level", { status: 400 });
      readRoomLevel(candidate.getMap("level"), Y);
      this.ctx.storage.sql.exec(
        "CREATE TABLE IF NOT EXISTS updates (id INTEGER PRIMARY KEY, data BLOB NOT NULL)",
      );
      this.ctx.storage.sql.exec(
        "CREATE TABLE IF NOT EXISTS room_generation (id TEXT PRIMARY KEY)",
      );
      const generation = crypto.randomUUID();
      try {
        this.persistUpdate(bytes, candidate, { generation, access, playerKey });
      } catch (error) {
        console.error("Could not store a new room", error);
        return new Response("Could not save room", { status: 503 });
      }
      this.generation = generation;
      this.access = access;
      this.grants.add(token);
      Y.applyUpdate(this.document, bytes);
      await this.ctx.storage.setAlarm(Date.now() + emptyRoomRetention);
      return Response.json({
        created: true,
        playerNumber: 1,
        generation,
        owner: true,
        locked: Boolean(access.password),
      });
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
      connection.close(4003, "Room is full");
      return;
    }
    if (
      this.name.startsWith("bear-editor-name-") &&
      (!this.grants.has(this.token(connection)) ||
        this.revoked.has(this.token(connection)))
    ) {
      connection.close(4001, "Room access denied");
      return;
    }
    await this.ctx.storage.deleteAlarm();
    if (connection.readyState !== WebSocket.OPEN || this.ended) return;
    this.sendCustomMessage(connection, confirmedEditsReady);
    void super.onConnect(connection, context);
    if (this.name.startsWith("bear-editor-name-"))
      connection.send(`__YPS:lock:${Boolean(this.access?.password)}`);
  }

  private discardValidationDocument() {
    this.validationDocument?.destroy();
    this.validationDocument = undefined;
  }

  private applyLevelUpdate(
    connection: Connection,
    update: Uint8Array,
    edit?: ReturnType<typeof decodeRoomEdit>,
  ) {
    if (this.isReadOnly(connection)) return;
    if (!this.validationDocument) {
      this.validationDocument = new Y.Doc();
      Y.applyUpdate(
        this.validationDocument,
        Y.encodeStateAsUpdate(this.document),
      );
    }
    const candidate = this.validationDocument;
    let changed: Uint8Array | undefined;
    const markChanged = (bytes: Uint8Array) => {
      changed = bytes;
    };
    candidate.on("update", markChanged);
    try {
      Y.applyUpdate(candidate, update);
      // Missing dependencies can integrate later, outside this validation.
      if (candidate.store.pendingStructs || candidate.store.pendingDs)
        throw new Error("Incomplete level update");
      if (!changed) {
        if (edit)
          this.sendCustomMessage(connection, `room-edit-saved:${edit.id}`);
        return;
      }
      if (
        edit?.retryFrom &&
        !Y.equalSnapshots(
          Y.decodeSnapshot(edit.retryFrom),
          Y.snapshot(this.document),
        )
      ) {
        this.discardValidationDocument();
        this.sendCustomMessage(connection, `room-edit-conflict:${edit.id}`);
        return;
      }
      readRoomLevel(candidate.getMap("level"), Y);
    } catch {
      this.discardValidationDocument();
      connection.close(4002, "Invalid shared level edit");
      return;
    } finally {
      candidate.off("update", markChanged);
    }
    try {
      this.persistUpdate(changed, candidate);
    } catch (error) {
      this.discardValidationDocument();
      console.error("Could not store a room edit", error);
      connection.close(4004, "Could not save edit");
      return;
    }
    // YServer broadcasts only after the validated change has been stored.
    Y.applyUpdate(this.document, changed, connection);
    // Cloudflare's output gate holds the broadcast and confirmation until the
    // storage write has succeeded.
    if (edit) this.sendCustomMessage(connection, `room-edit-saved:${edit.id}`);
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
    if (
      this.name.startsWith("bear-editor-name-") &&
      (!this.grants.has(this.token(connection)) ||
        this.revoked.has(this.token(connection)))
    )
      return;
    if (message === "__YPS:end") {
      if (!this.name.startsWith("bear-editor-name-")) return this.endRoom();
      return;
    }
    if (typeof message === "string" || message.byteLength > maxMessage) {
      connection.close(4005, "Invalid message size or format");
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
      connection.close(4005, "Rate limit exceeded");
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
    let type: number;
    try {
      const decoder = decoding.createDecoder(bytes);
      type = decoding.readVarUint(decoder);
      if (type === roomEditMessage) {
        const edit = decodeRoomEdit(bytes);
        return this.applyLevelUpdate(connection, edit.update, edit);
      }
      if (type === 0) {
        const syncType = decoding.readVarUint(decoder);
        if (syncType === messageYjsSyncStep2 || syncType === messageYjsUpdate)
          return this.applyLevelUpdate(
            connection,
            decoding.readVarUint8Array(decoder),
          );
      }
    } catch {
      this.discardValidationDocument();
      connection.close(4002, "Invalid shared level edit");
      return;
    }
    if (type === 1 && bytes.length > 1024) {
      connection.close(4005, "Presence message too large");
      return;
    }
    void super.onMessage(connection, message);
    if (type === 1) {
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
          this.generation ||
        (!this.grants.has(this.token(connection)) &&
          !this.revoked.has(this.token(connection))))
    )
      return;
    void super.onClose(connection, code, reason, clean);
    if (
      !this.ended &&
      ![...this.getConnections()].some(
        (c) => c !== connection && c.readyState === WebSocket.OPEN,
      )
    )
      await this.ctx.storage.setAlarm(Date.now() + emptyRoomRetention);
  }

  async onAlarm() {
    if (
      this.ended ||
      ![...this.getConnections()].some((c) => c.readyState === WebSocket.OPEN)
    ) {
      this.ended = true;
      this.discardValidationDocument();
      await this.ctx.storage.deleteAll();
      if (this.name.startsWith("bear-editor-name-")) {
        this.needsFreshDocument = true;
        this.writes = 0;
        this.generation = undefined;
        this.access = undefined;
        this.grants.clear();
        this.revoked.clear();
        this.ended = false;
      }
    }
  }

  private async endRoom() {
    this.ended = true;
    this.discardValidationDocument();
    for (const connection of this.getConnections())
      connection.close(4000, "Room ended");
    await this.ctx.storage.deleteAll();
    if (this.name.startsWith("bear-editor-name-")) {
      this.needsFreshDocument = true;
      this.writes = 0;
      this.generation = undefined;
      this.access = undefined;
      this.grants.clear();
      this.revoked.clear();
      this.ended = false;
      return;
    }
    // A short-lived marker prevents disconnected clients from re-seeding an
    // explicitly ended room on automatic reconnect. No level data remains.
    await this.ctx.storage.put("ended", true);
    await this.ctx.storage.setAlarm(Date.now() + dayInMilliseconds);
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
      "Access-Control-Allow-Headers":
        "Content-Type, X-Room-Token, X-Room-Password, X-Room-Action, X-Room-Generation",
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
