import * as Y from "yjs";
import equal from "fast-deep-equal";
import type { EditorLevel, Polygon, Position } from "../elma-types";
import { getRoomId, identify } from "./identity";
import { replayRoomEdit } from "./room-history";

import {
  collections,
  metadata,
  readRoomLevel,
  requireMap,
  requireOrder,
  ROOM_SCHEMA,
  validateLevel,
  type RecordMap,
} from "./room-schema";

export const LOCAL_EDIT = Symbol("local-room-edit");
const HISTORY_LIMIT = 200;
type RoomEdit = { before: EditorLevel; after: EditorLevel };

function id(value: object) {
  return getRoomId(value) ?? getRoomId(identify(value))!;
}
function createCollection() {
  const map = new Y.Map();
  map.set("records", new Y.Map());
  map.set("order", new Y.Array());
  return map;
}
function fields(value: object): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(value).filter(([key]) => key !== "vertices"),
  );
}
function updateFields(target: RecordMap, before: object, after: object) {
  const previous = fields(before);
  for (const [key, value] of Object.entries(fields(after))) {
    if (!equal(previous[key], value)) target.set(key, structuredClone(value));
  }
}
function syncOrder(order: Y.Array<string>, before: string[], after: string[]) {
  if (equal(before, after)) return;
  if (
    after.length >= before.length &&
    before.every((key, index) => after[index] === key)
  ) {
    order.push(after.slice(before.length));
    return;
  }
  const desired = new Set(after);
  const removed = new Set(before.filter((key) => !desired.has(key)));
  for (let i = order.length - 1; i >= 0; i--)
    if (removed.has(order.get(i))) order.delete(i);
  // Preserve concurrent insertions not in this author's before snapshot.
  let cursor = 0;
  for (const key of after) {
    const values = order.toArray();
    const existing = values.indexOf(key, cursor);
    if (existing !== -1) {
      const skippedLocal = values
        .slice(cursor, existing)
        .some((candidate) => desired.has(candidate));
      if (!skippedLocal) {
        cursor = existing + 1;
        continue;
      }
      order.delete(existing);
    }
    order.insert(cursor++, [key]);
  }
}
function syncCollection(
  parent: RecordMap,
  before: object[],
  after: object[],
  vertices = false,
  polygons = false,
) {
  const records = requireMap(parent.get("records"), Y.Map);
  const order = requireOrder(parent.get("order"), Y.Array);
  const previous = new Map(before.map((value) => [id(value), value]));
  const next = new Map(after.map((value) => [id(value), value]));
  if (next.size !== after.length)
    throw new Error("This edit duplicated a session identity.");
  for (const key of previous.keys()) if (!next.has(key)) records.delete(key);
  for (const [key, value] of next) {
    const old = previous.get(key);
    if (old === value) continue;
    let record = records.get(key) as RecordMap | undefined;
    // Do not resurrect an entity deleted by another participant during a drag.
    if (old && !record) continue;
    if (!record) {
      record = new Y.Map();
      records.set(key, record);
      if (polygons) record.set("vertices", createCollection());
    }
    if (vertices) {
      if (!equal(old, value))
        record.set("position", [(value as Position).x, (value as Position).y]);
    } else {
      updateFields(record, old ?? {}, value);
      if (polygons)
        syncCollection(
          requireMap(record.get("vertices"), Y.Map),
          (old as Polygon | undefined)?.vertices ?? [],
          (value as Polygon).vertices,
          true,
        );
    }
  }
  syncOrder(order, [...previous.keys()], [...next.keys()]);
}

export class RoomDocument {
  readonly doc = new Y.Doc();
  readonly root = this.doc.getMap("level");
  private undoStack: RoomEdit[] = [];
  private redoStack: RoomEdit[] = [];

  get initialized() {
    return this.root.has("version");
  }

  seed(level: EditorLevel) {
    if (this.initialized)
      throw new Error("This session is already initialized.");
    validateLevel(level);
    this.doc.transact(() => {
      this.root.set("version", ROOM_SCHEMA);
      for (const key of metadata)
        if (level[key] !== undefined)
          this.root.set(key, structuredClone(level[key]));
      for (const key of collections) {
        const collection = createCollection();
        this.root.set(key, collection);
        syncCollection(collection, [], level[key], false, key === "polygons");
      }
    });
  }

  commit(before: EditorLevel, after: EditorLevel) {
    validateLevel(after);
    if (!this.write(before, after)) return;
    this.undoStack.push({ before, after });
    if (this.undoStack.length > HISTORY_LIMIT) this.undoStack.shift();
    this.redoStack.length = 0;
  }

  get canUndo() {
    return this.undoStack.length > 0;
  }

  get canRedo() {
    return this.redoStack.length > 0;
  }

  restore(direction: "undo" | "redo") {
    const undo = direction === "undo";
    const source = undo ? this.undoStack : this.redoStack;
    const destination = undo ? this.redoStack : this.undoStack;
    const edit = source.pop();
    if (!edit) return "empty";
    const current = this.read();
    const next = replayRoomEdit(
      current,
      undo ? edit.after : edit.before,
      undo ? edit.before : edit.after,
    );
    if (!next) return "conflict";
    try {
      validateLevel(next);
    } catch {
      return "conflict";
    }
    if (!this.write(current, next)) return "conflict";
    destination.push(edit);
    return "applied";
  }

  private write(before: EditorLevel, after: EditorLevel) {
    // Validate identities before touching Yjs; a failed edit must be atomic.
    for (const key of collections) {
      const values = after[key];
      if (new Set(values.map(id)).size !== values.length)
        throw new Error("This tool cannot safely edit this session yet.");
      if (key === "polygons")
        for (const polygon of after.polygons)
          if (
            new Set(polygon.vertices.map(id)).size !== polygon.vertices.length
          )
            throw new Error("This polygon has repeated vertices.");
    }
    return this.doc.transact((transaction) => {
      for (const key of metadata)
        if (!equal(before[key], after[key])) {
          if (after[key] === undefined) this.root.delete(key);
          else this.root.set(key, structuredClone(after[key]));
        }
      for (const key of collections)
        if (before[key] !== after[key])
          syncCollection(
            requireMap(this.root.get(key), Y.Map),
            before[key],
            after[key],
            false,
            key === "polygons",
          );
      return transaction.changed.size > 0;
    }, LOCAL_EDIT);
  }

  read(): EditorLevel {
    return readRoomLevel(this.root, Y, identify);
  }
}
