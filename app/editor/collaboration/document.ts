import * as Y from "yjs";
import equal from "fast-deep-equal";
import type { EditorLevel, Polygon, Position } from "../elma-types";
import type { EditorHistoryContent } from "../editor-state";
import { getRoomId, identify } from "./identity";
import { replayRoomEdit } from "./room-history";
import { emptyTestStarts, type TestStartSession } from "../test-starts";
import {
  applyTestStartRecords,
  testStartChanges,
  type TestStartChange,
} from "./room-test-starts";

import {
  collections,
  metadata,
  readRoomLevel,
  readTestStartRecords,
  requireMap,
  requireOrder,
  ROOM_SCHEMA,
  validateLevel,
  type RecordMap,
} from "./room-schema";

const HISTORY_LIMIT = 200;
type LocalHistory = Pick<EditorHistoryContent, "referenceImages"> & {
  activeId: TestStartSession["activeId"];
};
export type PreparedRoomEdit = {
  update: Uint8Array;
  base: Uint8Array;
  confirm: () => void;
};
type RoomEdit = {
  before: EditorLevel;
  after: EditorLevel;
  starts: TestStartChange[];
  shared: boolean;
  localBefore: LocalHistory;
  localAfter: LocalHistory;
};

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
  // The transport only sees confirmed edits. The draft produces one outgoing
  // update at a time and is never passed to the Yjs provider.
  private draft?: Y.Doc;

  constructor() {
    this.doc.on("update", (update: Uint8Array) => {
      if (this.draft) Y.applyUpdate(this.draft, update);
    });
  }

  discardDraft() {
    this.draft?.destroy();
    this.draft = undefined;
  }

  destroy() {
    this.discardDraft();
    this.doc.destroy();
  }

  get initialized() {
    return this.root.has("version");
  }

  seed(level: EditorLevel, testStarts = emptyTestStarts()) {
    if (this.initialized)
      throw new Error("This session is already initialized.");
    validateLevel(level);
    const starts = testStartChanges(new Map(), emptyTestStarts(), testStarts);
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
      this.writeTestStarts(this.root, starts);
    });
  }

  commit(
    before: EditorLevel,
    after: EditorLevel,
    startsBefore: TestStartSession,
    startsAfter: TestStartSession,
    referencesBefore: EditorHistoryContent["referenceImages"],
    referencesAfter: EditorHistoryContent["referenceImages"],
  ) {
    validateLevel(after);
    const starts =
      startsBefore.items === startsAfter.items
        ? []
        : testStartChanges(
            readTestStartRecords(this.root, Y.Map),
            startsBefore,
            startsAfter,
          );
    const update = this.prepareUpdate(before, after, starts);
    if (
      !update &&
      referencesBefore === referencesAfter &&
      startsBefore.activeId === startsAfter.activeId
    )
      return;
    const edit: RoomEdit = {
      before,
      after,
      starts,
      shared: !!update,
      localBefore: {
        referenceImages: referencesBefore,
        activeId: startsBefore.activeId,
      },
      localAfter: {
        referenceImages: referencesAfter,
        activeId: startsAfter.activeId,
      },
    };
    const confirm = () => {
      this.undoStack.push(edit);
      if (this.undoStack.length > HISTORY_LIMIT) this.undoStack.shift();
      this.redoStack.length = 0;
    };
    if (update) return this.prepareConfirmation(update, confirm);
    confirm();
  }

  retainedReferenceImages() {
    return [...this.undoStack, ...this.redoStack].flatMap(
      ({ localBefore, localAfter }) => [
        ...localBefore.referenceImages,
        ...localAfter.referenceImages,
      ],
    );
  }

  get canUndo() {
    return this.undoStack.length > 0;
  }

  get canRedo() {
    return this.redoStack.length > 0;
  }

  restore(direction: "undo" | "redo", allowShared: boolean) {
    const undo = direction === "undo";
    const source = undo ? this.undoStack : this.redoStack;
    const destination = undo ? this.redoStack : this.undoStack;
    const edit = source.at(-1);
    if (!edit) return "empty";
    if (edit.shared && !allowShared) return "blocked";
    const conflict = () => {
      source.pop();
      return "conflict" as const;
    };
    const current = this.read();
    const next = replayRoomEdit(
      current,
      undo ? edit.after : edit.before,
      undo ? edit.before : edit.after,
    );
    if (!next) return conflict();
    const starts = undo
      ? edit.starts.map(({ key, before, after }) => ({
          key,
          before: after,
          after: before,
        }))
      : edit.starts;
    if (starts.length) {
      const records = readTestStartRecords(this.root, Y.Map);
      if (starts.some(({ key, before }) => !equal(records.get(key), before)))
        return conflict();
    }
    try {
      validateLevel(next);
    } catch {
      return conflict();
    }
    const update = this.prepareUpdate(current, next, starts);
    const from = undo ? edit.localAfter : edit.localBefore;
    const to = undo ? edit.localBefore : edit.localAfter;
    const referenceImages =
      from.referenceImages !== to.referenceImages
        ? to.referenceImages
        : undefined;
    const activeId = from.activeId !== to.activeId ? to.activeId : undefined;
    if (!update && referenceImages === undefined && activeId === undefined)
      return conflict();
    const confirm = () => {
      source.pop();
      destination.push(edit);
    };
    const pending = update
      ? this.prepareConfirmation(update, confirm)
      : undefined;
    if (!pending) confirm();
    return { pending, referenceImages, activeId };
  }

  private prepareConfirmation(
    update: Uint8Array,
    confirm: () => void,
  ): PreparedRoomEdit {
    return { update, base: Y.encodeSnapshot(Y.snapshot(this.doc)), confirm };
  }

  private prepareUpdate(
    before: EditorLevel,
    after: EditorLevel,
    starts: TestStartChange[],
  ) {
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
    if (!this.draft) {
      this.draft = new Y.Doc();
      Y.applyUpdate(this.draft, Y.encodeStateAsUpdate(this.doc));
    }
    const draft = this.draft;
    const root = draft.getMap("level");
    let update: Uint8Array | undefined;
    const capture = (bytes: Uint8Array) => {
      update = bytes;
    };
    draft.on("update", capture);
    try {
      draft.transact(() => {
        this.writeTestStarts(root, starts);
        for (const key of metadata)
          if (!equal(before[key], after[key])) {
            if (after[key] === undefined) root.delete(key);
            else root.set(key, structuredClone(after[key]));
          }
        for (const key of collections)
          if (before[key] !== after[key])
            syncCollection(
              requireMap(root.get(key), Y.Map),
              before[key],
              after[key],
              false,
              key === "polygons",
            );
      });
    } catch (error) {
      this.discardDraft();
      throw error;
    } finally {
      draft.off("update", capture);
    }
    return update;
  }

  private writeTestStarts(root: RecordMap, starts: TestStartChange[]) {
    for (const { key, before, after } of starts) {
      if (!after) {
        root.delete(key);
        continue;
      }
      if (!before) root.set(key, new Y.Map());
      updateFields(requireMap(root.get(key), Y.Map), before ?? {}, after);
    }
  }

  readTestStarts(session: TestStartSession) {
    return applyTestStartRecords(
      readTestStartRecords(this.root, Y.Map),
      session,
    );
  }

  read(): EditorLevel {
    return readRoomLevel(this.root, Y, identify);
  }
}
