import type { Polygon, Position } from "~/editor/elma-types";
import { createPipePolygon } from "./pipe";

export type PipeEnd = {
  polygon: Polygon;
  center: Position;
  a: Position;
  b: Position;
  outward: Position;
};

// The split outlines are only used for clipping, so the common segment has
// identical endpoints even for slanted caps of different widths.
export type ConnectedPipe = {
  polygon: Polygon;
  target: Polygon;
  pipeForUnion: Polygon;
  targetForUnion: Polygon;
};

const difference = (a: Position, b: Position) => ({
  x: a.x - b.x,
  y: a.y - b.y,
});
const length = (a: Position) => Math.hypot(a.x, a.y);
const dot = (a: Position, b: Position) => a.x * b.x + a.y * b.y;
const unit = (a: Position) => {
  const size = length(a);
  return size > 0 ? { x: a.x / size, y: a.y / size } : a;
};

// Identify a cap by its two approximately parallel neighboring walls.
export function findPipeEnd(
  polygons: Polygon[],
  position: Position,
  tolerance: number,
): PipeEnd | undefined {
  const candidates: { end: PipeEnd; distance: number }[] = [];
  for (const polygon of polygons) {
    const vertices = polygon.vertices;
    if (polygon.grass || vertices.length < 4) continue;
    for (let i = 0; i < vertices.length; i++) {
      const a = vertices[i],
        b = vertices[(i + 1) % vertices.length];
      const edge = difference(b, a);
      const capWidth = length(edge);
      if (capWidth <= 1e-8) continue;
      const center = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      const distance = length(difference(position, center));
      if (distance > Math.min(tolerance, capWidth / 2)) continue;
      const wallA = difference(
        vertices[(i + vertices.length - 1) % vertices.length],
        a,
      );
      const wallB = difference(vertices[(i + 2) % vertices.length], b);
      if (Math.min(length(wallA), length(wallB)) < capWidth / 4) continue;
      const direction = unit(edge);
      const inwardA = unit(wallA),
        inwardB = unit(wallB);
      if (
        dot(inwardA, inwardB) < 0.9 ||
        Math.abs(dot(direction, inwardA)) > 0.35 ||
        Math.abs(dot(direction, inwardB)) > 0.35
      )
        continue;
      const normal = { x: -direction.y, y: direction.x };
      const outward =
        dot(normal, inwardA) > 0 ? { x: -normal.x, y: -normal.y } : normal;
      candidates.push({ end: { polygon, center, a, b, outward }, distance });
    }
  }
  candidates.sort((a, b) => a.distance - b.distance);
  if (
    candidates.length > 1 &&
    candidates[1].distance - candidates[0].distance < tolerance / 4
  )
    return undefined;
  return candidates[0]?.end;
}

// Center the new cap at its configured width, with an abrupt step when the
// widths differ. Reject sideways/backwards continuations.
export function createConnectedPipe(
  points: Position[],
  width: number,
  end: PipeEnd,
): ConnectedPipe | null {
  const ordered =
    points[0] === end.center
      ? points
      : points[points.length - 1] === end.center
        ? [...points].reverse()
        : undefined;
  if (!ordered || ordered.length < 2 || width <= 0) return null;
  const next = ordered.find((p) => length(difference(p, end.center)) > 1e-8);
  if (!next || dot(unit(difference(next, end.center)), end.outward) < 0.5)
    return null;
  const pipe = createPipePolygon(ordered, width);
  if (!pipe) return null;
  // The first neighboring wall points must remain on the outward side.
  if (
    [pipe.vertices[1], pipe.vertices[pipe.vertices.length - 2]].some(
      (p) => dot(difference(p, end.center), end.outward) <= 1e-8,
    )
  )
    return null;
  const first = pipe.vertices[0];
  const firstIsA =
    length(difference(first, end.a)) <= length(difference(first, end.b));
  const [a, b] = firstIsA ? [end.a, end.b] : [end.b, end.a];
  const capWidth = length(difference(a, b));
  // This epsilon only handles floating-point roundoff, not width similarity.
  const equal = Math.abs(capWidth - width) <= 1e-8;
  const direction = unit(difference(a, b));
  const newA = equal
    ? a
    : {
        x: end.center.x + (direction.x * width) / 2,
        y: end.center.y + (direction.y * width) / 2,
      };
  const newB = equal
    ? b
    : {
        x: end.center.x - (direction.x * width) / 2,
        y: end.center.y - (direction.y * width) / 2,
      };
  pipe.vertices[0] = newA;
  pipe.vertices[pipe.vertices.length - 1] = newB;

  let pipeForUnion = pipe;
  let targetForUnion = end.polygon;
  if (!equal && width < capWidth) {
    // Insert the smaller cap into the old edge in its original winding order.
    const index = end.polygon.vertices.indexOf(end.a);
    const shared = firstIsA ? [newA, newB] : [newB, newA];
    targetForUnion = {
      ...end.polygon,
      vertices: [
        ...end.polygon.vertices.slice(0, index + 1),
        ...shared,
        ...end.polygon.vertices.slice(index + 1),
      ],
    };
  } else if (!equal) {
    // The new cap closes from newB to newA, so split it in that direction.
    pipeForUnion = { ...pipe, vertices: [...pipe.vertices, b, a] };
  }
  return { polygon: pipe, target: end.polygon, pipeForUnion, targetForUnion };
}
