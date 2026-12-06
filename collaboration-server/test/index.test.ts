import { SELF } from "cloudflare:test";
import { expect, it } from "vite-plus/test";
import * as Y from "yjs";
import * as encoding from "lib0/encoding";
import * as decoding from "lib0/decoding";
import * as sync from "y-protocols/sync";

const newRoom = () =>
  `https://example.com/parties/rooms/bear-editor-v1-${crypto.randomUUID()}.${crypto.randomUUID()}`;

async function connect(room: string, doc = new Y.Doc()) {
  const response = await SELF.fetch(`${room}?_pk=${crypto.randomUUID()}`, {
    headers: { Upgrade: "websocket", Origin: "http://localhost:5173" },
  });
  expect(response.status).toBe(101);
  const ws = response.webSocket!;
  ws.accept();
  ws.binaryType = "arraybuffer";
  const send = (write: (encoder: encoding.Encoder) => void) => {
    const encoder = encoding.createEncoder();
    encoding.writeVarUint(encoder, 0);
    write(encoder);
    ws.send(encoding.toUint8Array(encoder));
  };
  ws.addEventListener("message", (event) => {
    if (typeof event.data === "string") return;
    const decoder = decoding.createDecoder(new Uint8Array(event.data));
    if (decoding.readVarUint(decoder) !== 0) return;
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
    close() {
      doc.off("update", update);
      ws.close(1000);
    },
  };
}

it("syncs independent clients, merges edits, isolates rooms and catches up after reconnect", async () => {
  const room = newRoom();
  const a = await connect(room);
  const b = await connect(room);
  const other = await connect(newRoom());
  try {
    a.doc.getMap("level").set("name", "Shared");
    await expect.poll(() => b.doc.getMap("level").get("name")).toBe("Shared");
    a.doc.getMap("level").set("a", 1);
    b.doc.getMap("level").set("b", 2);
    await expect.poll(() => a.doc.getMap("level").get("b")).toBe(2);
    await expect.poll(() => b.doc.getMap("level").get("a")).toBe(1);
    expect(other.doc.getMap("level").size).toBe(0);
    b.close();
    a.doc.getMap("level").set("name", "Reconnected");
    const rejoined = await connect(room, b.doc);
    try {
      await expect
        .poll(() => rejoined.doc.getMap("level").get("name"))
        .toBe("Reconnected");
      rejoined.doc.getMap("level").set("back", true);
      await expect.poll(() => a.doc.getMap("level").get("back")).toBe(true);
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
