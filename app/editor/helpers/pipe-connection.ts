import type { Polygon, Position } from "~/editor/elma-types";
import { createPipePolygon } from "./pipe";

export type PipeEnd = {
  polygon: Polygon;
  center: Position;
  a: Position;
  b: Position;
  outward: Position;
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

// Identify a cap by its width and two approximately parallel neighboring walls.
export function findPipeEnd(
  polygons: Polygon[],
  position: Position,
  width: number,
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
      if (Math.abs(length(edge) - width) > width * 0.25) continue;
      const center = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      const distance = length(difference(position, center));
      if (distance > Math.min(tolerance, width / 2)) continue;
      const wallA = difference(
        vertices[(i + vertices.length - 1) % vertices.length],
        a,
      );
      const wallB = difference(vertices[(i + 2) % vertices.length], b);
      if (Math.min(length(wallA), length(wallB)) < width / 4) continue;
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

// Match the existing cap exactly, tapering to the configured width along the
// first segment when needed. Reject sideways/backwards continuations.
export function createConnectedPipe(
  points: Position[],
  width: number,
  end: PipeEnd,
): Polygon | null {
  const ordered =
    points[0] === end.center
      ? points
      : points[points.length - 1] === end.center
        ? [...points].reverse()
        : undefined;
  if (
    !ordered ||
    ordered.length < 2 ||
    Math.abs(length(difference(end.a, end.b)) - width) > width * 0.25
  )
    return null;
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
  const [a, b] =
    length(difference(first, end.a)) <= length(difference(first, end.b))
      ? [end.a, end.b]
      : [end.b, end.a];
  pipe.vertices[0] = a;
  pipe.vertices[pipe.vertices.length - 1] = b;
  return pipe;
}
