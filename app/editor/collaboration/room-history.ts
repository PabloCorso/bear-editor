import equal from "fast-deep-equal";
import type { EditorLevel, Polygon } from "../elma-types";
import { getRoomId, identify, preserveRoomId } from "./identity";
import { collections, metadata } from "./room-schema";

// Geometry consists of plain data. Ignore room IDs and property insertion order.
function valueKey(value: object) {
  return JSON.stringify(value, (_key, item: unknown) => {
    if (!item || typeof item !== "object" || Array.isArray(item)) return item;
    const fields = item as Record<string, unknown>;
    return Object.fromEntries(
      Object.keys(fields)
        .sort()
        .map((key) => [key, fields[key]]),
    );
  });
}

function uniqueValues<T extends object>(values: T[]) {
  const index = new Map<string, T | null>();
  for (const value of values) {
    const key = valueKey(value);
    index.set(key, index.has(key) ? null : value);
  }
  return index;
}

function roomKeys(values: object[]) {
  return values.map(getRoomId);
}

function replayCollection<T extends object>(
  current: T[],
  from: T[],
  to: T[],
  replayItem?: (current: T, from: T, to: T) => T | undefined,
): T[] | undefined {
  if (from === to || equal(from, to)) return current;
  const fromIds = roomKeys(from);
  const toIds = roomKeys(to);
  const fromSet = new Set(fromIds);
  const desired = new Map(toIds.map((id, index) => [id, to[index]]));
  const survivingFrom = fromIds.filter((id) => desired.has(id));
  const survivingTo = toIds.filter((id) => fromSet.has(id));
  const reordered = new Set(
    survivingFrom.filter((id, index) => id !== survivingTo[index]),
  );
  const byId = new Map(current.map((value) => [getRoomId(value), value]));
  const source = uniqueValues(from);
  const visible = uniqueValues(current);
  const replacements = new Map<T, T | undefined>();
  const anchors = new Map(byId);
  const ordered = new Map<T, number>();
  const written = new Set<T>();

  for (const [index, before] of from.entries()) {
    const id = fromIds[index];
    const after = desired.get(id);
    if (after && equal(before, after) && !reordered.has(id)) continue;

    const key = valueKey(before);
    const match = visible.get(key);
    if (source.get(key) === null || match === null) return;
    // Use the existing collaboration key to reject a coincidental value match.
    const live = byId.get(id);
    if (!(replayItem && after) && live !== match) return;
    if (!live || replacements.has(live)) return;
    const replacement = after
      ? replayItem
        ? replayItem(live, before, after)
        : preserveRoomId(live, { ...after })
      : undefined;
    if (after && !replacement) return;
    if (replacement) written.add(replacement);
    if (reordered.has(id)) ordered.set(live, ordered.size);
    replacements.set(live, replacement);
    anchors.set(id, live);
  }

  const currentOrder = current.filter((value) => ordered.has(value));
  if (currentOrder.some((value, index) => ordered.get(value) !== index)) return;
  const order = survivingTo.filter((id) => reordered.has(id));
  const orderedValues = order.map((id) => replacements.get(anchors.get(id)!));
  const orderedSlots = new Map(
    order.map((id, index) => [id, currentOrder[index]]),
  );
  for (const [index, value] of currentOrder.entries())
    replacements.set(value, orderedValues[index]);

  const insertBefore = new Map<T | undefined, T[]>();
  let anchor: T | undefined;
  for (let index = to.length - 1; index >= 0; index--) {
    const id = toIds[index];
    if (fromSet.has(id)) {
      anchor = orderedSlots.get(id) ?? anchors.get(id) ?? anchor;
      continue;
    }
    // Restore a fresh Y.Map under the original room key. Level files never
    // contain these keys.
    if (byId.has(id)) return;
    const addition = structuredClone(to[index]);
    if (id) identify(addition, id);
    if (replayItem) {
      const original = to[index] as Polygon;
      const polygon = addition as Polygon;
      for (const [index, vertex] of original.vertices.entries()) {
        const key = getRoomId(vertex);
        if (key) identify(polygon.vertices[index], key);
      }
    }
    written.add(addition);
    const items = insertBefore.get(anchor);
    if (items) items.push(addition);
    else insertBefore.set(anchor, [addition]);
  }
  const result: T[] = [];
  for (const value of current) {
    const before = insertBefore.get(value);
    if (before) for (const item of before.reverse()) result.push(item);
    const next = replacements.has(value) ? replacements.get(value) : value;
    if (next) result.push(next);
  }
  const tail = insertBefore.get(undefined);
  if (tail) for (const item of tail.reverse()) result.push(item);

  const values = uniqueValues(result);
  if ([...written].some((value) => values.get(valueKey(value)) === null))
    return;
  return result;
}

function replayPolygon(
  current: Polygon,
  from: Polygon,
  to: Polygon,
): Polygon | undefined {
  const grassChanged = from.grass !== to.grass;
  if (grassChanged && current.grass !== from.grass) return;
  // Adding, removing or reordering vertices changes the polygon's edges.
  if (
    !equal(roomKeys(from.vertices), roomKeys(to.vertices)) &&
    !equal(current.vertices, from.vertices)
  )
    return;
  const vertices = replayCollection(
    current.vertices,
    from.vertices,
    to.vertices,
  );
  if (!vertices || vertices.length < 3) return;
  return preserveRoomId(current, {
    ...current,
    grass: grassChanged ? to.grass : current.grass,
    vertices,
  });
}

export function replayRoomEdit(
  current: EditorLevel,
  from: EditorLevel,
  to: EditorLevel,
): EditorLevel | undefined {
  const next = { ...current };
  for (const key of metadata) {
    if (equal(from[key], to[key])) continue;
    if (!equal(current[key], from[key])) return;
    Object.assign(next, { [key]: to[key] });
  }
  for (const key of collections) {
    const values =
      key === "polygons"
        ? replayCollection(current[key], from[key], to[key], replayPolygon)
        : replayCollection<object>(current[key], from[key], to[key]);
    if (!values) return;
    Object.assign(next, { [key]: values });
  }
  return next;
}
