import type { EditorHistoryContent, EditorState } from "../editor-state";
import type { Polygon, Position } from "../elma-types";
import { transformPoint, type AffineMatrix } from "../render/affine-math";
import { getRoomId } from "./identity";
import { moveTestStart } from "../test-starts";
import { testStartPrefix } from "./room-schema";

type PointMove = { kind: "m"; id: string; from: Position; to: Position };
type PolygonMove = { id: string; baseline: number } & (
  | { kind: "g"; matrix: AffineMatrix }
  | { kind: "v"; vertices: Map<number, Position> }
);
export type RoomMove = PointMove | PolygonMove;
type MoveEntry = ["m" | "g" | "v", string, ...number[]];

const maxVertexMoves = 24;
const samePoint = (a: Position, b: Position) => a.x === b.x && a.y === b.y;
const validCoordinate = (value: unknown): value is number =>
  typeof value === "number" && Number.isFinite(value) && Math.abs(value) <= 1e9;

function* movedPoints(
  before: EditorHistoryContent,
  after: EditorHistoryContent,
): Generator<MoveEntry> {
  const point = (id: string, from: Position, to: Position): MoveEntry => [
    "m",
    id,
    from.x,
    from.y,
    to.x,
    to.y,
  ];
  if (!samePoint(before.start, after.start))
    yield point("start", before.start, after.start);
  for (const key of [
    "testStarts",
    "apples",
    "killers",
    "flowers",
    "pictures",
  ] as const) {
    if (before[key] === after[key]) continue;
    const positions = (content: EditorHistoryContent) => {
      if (key === "testStarts")
        return content.testStarts.items.map(
          ({ id, position }) => [testStartPrefix + id, position] as const,
        );
      if (key === "killers" || key === "flowers")
        return content[key].map(
          (position) => [getRoomId(position), position] as const,
        );
      return content[key].map(
        (item) => [getRoomId(item), item.position] as const,
      );
    };
    const origins = new Map(positions(before));
    for (const [id, to] of positions(after)) {
      if (!id) continue;
      const from = origins.get(id);
      if (from && !samePoint(from, to)) yield point(id, from, to);
    }
  }
}

// Only apply a polygon preview to the exact contour it was based on.
const polygonBaselines = new WeakMap<Polygon, number>();
function polygonBaseline(polygon: Polygon): number {
  const cached = polygonBaselines.get(polygon);
  if (cached !== undefined) return cached;
  let hash = 2166136261;
  for (const vertex of polygon.vertices) {
    const data = `${getRoomId(vertex)}:${vertex.x},${vertex.y};`;
    for (let i = 0; i < data.length; i++)
      hash = Math.imul(hash ^ data.charCodeAt(i), 16777619);
  }
  const baseline = hash >>> 0;
  polygonBaselines.set(polygon, baseline);
  return baseline;
}

function polygonTransform(
  from: Position[],
  to: Position[],
): AffineMatrix | undefined {
  const origin = from[0];
  const first = to[0];
  const dx = first.x - origin.x;
  const dy = first.y - origin.y;
  const close = (a: Position, b: Position) =>
    Math.abs(a.x - b.x) <= 1e-6 && Math.abs(a.y - b.y) <= 1e-6;
  if (from.every(({ x, y }, i) => close({ x: x + dx, y: y + dy }, to[i])))
    return [1, 0, 0, 1, dx, dy];

  const second = from.findIndex(
    ({ x, y }) => Math.hypot(x - origin.x, y - origin.y) > 1e-6,
  );
  if (second === -1) return;
  const ux = from[second].x - origin.x;
  const uy = from[second].y - origin.y;
  const third = from.findIndex(
    ({ x, y }) => Math.abs(ux * (y - origin.y) - uy * (x - origin.x)) > 1e-6,
  );
  if (third === -1) return;
  const vx = from[third].x - origin.x;
  const vy = from[third].y - origin.y;
  const determinant = ux * vy - uy * vx;
  const nextU = { x: to[second].x - first.x, y: to[second].y - first.y };
  const nextV = { x: to[third].x - first.x, y: to[third].y - first.y };
  const a = (nextU.x * vy - nextV.x * uy) / determinant;
  const b = (nextU.y * vy - nextV.y * uy) / determinant;
  const c = (nextV.x * ux - nextU.x * vx) / determinant;
  const d = (nextV.y * ux - nextU.y * vx) / determinant;
  const matrix: AffineMatrix = [
    a,
    b,
    c,
    d,
    first.x - a * origin.x - c * origin.y,
    first.y - b * origin.x - d * origin.y,
  ];
  if (
    matrix.every(validCoordinate) &&
    from.every(({ x, y }, i) => close(transformPoint(matrix, x, y), to[i]))
  )
    return matrix;
}

export function* captureMoves(
  before: EditorHistoryContent,
  after: EditorHistoryContent,
): Generator<MoveEntry> {
  if (before.polygons !== after.polygons) {
    const originals = new Map(
      before.polygons.map((polygon) => [getRoomId(polygon), polygon]),
    );
    for (const polygon of after.polygons) {
      const id = getRoomId(polygon);
      if (!id) continue;
      const original = originals.get(id);
      if (
        !original ||
        original === polygon ||
        original.vertices.length !== polygon.vertices.length
      )
        continue;
      const from = original.vertices;
      const to = polygon.vertices;
      if (
        from.length < 3 ||
        from.some((vertex, index) => getRoomId(vertex) !== getRoomId(to[index]))
      )
        continue;
      const changed = to.flatMap(({ x, y }, index) =>
        samePoint(from[index], to[index]) ? [] : [index, x, y],
      );
      if (!changed.length) continue;
      const baseline = polygonBaseline(original);
      // Whole-contour transforms stay compact even on high-vertex terrain.
      const matrix =
        changed.length >= 9 ? polygonTransform(from, to) : undefined;
      if (matrix) yield ["g", id, baseline, ...matrix];
      else if (changed.length <= maxVertexMoves * 3)
        yield ["v", id, baseline, ...changed];
    }
  }
  yield* movedPoints(before, after);
}

export function readMove(entry: unknown[]): RoomMove | undefined {
  if (entry.length > 3 + maxVertexMoves * 3) return;
  const [kind, id, ...data] = entry;
  if (typeof id !== "string" || !id.length || id.length > 111) return;
  if (kind === "m" && data.length === 4 && data.every(validCoordinate)) {
    const [fromX, fromY, x, y] = data;
    return { kind, id, from: { x: fromX, y: fromY }, to: { x, y } };
  }
  const [baseline, ...values] = data;
  if (
    typeof baseline !== "number" ||
    baseline !== baseline >>> 0 ||
    !values.every(validCoordinate)
  )
    return;
  if (kind === "g" && values.length === 6) {
    const [a, b, c, d, e, f] = values;
    return { kind, id, baseline, matrix: [a, b, c, d, e, f] };
  }
  if (
    kind === "v" &&
    values.length &&
    values.length <= maxVertexMoves * 3 &&
    values.length % 3 === 0
  ) {
    const vertices = new Map<number, Position>();
    for (let i = 0; i < values.length; i += 3) {
      const index = values[i];
      if (!Number.isInteger(index) || index < 0) return;
      vertices.set(index, { x: values[i + 1], y: values[i + 2] });
    }
    return { kind, id, baseline, vertices };
  }
}

const polygonPreviews = new WeakMap<
  PolygonMove,
  { source: Polygon; result: Polygon }
>();
function previewPolygon(polygon: Polygon, move: PolygonMove): Polygon {
  const cached = polygonPreviews.get(move);
  if (cached?.source === polygon) return cached.result;
  if (move.baseline !== polygonBaseline(polygon)) return polygon;
  const vertices =
    move.kind === "g"
      ? polygon.vertices.map(({ x, y }) => transformPoint(move.matrix, x, y))
      : polygon.vertices.map(
          (vertex, index) => move.vertices.get(index) ?? vertex,
        );
  const result = vertices.every(
    ({ x, y }) => validCoordinate(x) && validCoordinate(y),
  )
    ? { ...polygon, vertices }
    : polygon;
  polygonPreviews.set(move, { source: polygon, result });
  return result;
}

/** Build render-only geometry. The store still owns the committed level. */
export function withRemoteMoves(state: EditorState): EditorState {
  if (state.collaboration?.status !== "active" || state.isPlayMode)
    return state;
  const points = new Map<string, PointMove>();
  const polygons = new Map<string, PolygonMove>();
  for (const { draft } of state.collaboration.participants) {
    for (const move of draft?.moves ?? []) {
      if (move.kind === "m") points.set(move.id, move);
      else polygons.set(move.id, move);
    }
  }
  if (!points.size && !polygons.size) return state;
  const movePoint = (position: Position, id?: string) => {
    const move = id ? points.get(id) : undefined;
    return move && samePoint(position, move.from) ? move.to : position;
  };
  const moveItem = <T extends { position: Position }>(item: T) => {
    const position = movePoint(item.position, getRoomId(item));
    return position === item.position ? item : { ...item, position };
  };
  return {
    ...state,
    start: movePoint(state.start, "start"),
    apples: points.size ? state.apples.map(moveItem) : state.apples,
    killers: points.size
      ? state.killers.map((position) =>
          movePoint(position, getRoomId(position)),
        )
      : state.killers,
    flowers: points.size
      ? state.flowers.map((position) =>
          movePoint(position, getRoomId(position)),
        )
      : state.flowers,
    pictures: points.size ? state.pictures.map(moveItem) : state.pictures,
    testStarts: points.size
      ? {
          ...state.testStarts,
          items: state.testStarts.items.map((item) => {
            const position = movePoint(
              item.position,
              testStartPrefix + item.id,
            );
            return position === item.position
              ? item
              : moveTestStart(item, position);
          }),
        }
      : state.testStarts,
    polygons: polygons.size
      ? state.polygons.map((polygon) => {
          const id = getRoomId(polygon);
          const move = id ? polygons.get(id) : undefined;
          return move ? previewPolygon(polygon, move) : polygon;
        })
      : state.polygons,
  };
}
