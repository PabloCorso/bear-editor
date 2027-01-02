import type { Polygon, Position } from "../elma-types";
import { getClosestPointOnLineSegment } from "./coordinate-helpers";
import { isPolygonClockwise } from "./polygon-helpers";
import { validateLevelTopology } from "./level-topology";

export const DEFAULT_SMOOTH_AMOUNT = 1;
export const MIN_SMOOTH_AMOUNT = -5;
export const MAX_SMOOTH_AMOUNT = 5;
export const DEFAULT_SMOOTH_VERTEX_OFFSET = 75;
export const MIN_SMOOTH_VERTEX_OFFSET = 50;
export const MAX_SMOOTH_VERTEX_OFFSET = 100;
// Bound subdivision and topology checking, including repeated clicks.
export const MAX_SMOOTH_VERTICES = 2048;

export type SmoothResult = { polygon: Polygon };
export type SmoothTarget = {
  source: Polygon;
  selected?: ReadonlySet<Position>;
};

export function getSmoothTargets(
  selection: readonly { polygon: Polygon; vertex: Position }[],
): SmoothTarget[] {
  const byPolygon = new Map<Polygon, Set<Position>>();
  for (const { polygon, vertex } of selection) {
    if (!byPolygon.has(polygon)) byPolygon.set(polygon, new Set());
    byPolygon.get(polygon)!.add(vertex);
  }
  return [...byPolygon].flatMap(([source, selected]) => {
    const vertices = source.vertices;
    if (
      vertices.length < 3 ||
      vertices.length > MAX_SMOOTH_VERTICES ||
      !vertices.some(
        (vertex, i) =>
          selected.has(vertex) &&
          selected.has(vertices[(i + 1) % vertices.length]) &&
          selected.has(vertices[(i + 2) % vertices.length]),
      )
    ) {
      return [];
    }
    return [{ source, selected }];
  });
}

/** Positive steps cut corners (Chaikin); negative steps simplify the closed ring.
 * Neither operation is the inverse of the other. Every preview starts from source.
 */
export function transformSmoothPolygon(
  source: Polygon,
  amount: number,
  vertexOffset = DEFAULT_SMOOTH_VERTEX_OFFSET,
  selected?: ReadonlySet<Position>,
): SmoothResult {
  if (!Number.isFinite(amount)) return { polygon: source };
  amount = Math.max(
    MIN_SMOOTH_AMOUNT,
    Math.min(MAX_SMOOTH_AMOUNT, Math.trunc(amount)),
  );
  if (amount === 0) return { polygon: source };
  if (
    source.vertices.length < 3 ||
    source.vertices.some((p) => !Number.isFinite(p.x) || !Number.isFinite(p.y))
  ) {
    return { polygon: source };
  }
  if (source.vertices.length > MAX_SMOOTH_VERTICES) {
    return { polygon: source };
  }

  let vertices = source.vertices;
  if (selected && !vertices.every((vertex) => selected.has(vertex))) {
    vertices = transformSelectedRuns(vertices, selected, amount, vertexOffset);
  } else if (amount > 0) {
    const offset =
      Math.max(
        MIN_SMOOTH_VERTEX_OFFSET,
        Math.min(MAX_SMOOTH_VERTEX_OFFSET, vertexOffset),
      ) / 100;
    if (offset === 1) return { polygon: source };
    for (let pass = 0; pass < amount; pass++) {
      if (vertices.length * 2 > MAX_SMOOTH_VERTICES) {
        break;
      }
      vertices = dedupeClosedRing(
        vertices.flatMap((point, index) => {
          const next = vertices[(index + 1) % vertices.length];
          return cutEdge(point, next, offset);
        }),
      );
    }
  } else {
    const tolerance = simplificationTolerance(vertices, amount);
    // Split into two open arcs before RDP so the closing edge gets equal treatment.
    let split = 1;
    for (let i = 2; i < vertices.length; i++) {
      if (
        distanceSquared(vertices[0], vertices[i]) >
        distanceSquared(vertices[0], vertices[split])
      )
        split = i;
    }
    vertices = [
      ...simplifyArc(vertices.slice(0, split + 1), tolerance).slice(0, -1),
      ...simplifyArc([...vertices.slice(split), vertices[0]], tolerance).slice(
        0,
        -1,
      ),
    ];
    if (vertices.length === source.vertices.length) return { polygon: source };
  }
  if (vertices === source.vertices) return { polygon: source };
  const polygon = { ...source, vertices };
  if (vertices.length < 3) return { polygon: source };
  if (!source.grass) {
    const area = vertices.reduce((sum, p, i) => {
      const next = vertices[(i + 1) % vertices.length];
      return sum + p.x * next.y - next.x * p.y;
    }, 0);
    const issues = validateLevelTopology({ polygons: [polygon] }).issues;
    if (
      Math.abs(area) < 1e-12 ||
      isPolygonClockwise(vertices) !== isPolygonClockwise(source.vertices) ||
      issues.some((issue) =>
        ["duplicate-vertex", "nearby-vertex", "self-intersection"].includes(
          issue.type,
        ),
      )
    ) {
      return { polygon: source };
    }
  }
  return { polygon };
}

function cutEdge(
  point: Position,
  next: Position,
  offset: number,
): [Position, Position] {
  return [
    {
      x: point.x * offset + next.x * (1 - offset),
      y: point.y * offset + next.y * (1 - offset),
    },
    {
      x: point.x * (1 - offset) + next.x * offset,
      y: point.y * (1 - offset) + next.y * offset,
    },
  ];
}

function simplificationTolerance(vertices: Position[], amount: number) {
  const xs = vertices.map((p) => p.x);
  const ys = vertices.map((p) => p.y);
  const diagonal = Math.hypot(
    Math.max(...xs) - Math.min(...xs),
    Math.max(...ys) - Math.min(...ys),
  );
  return diagonal * 0.005 * 2 ** (-amount - 1);
}

/** Split the ring at an unselected vertex so runs crossing index zero are not split. */
function splitSelectedRuns(
  vertices: Position[],
  selected: ReadonlySet<Position>,
) {
  const first = vertices.findIndex((vertex) => !selected.has(vertex));
  const ring = [...vertices.slice(first), ...vertices.slice(0, first)];
  const runs: { points: Position[]; selected: boolean }[] = [];
  for (const point of ring) {
    const isSelected = selected.has(point);
    const last = runs.at(-1);
    if (last && last.selected === isSelected) last.points.push(point);
    else runs.push({ points: [point], selected: isSelected });
  }
  return { ring, runs };
}

function isSmoothRun(run: { points: Position[]; selected: boolean }) {
  return run.selected && run.points.length >= 3;
}

export type SmoothPreviewPath = { vertices: Position[]; closed: boolean };

/** Preview only the eligible runs, using the preserved endpoints to locate
 * their transformed counterparts. Whole-polygon smoothing remains a closed path.
 */
export function getSmoothPreviewPaths(
  source: Polygon,
  result: Polygon,
  selected?: ReadonlySet<Position>,
): SmoothPreviewPath[] {
  if (!selected || source.vertices.every((vertex) => selected.has(vertex))) {
    return [{ vertices: result.vertices, closed: true }];
  }
  const { runs } = splitSelectedRuns(source.vertices, selected);
  return runs.filter(isSmoothRun).flatMap(({ points }) => {
    const start = result.vertices.indexOf(points[0]);
    const end = result.vertices.indexOf(points[points.length - 1]);
    if (start < 0 || end < 0) return [];
    const vertices =
      start <= end
        ? result.vertices.slice(start, end + 1)
        : [
            ...result.vertices.slice(start),
            ...result.vertices.slice(0, end + 1),
          ];
    return [{ vertices, closed: false }];
  });
}

function transformSelectedRuns(
  vertices: Position[],
  selected: ReadonlySet<Position>,
  amount: number,
  vertexOffset: number,
): Position[] {
  const { ring, runs } = splitSelectedRuns(vertices, selected);
  const eligible = runs.filter(isSmoothRun);
  if (!eligible.length) return vertices;
  const offset =
    Math.max(
      MIN_SMOOTH_VERTEX_OFFSET,
      Math.min(MAX_SMOOTH_VERTEX_OFFSET, vertexOffset),
    ) / 100;
  if (amount > 0) {
    if (offset === 1) return vertices;
    for (let pass = 0; pass < amount; pass++) {
      const total = runs.reduce((sum, run) => sum + run.points.length, 0);
      const added = eligible.reduce(
        (sum, run) => sum + run.points.length - 2,
        0,
      );
      if (total + added > MAX_SMOOTH_VERTICES) break;
      for (const run of eligible) {
        const points = run.points;
        const next = [points[0]];
        for (let i = 1; i < points.length - 1; i++) {
          next.push(
            cutEdge(points[i - 1], points[i], offset)[1],
            cutEdge(points[i], points[i + 1], offset)[0],
          );
        }
        next.push(points[points.length - 1]);
        run.points = next.filter(
          (point, i) => i === 0 || distanceSquared(point, next[i - 1]) !== 0,
        );
      }
    }
  } else {
    for (const run of eligible) {
      run.points = simplifyArc(
        run.points,
        simplificationTolerance(run.points, amount),
      );
    }
  }
  const result = runs.flatMap((run) => run.points);
  if (
    result.length === ring.length &&
    result.every((point, i) => point === ring[i])
  )
    return vertices;
  // Keep the original starting vertex whenever the transformation preserved it.
  const originalStart = result.indexOf(vertices[0]);
  return originalStart < 0
    ? result
    : [...result.slice(originalStart), ...result.slice(0, originalStart)];
}

function distanceSquared(a: Position, b: Position) {
  return (a.x - b.x) ** 2 + (a.y - b.y) ** 2;
}

function dedupeClosedRing(vertices: Position[]) {
  const deduped = vertices.filter(
    (vertex, index) =>
      index === 0 || distanceSquared(vertex, vertices[index - 1]) !== 0,
  );
  if (
    deduped.length > 1 &&
    distanceSquared(deduped[0], deduped[deduped.length - 1]) === 0
  ) {
    deduped.pop();
  }
  return deduped;
}

// Iterative Ramer–Douglas–Peucker avoids recursion limits on imported polygons.
function simplifyArc(points: Position[], tolerance: number): Position[] {
  const keep = new Set([0, points.length - 1]);
  const pending = [[0, points.length - 1]];
  while (pending.length) {
    const [start, end] = pending.pop()!;
    let farthest = -1;
    let maxDistance = tolerance ** 2;
    for (let i = start + 1; i < end; i++) {
      const closest = getClosestPointOnLineSegment(
        points[i],
        points[start],
        points[end],
      );
      const distance = distanceSquared(points[i], closest);
      if (distance > maxDistance) {
        maxDistance = distance;
        farthest = i;
      }
    }
    if (farthest !== -1) {
      keep.add(farthest);
      pending.push([start, farthest], [farthest, end]);
    }
  }
  return points.filter((_, index) => keep.has(index));
}
