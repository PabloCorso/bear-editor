import type * as Y from "yjs";
import type { EditorLevel, Position } from "../elma-types";
import {
  isSharedRideSnapshot,
  type SharedRideSnapshot,
} from "./room-ride-snapshot";

export const ROOM_SCHEMA = 1;
type RoomSchemaTypes = Pick<typeof Y, "Map" | "Array">;
export const collections = [
  "polygons",
  "apples",
  "killers",
  "flowers",
  "pictures",
] as const;
export const metadata = [
  "levelName",
  "lgr",
  "ground",
  "sky",
  "start",
  "top10",
] as const;
const MAX_ENTITIES = 50000;
const MAX_VERTICES = 200000;
export type RecordMap = Y.Map<unknown>;

export function requireMap(value: unknown, Map: typeof Y.Map): RecordMap {
  if (!(value instanceof Map))
    throw new Error("The session contains invalid level data.");
  return value;
}
export function requireOrder(
  value: unknown,
  Array: typeof Y.Array,
): Y.Array<string> {
  if (
    !(value instanceof Array) ||
    value.length > MAX_VERTICES ||
    value.toArray().some((id) => typeof id !== "string" || id.length > 100)
  ) {
    throw new Error("The session contains invalid ordering data.");
  }
  return value;
}
function finite(value: unknown): value is number {
  return (
    typeof value === "number" &&
    Number.isFinite(value) &&
    Math.abs(value) <= 1e9
  );
}
function validPosition(value: unknown): value is Position {
  return (
    !!value &&
    typeof value === "object" &&
    finite((value as Position).x) &&
    finite((value as Position).y)
  );
}
function text(value: unknown): value is string {
  return typeof value === "string" && value.length <= 200;
}
export const testStartPrefix = "test-start:";
export type SharedTestStart = {
  name: string;
  position: Position;
  color: string;
  order: number;
  ride?: SharedRideSnapshot;
};

export function isTestStartKey(key: string | null) {
  return key?.startsWith(testStartPrefix) ?? false;
}

export function readTestStartRecords(root: RecordMap, MapType: typeof Y.Map) {
  const records = new Map<string, SharedTestStart>();
  for (const [key, value] of root) {
    if (!isTestStartKey(key)) continue;
    if (!(value instanceof MapType))
      throw new Error("The session contains an invalid test start.");
    const entry = {
      name: value.get("name"),
      position: value.get("position"),
      color: value.get("color"),
      order: value.get("order"),
      ride: value.get("ride"),
    } as SharedTestStart;
    validateTestStart(key, entry);
    records.set(key, entry);
  }
  return records;
}

export function validateTestStart(key: string, entry: SharedTestStart) {
  if (
    key.length <= testStartPrefix.length ||
    key.length > testStartPrefix.length + 100 ||
    typeof entry.name !== "string" ||
    !entry.name.trim() ||
    typeof entry.color !== "string" ||
    !/^#[0-9a-f]{6}$/i.test(entry.color) ||
    !validPosition(entry.position) ||
    !Number.isSafeInteger(entry.order) ||
    entry.order < 1 ||
    entry.order >= Number.MAX_SAFE_INTEGER ||
    (entry.ride !== undefined && !isSharedRideSnapshot(entry.ride))
  )
    throw new Error("The session contains an invalid test start.");
}

export function validateLevel(level: EditorLevel) {
  if (
    !metadata.slice(0, 4).every((key) => text(level[key])) ||
    !validPosition(level.start)
  )
    throw new Error("The session contains invalid level properties.");
  let count = 0;
  for (const key of collections) {
    if (!Array.isArray(level[key]) || level[key].length > MAX_ENTITIES)
      throw new Error("This level is too large for a session.");
  }
  for (const polygon of level.polygons) {
    count += polygon.vertices.length;
    if (
      typeof polygon.grass !== "boolean" ||
      polygon.vertices.length < 3 ||
      !polygon.vertices.every(validPosition)
    )
      throw new Error("Finish or remove incomplete polygons before sharing.");
  }
  if (count > MAX_VERTICES)
    throw new Error("This level is too large for a session.");
  if (
    !level.killers.every(validPosition) ||
    !level.flowers.every(validPosition) ||
    !level.apples.every(
      (a) =>
        validPosition(a.position) &&
        Number.isInteger(a.animation) &&
        a.animation >= 1 &&
        a.animation <= 9 &&
        Number.isInteger(a.gravity) &&
        a.gravity >= 0 &&
        a.gravity <= 4,
    ) ||
    !level.pictures.every(
      (p) =>
        validPosition(p.position) &&
        text(p.name) &&
        text(p.texture) &&
        text(p.mask) &&
        finite(p.distance) &&
        [0, 1, 2].includes(p.clip),
    )
  )
    throw new Error("The session contains invalid objects or pictures.");
  if (
    level.top10 &&
    ![level.top10.single, level.top10.multi].every(
      (entries) =>
        Array.isArray(entries) &&
        entries.length <= 10 &&
        entries.every(
          (entry) =>
            finite(entry.time) && text(entry.name1) && text(entry.name2),
        ),
    )
  )
    throw new Error("The session contains invalid best times.");
}

function orderedRecords(parent: RecordMap, types: RoomSchemaTypes) {
  const records = requireMap(parent.get("records"), types.Map);
  const order = requireOrder(parent.get("order"), types.Array);
  if (records.size > MAX_VERTICES)
    throw new Error("This session is too large.");
  // Simultaneous reorders may leave duplicate order entries. A record still
  // materializes exactly once; deleting a record wins over stale order entries.
  return [...new Set(order.toArray())].flatMap((key) =>
    records.has(key)
      ? [[key, requireMap(records.get(key), types.Map)] as const]
      : [],
  );
}

export function readRoomLevel(
  root: RecordMap,
  types: RoomSchemaTypes,
  identify?: <T extends object>(value: T, id: string) => T,
): EditorLevel {
  if (root.get("version") !== ROOM_SCHEMA)
    throw new Error(
      "This session uses a different editor version. Refresh Bear Editor and try again.",
    );
  const level: Record<string, unknown> = {};
  for (const key of metadata) {
    const value = root.get(key);
    level[key] = identify ? structuredClone(value) : value;
  }
  for (const key of collections) {
    const collection = requireMap(root.get(key), types.Map);
    level[key] = orderedRecords(collection, types).flatMap(([id, record]) => {
      const fields = Object.fromEntries(
        [...record.entries()].filter(([field]) => field !== "vertices"),
      );
      const value = identify ? structuredClone(fields) : fields;
      if (key === "polygons") {
        const vertices = requireMap(record.get("vertices"), types.Map);
        const points = orderedRecords(vertices, types).map(
          ([vertexId, vertex]) => {
            const position = vertex.get("position");
            if (
              !Array.isArray(position) ||
              position.length !== 2 ||
              !position.every(finite)
            )
              throw new Error("The session contains an invalid vertex.");
            const point = { x: position[0], y: position[1] };
            return identify ? identify(point, vertexId) : point;
          },
        );
        // Valid concurrent deletions can leave fewer than three vertices.
        if (points.length < 3) return [];
        value.vertices = points;
      }
      return [identify ? identify(value, id) : value];
    });
  }
  const result = level as EditorLevel;
  validateLevel(result);
  readTestStartRecords(root, types.Map);
  return result;
}
