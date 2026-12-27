import {
  SELF,
  evictDurableObject,
  runDurableObjectAlarm,
  runInDurableObject,
} from "cloudflare:test";
import { env } from "cloudflare:workers";
import { expect, it } from "vite-plus/test";
import * as Y from "yjs";
import * as encoding from "lib0/encoding";
import * as decoding from "lib0/decoding";
import * as sync from "y-protocols/sync";
import * as awareness from "y-protocols/awareness";
import type { Rooms } from "../src/index";
import { encodeRoomEdit } from "../../app/editor/collaboration/room-edit-message";

const newRoom = () =>
  `https://example.com/parties/rooms/bear-editor-v1-${crypto.randomUUID()}.${crypto.randomUUID()}`;

function seed(doc: Y.Doc, levelName: string) {
  doc.transact(() => {
    const level = doc.getMap("level");
    level.set("version", 1);
    level.set("levelName", levelName);
    level.set("lgr", "default");
    level.set("ground", "ground");
    level.set("sky", "sky");
    level.set("start", { x: 0, y: 0 });
    for (const key of [
      "polygons",
      "apples",
      "killers",
      "flowers",
      "pictures",
    ]) {
      const collection = new Y.Map();
      collection.set("records", new Y.Map());
      collection.set("order", new Y.Array());
      level.set(key, collection);
    }
  });
}

async function connect(room: string, doc = new Y.Doc()) {
  const url = new URL(room);
  url.searchParams.set("_pk", crypto.randomUUID());
  const response = await SELF.fetch(url, {
    headers: { Upgrade: "websocket", Origin: "http://localhost:5173" },
  });
  expect(response.status).toBe(101);
  const ws = response.webSocket!;
  ws.accept();
  ws.binaryType = "arraybuffer";
  const presence = new awareness.Awareness(doc);
  clearInterval(presence._checkInterval);
  const messages: string[] = [];
  let closeCode: number | undefined;
  ws.addEventListener("close", (event) => {
    closeCode = event.code;
  });
  const send = (write: (encoder: encoding.Encoder) => void) => {
    const encoder = encoding.createEncoder();
    encoding.writeVarUint(encoder, 0);
    write(encoder);
    ws.send(encoding.toUint8Array(encoder));
  };
  ws.addEventListener("message", (event) => {
    if (typeof event.data === "string") {
      messages.push(event.data);
      return;
    }
    const decoder = decoding.createDecoder(new Uint8Array(event.data));
    const type = decoding.readVarUint(decoder);
    if (type === 1) {
      awareness.applyAwarenessUpdate(
        presence,
        decoding.readVarUint8Array(decoder),
        ws,
      );
      return;
    }
    if (type !== 0) return;
    const encoder = encoding.createEncoder();
    encoding.writeVarUint(encoder, 0);
    sync.readSyncMessage(decoder, encoder, doc, ws);
    if (encoding.length(encoder) > 1) ws.send(encoding.toUint8Array(encoder));
  });
  const update = (data: Uint8Array, origin: unknown) => {
    if (origin !== ws) send((encoder) => sync.writeUpdate(encoder, data));
  };
  doc.on("update", update);
  send((encoder) => sync.writeSyncStep1(encoder, doc));
  return {
    doc,
    ws,
    presence,
    messages,
    get closeCode() {
      return closeCode;
    },
    publish(name: string) {
      presence.setLocalState({ person: { name } });
      const encoder = encoding.createEncoder();
      encoding.writeVarUint(encoder, 1);
      encoding.writeVarUint8Array(
        encoder,
        awareness.encodeAwarenessUpdate(presence, [doc.clientID]),
      );
      ws.send(encoding.toUint8Array(encoder));
    },
    close() {
      doc.off("update", update);
      ws.close(1000);
      presence.destroy();
    },
  };
}

it("syncs independent clients, merges edits, isolates rooms and catches up after reconnect", async () => {
  const room = newRoom();
  const a = await connect(room);
  const b = await connect(room);
  const other = await connect(newRoom());
  try {
    seed(a.doc, "Shared");
    await expect
      .poll(() => b.doc.getMap("level").get("levelName"))
      .toBe("Shared");
    a.doc.getMap("level").set("ground", "brick");
    b.doc.getMap("level").set("sky", "sky2");
    await expect.poll(() => a.doc.getMap("level").get("sky")).toBe("sky2");
    await expect.poll(() => b.doc.getMap("level").get("ground")).toBe("brick");
    expect(other.doc.getMap("level").size).toBe(0);
    b.close();
    a.doc.getMap("level").set("levelName", "Reconnected");
    const rejoined = await connect(room, b.doc);
    try {
      await expect
        .poll(() => rejoined.doc.getMap("level").get("levelName"))
        .toBe("Reconnected");
      rejoined.doc.getMap("level").set("lgr", "custom");
      await expect.poll(() => a.doc.getMap("level").get("lgr")).toBe("custom");
    } finally {
      rejoined.close();
    }
  } finally {
    a.close();
    b.close();
    other.close();
    a.doc.destroy();
    b.doc.destroy();
    other.doc.destroy();
  }
});

function prepareTitleEdit(doc: Y.Doc, title: string) {
  const draft = new Y.Doc();
  Y.applyUpdate(draft, Y.encodeStateAsUpdate(doc));
  const vector = Y.encodeStateVector(draft);
  draft.getMap("level").set("levelName", title);
  const edit = {
    id: crypto.randomUUID().replaceAll("-", ""),
    update: Y.encodeStateAsUpdate(draft, vector),
    retryFrom: Y.encodeSnapshot(Y.snapshot(doc)),
  };
  draft.destroy();
  return edit;
}

it("keeps a failed edit out of the live document and confirms a retry after reconnect", async () => {
  const room = newRoom();
  const stub = env.Rooms.getByName(room.split("/").at(-1)!);
  const editor = await connect(room);
  const peer = await connect(room);
  let reconnected: Awaited<ReturnType<typeof connect>> | undefined;
  try {
    seed(editor.doc, "Saved");
    await expect
      .poll(() => peer.doc.getMap("level").get("levelName"))
      .toBe("Saved");
    await runInDurableObject(stub, (_instance, state) => {
      state.storage.sql.exec(
        "CREATE TRIGGER reject_update BEFORE INSERT ON updates BEGIN SELECT RAISE(ABORT, 'storage unavailable'); END",
      );
    });

    const edit = prepareTitleEdit(editor.doc, "Retried");
    editor.ws.send(encodeRoomEdit({ ...edit, retryFrom: undefined }));
    await expect.poll(() => editor.closeCode).toBe(4004);
    expect(peer.doc.getMap("level").get("levelName")).toBe("Saved");
    const liveTitle = await runInDurableObject(stub, (instance) =>
      (instance as Rooms).document.getMap("level").get("levelName"),
    );
    expect(liveTitle).toBe("Saved");
    expect(editor.messages).not.toContain(`__YPS:room-edit-saved:${edit.id}`);

    await runInDurableObject(stub, (_instance, state) => {
      state.storage.sql.exec("DROP TRIGGER reject_update");
    });
    reconnected = await connect(room);
    await expect
      .poll(() => reconnected!.messages.includes("__YPS:room-edits:1"))
      .toBe(true);
    reconnected.ws.send(encodeRoomEdit(edit));
    await expect
      .poll(() =>
        reconnected!.messages.includes(`__YPS:room-edit-saved:${edit.id}`),
      )
      .toBe(true);
    expect(reconnected.doc.getMap("level").get("levelName")).toBe("Retried");
    await expect
      .poll(() => peer.doc.getMap("level").get("levelName"))
      .toBe("Retried");
  } finally {
    editor.close();
    peer.close();
    reconnected?.close();
  }
});

it("confirms already-saved edits on retry and skips unshared edits if the room changed", async () => {
  const room = newRoom();
  const editor = await connect(room);
  const peer = await connect(room);
  try {
    seed(editor.doc, "Shared");
    await expect
      .poll(() => peer.doc.getMap("level").get("levelName"))
      .toBe("Shared");
    const saved = prepareTitleEdit(editor.doc, "An edit");
    editor.ws.send(encodeRoomEdit({ ...saved, retryFrom: undefined }));
    await expect
      .poll(() => editor.messages.includes(`__YPS:room-edit-saved:${saved.id}`))
      .toBe(true);
    await expect
      .poll(() => peer.doc.getMap("level").get("levelName"))
      .toBe("An edit");
    const unshared = prepareTitleEdit(editor.doc, "Unshared edit");
    peer.doc.getMap("level").set("levelName", "Newer edit");
    await expect
      .poll(() => editor.doc.getMap("level").get("levelName"))
      .toBe("Newer edit");
    const savedReply = `__YPS:room-edit-saved:${saved.id}`;
    editor.ws.send(encodeRoomEdit(saved));
    await expect
      .poll(
        () =>
          editor.messages.filter((message) => message === savedReply).length,
      )
      .toBe(2);
    editor.ws.send(encodeRoomEdit(unshared));
    await expect
      .poll(() =>
        editor.messages.includes(`__YPS:room-edit-conflict:${unshared.id}`),
      )
      .toBe(true);
    expect(editor.doc.getMap("level").get("levelName")).toBe("Newer edit");
    expect(peer.doc.getMap("level").get("levelName")).toBe("Newer edit");
  } finally {
    editor.close();
    peer.close();
  }
});

it("restores edits and presence across hibernation and retains empty legacy rooms", async () => {
  const room = newRoom();
  const stub = env.Rooms.getByName(room.split("/").at(-1)!);
  const a = await connect(room);
  const b = await connect(room);
  a.publish("Alice");
  seed(a.doc, "Saved");
  await expect.poll(() => b.doc.getMap("level").get("levelName")).toBe("Saved");
  await expect
    .poll(() => b.presence.getStates().get(a.doc.clientID)?.person?.name)
    .toBe("Alice");
  await evictDurableObject(stub);
  a.ws.send("__YPS:ping");
  await expect.poll(() => a.messages.includes("__YPS:pong")).toBe(true);
  expect(a.closeCode).toBeUndefined();
  const c = await connect(room);
  await expect.poll(() => c.doc.getMap("level").get("levelName")).toBe("Saved");
  await expect
    .poll(() => c.presence.getStates().get(a.doc.clientID)?.person?.name)
    .toBe("Alice");
  a.doc.getMap("level").set("ground", "brick");
  b.doc.getMap("level").set("sky", "sky2");
  await expect.poll(() => c.doc.getMap("level").get("ground")).toBe("brick");
  await expect.poll(() => c.doc.getMap("level").get("sky")).toBe("sky2");
  a.close();
  b.close();
  c.close();
  const alarm = () =>
    runInDurableObject(stub, (_, state) => state.storage.getAlarm());
  await expect
    .poll(() =>
      runInDurableObject(stub, (_, state) =>
        state.getWebSockets().filter((ws) => ws.readyState === WebSocket.OPEN)
          .length,
      ),
    )
    .toBe(0);
  expect(await alarm()).toBeNull();
  // Simulate a pending alarm from a deployment with inactivity expiration.
  await runInDurableObject(stub, (_, state) =>
    state.storage.setAlarm(Date.now() + 7 * 24 * 60 * 60 * 1000),
  );
  await evictDurableObject(stub);
  expect(await runDurableObjectAlarm(stub)).toBe(true);
  await evictDurableObject(stub);
  const d = await connect(room);
  await expect.poll(() => d.doc.getMap("level").get("levelName")).toBe("Saved");
  expect(d.doc.getMap("level").get("ground")).toBe("brick");
  expect(d.doc.getMap("level").get("sky")).toBe("sky2");
  expect(await alarm()).toBeNull();
  d.close();
  for (const client of [a, b, c, d]) client.doc.destroy();
});

it("explicitly ends a room for every participant and deletes its document", async () => {
  const room = newRoom();
  const stub = env.Rooms.getByName(room.split("/").at(-1)!);
  const a = await connect(room);
  const b = await connect(room);
  seed(a.doc, "Delete me");
  await expect
    .poll(() => b.doc.getMap("level").get("levelName"))
    .toBe("Delete me");
  a.ws.send("__YPS:end");
  await expect.poll(() => a.closeCode).toBe(4000);
  await expect.poll(() => b.closeCode).toBe(4000);
  await expect
    .poll(() =>
      runInDurableObject(stub, (_, state) => state.storage.get("ended")),
    )
    .toBe(true);
  expect(
    await runInDurableObject(stub, (_, state) =>
      state.storage.sql
        .exec("SELECT name FROM sqlite_master WHERE name = 'updates'")
        .toArray(),
    ),
  ).toEqual([]);
  await evictDurableObject(stub);
  const c = await connect(room);
  await expect.poll(() => c.closeCode).toBe(4000);
  for (const client of [a, b, c]) {
    client.presence.destroy();
    client.doc.destroy();
  }
});

it("reports health and rejects invalid room requests", async () => {
  const base = "https://example.com";
  const room = `${base}/parties/rooms/bear-editor-v1-${crypto.randomUUID()}.${crypto.randomUUID()}`;
  expect((await SELF.fetch(`${base}/health`)).status).toBe(200);
  expect((await SELF.fetch(`${base}/parties/rooms/invalid`)).status).toBe(404);
  expect((await SELF.fetch(room)).status).toBe(426);
  expect(
    (
      await SELF.fetch(room, {
        headers: { Upgrade: "websocket", Origin: "https://example.org" },
      })
    ).status,
  ).toBe(403);
});

it("retains named rooms, allows explicit ending and prevents stale reconnects after recreation", async () => {
  const room = `https://example.com/parties/rooms/bear-editor-name-${crypto.randomUUID().slice(0, 8)}`;
  const stub = env.Rooms.getByName(room.split("/").at(-1)!);
  const requestRoom = (token: string, password: string, doc?: Y.Doc) =>
    SELF.fetch(room, {
      method: "POST",
      headers: {
        Origin: "http://localhost:5173",
        "X-Room-Token": token,
        "X-Room-Password": password,
        ...(doc && { "X-Room-Action": "create" }),
      },
      body: doc ? new Uint8Array(Y.encodeStateAsUpdate(doc)) : undefined,
    });
  const prepare = async ({
    levelName,
    token = crypto.randomUUID(),
    password = "",
  }: {
    levelName?: string;
    token?: string;
    password?: string;
  } = {}) => {
    const doc = levelName ? new Y.Doc() : undefined;
    if (doc && levelName) seed(doc, levelName);
    const response = await requestRoom(token, password, doc);
    doc?.destroy();
    expect(response.status).toBe(200);
    return {
      ...((await response.json()) as {
        created: boolean;
        playerNumber: number;
        generation: string;
        owner: boolean;
      }),
      token,
    };
  };
  const missing = await requestRoom(crypto.randomUUID(), "");
  expect(missing.status).toBe(404);
  await missing.text();
  const [a, b] = await Promise.all([
    prepare({ levelName: "A" }),
    prepare({ levelName: "B" }),
  ]);
  expect(Number(a.created) + Number(b.created)).toBe(1);
  expect(a.generation).toBe(b.generation);
  expect(a.playerNumber).toBe(a.created ? 1 : 2);
  expect(b.playerNumber).toBe(b.created ? 1 : 2);
  expect(
    await runInDurableObject(stub, (_, state) => state.storage.getAlarm()),
  ).toBeNull();
  const client = await connect(
    `${room}?generation=${a.generation}&token=${a.token}`,
  );
  await expect
    .poll(() => client.doc.getMap("level").get("levelName"))
    .toBe(a.created ? "A" : "B");
  await evictDurableObject(stub);
  expect(await prepare({ token: a.token })).toMatchObject({
    generation: a.generation,
    playerNumber: a.playerNumber,
  });
  expect(await prepare()).toMatchObject({
    generation: a.generation,
    playerNumber: 3,
  });
  client.close();
  await expect
    .poll(() =>
      runInDurableObject(stub, (_, state) =>
        state.getWebSockets().filter((ws) => ws.readyState === WebSocket.OPEN)
          .length,
      ),
    )
    .toBe(0);
  expect(
    await runInDurableObject(stub, (_, state) => state.storage.getAlarm()),
  ).toBeNull();
  await runInDurableObject(stub, (_, state) =>
    state.storage.setAlarm(Date.now() + 7 * 24 * 60 * 60 * 1000),
  );
  await evictDurableObject(stub);
  expect(await runDurableObjectAlarm(stub)).toBe(true);
  await evictDurableObject(stub);
  const owner = a.owner ? a : b;
  expect(await prepare({ token: owner.token })).toMatchObject({
    generation: owner.generation,
    playerNumber: 1,
    owner: true,
  });
  const retained = await connect(
    `${room}?generation=${owner.generation}&token=${owner.token}`,
  );
  await expect
    .poll(() => retained.doc.getMap("level").get("levelName"))
    .toBe(a.created ? "A" : "B");
  const end = await SELF.fetch(room, {
    method: "POST",
    headers: {
      Origin: "http://localhost:5173",
      "X-Room-Token": owner.token,
      "X-Room-Generation": owner.generation,
      "X-Room-Action": "end",
    },
  });
  expect(end.status).toBe(200);
  await end.text();
  await expect.poll(() => retained.closeCode).toBe(4000);
  retained.presence.destroy();
  retained.doc.destroy();
  const absent = await requestRoom(crypto.randomUUID(), "");
  expect(absent.status).toBe(404);
  await absent.text();
  const next = await prepare({ levelName: "New" });
  expect(next.created).toBe(true);
  expect(next.playerNumber).toBe(1);
  expect(next.generation).not.toBe(a.generation);
  expect(
    await runInDurableObject(stub, (instance) =>
      (instance as Rooms).document.getMap("level").get("levelName"),
    ),
  ).toBe("New");
  const stale = await connect(`${room}?generation=${a.generation}`);
  await expect.poll(() => stale.closeCode).toBe(4000);
  const fresh = await connect(
    `${room}?generation=${next.generation}&token=${next.token}`,
  );
  await expect
    .poll(() => fresh.doc.getMap("level").get("levelName"), { timeout: 5000 })
    .toBe("New");
  const manage = async (token: string, action: string, body = "") => {
    const response = await SELF.fetch(room, {
      method: "POST",
      headers: {
        Origin: "http://localhost:5173",
        "X-Room-Token": token,
        "X-Room-Generation": next.generation,
        "X-Room-Action": action,
      },
      body,
    });
    await response.text();
    return response;
  };
  expect((await manage(a.token, "end")).status).toBe(403);
  expect((await manage(next.token, "lock", "secret")).status).toBe(200);
  await evictDurableObject(stub);
  const denied = await SELF.fetch(room, {
    method: "POST",
    headers: {
      Origin: "http://localhost:5173",
      "X-Room-Token": crypto.randomUUID(),
    },
  });
  expect(denied.status).toBe(401);
  await denied.text();
  const noGrant = await connect(`${room}?generation=${next.generation}`);
  await expect.poll(() => noGrant.closeCode).toBe(4001);
  expect(noGrant.doc.getMap("level").size).toBe(0);
  noGrant.presence.destroy();
  noGrant.doc.destroy();
  const guest = await prepare({ password: "secret" });
  expect(guest.owner).toBe(false);
  expect(guest.playerNumber).toBe(2);
  expect((await manage(guest.token, "lock", "other")).status).toBe(403);
  expect((await manage(guest.token, "end")).status).toBe(403);
  expect(await prepare({ token: guest.token })).toMatchObject({
    generation: next.generation,
    playerNumber: guest.playerNumber,
  });
  const peer = await connect(
    `${room}?generation=${next.generation}&token=${guest.token}`,
  );
  peer.publish("Guest");
  await expect
    .poll(() => fresh.presence.getStates().get(peer.doc.clientID)?.person?.name)
    .toBe("Guest");
  expect(
    (await manage(next.token, "kick", String(peer.doc.clientID))).status,
  ).toBe(200);
  await expect.poll(() => peer.closeCode).toBe(4001);
  expect(
    (
      await SELF.fetch(room, {
        method: "POST",
        headers: {
          Origin: "http://localhost:5173",
          "X-Room-Token": guest.token,
          "X-Room-Password": "secret",
        },
      })
    ).status,
  ).toBe(403);
  peer.presence.destroy();
  peer.doc.destroy();
  expect((await manage(next.token, "end")).status).toBe(200);
  await expect.poll(() => fresh.closeCode).toBe(4000);
  const ended = await requestRoom(crypto.randomUUID(), "");
  expect(ended.status).toBe(404);
  await ended.text();
  const reopened = await prepare({ levelName: "After ending" });
  expect(reopened.created).toBe(true);
  expect(reopened.playerNumber).toBe(1);
  expect(reopened.generation).not.toBe(next.generation);
  stale.presence.destroy();
  fresh.presence.destroy();
  for (const c of [client, stale, fresh]) c.doc.destroy();
}, 30000);
