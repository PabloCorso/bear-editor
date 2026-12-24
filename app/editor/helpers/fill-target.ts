import polygonClipping, {
  type MultiPolygon,
  type Polygon as ClippingPolygon,
} from "polygon-clipping";
import { Clip, type Polygon, type Position } from "~/editor/elma-types";
import { ELMA_PIXEL_SCALE } from "~/editor/constants";
import { isPointInPolygon } from "./polygon-helpers";

export type FillStrategy = "efficient" | "smart" | "precise";
export type FillTargetMode = "polygon" | "region" | "edge";
export type FillEdge = { from: Position; to: Position };
export type FillSettings = {
  strategy?: FillStrategy;
  target?: FillTargetMode;
  edgeWidth?: number;
  protecting?: boolean;
  protectedEdges?: FillEdge[];
};
export const DEFAULT_FILL_EDGE_WIDTH = 48;
export const fillStrategies = [
  {
    value: "efficient",
    label: "Efficient",
    title: "Use fewer masks; allow overflow",
  },
  {
    value: "smart",
    label: "Smart",
    title: "Avoid visible overflow into neighboring polygons",
  },
  {
    value: "precise",
    label: "Precise",
    title: "Minimize visible overflow along every boundary",
  },
] as const;
export const fillTargetModes = [
  { value: "polygon", label: "Polygon" },
  { value: "region", label: "Region" },
  { value: "edge", label: "Edge" },
] as const;

export type FillArea = Position[][][];
export type FillTarget = {
  source: Polygon;
  area: FillArea;
  key: string;
  edge?: FillEdge;
  mode: FillTargetMode;
};

export function areaContains(area: FillArea, point: Position) {
  return area.some(
    ([outer, ...holes]) =>
      isPointInPolygon(point, outer) &&
      !holes.some((hole) => isPointInPolygon(point, hole)),
  );
}

function ringArea(ring: Position[]) {
  let area = 0;
  const origin = ring[0];
  for (let i = 1; i < ring.length - 1; i++) {
    const a = ring[i],
      b = ring[i + 1];
    area +=
      (a.x - origin.x) * (b.y - origin.y) - (a.y - origin.y) * (b.x - origin.x);
  }
  return Math.abs(area) / 2;
}
function asRing(polygon: Polygon): ClippingPolygon {
  return [polygon.vertices.map(({ x, y }) => [x, y])];
}
function toClipping(area: FillArea): MultiPolygon {
  return area.map((polygon) =>
    polygon.map((ring) => ring.map(({ x, y }) => [x, y])),
  );
}
function fromClipping(area: MultiPolygon): FillArea {
  return area.map((polygon) =>
    polygon.map((ring) => ring.slice(0, -1).map(([x, y]) => ({ x, y }))),
  );
}
export function sameFillEdge(a: FillEdge, b: FillEdge) {
  const same = (p: Position, q: Position) => p.x === q.x && p.y === q.y;
  return (
    (same(a.from, b.from) && same(a.to, b.to)) ||
    (same(a.from, b.to) && same(a.to, b.from))
  );
}
export function nearestFillEdge(
  point: Position,
  polygons: Polygon[],
  threshold: number,
) {
  let nearest:
    | { polygon: Polygon; edge: FillEdge; index: number; side: number }
    | undefined;
  let best = threshold;
  for (const polygon of polygons) {
    if (polygon.grass || polygon.vertices.length < 3) continue;
    for (let index = 0; index < polygon.vertices.length; index++) {
      const from = polygon.vertices[index],
        to = polygon.vertices[(index + 1) % polygon.vertices.length];
      const dx = to.x - from.x,
        dy = to.y - from.y;
      const length = dx * dx + dy * dy;
      if (!length) continue;
      const t = Math.max(
        0,
        Math.min(
          1,
          ((point.x - from.x) * dx + (point.y - from.y) * dy) / length,
        ),
      );
      const distance = Math.hypot(
        point.x - from.x - t * dx,
        point.y - from.y - t * dy,
      );
      if (distance > best) continue;
      best = distance;
      nearest = {
        polygon,
        edge: { from, to },
        index,
        side: dx * (point.y - from.y) - dy * (point.x - from.x) >= 0 ? 1 : -1,
      };
    }
  }
  return nearest;
}
function edgeStrip(edge: FillEdge, side: number, width: number): Position[] {
  const { from, to } = edge;
  const length = Math.hypot(to.x - from.x, to.y - from.y);
  const x = (-(to.y - from.y) / length) * width * side;
  const y = ((to.x - from.x) / length) * width * side;
  return [
    from,
    to,
    { x: to.x + x, y: to.y + y },
    { x: from.x + x, y: from.y + y },
  ];
}
export function polygonFillTarget(polygon: Polygon): FillTarget {
  return {
    source: polygon,
    area: [[polygon.vertices]],
    key: "polygon",
    mode: "polygon",
  };
}

/** Region is one connected cell of the polygon arrangement, not a new level shape. */
export function resolveFillTarget(
  point: Position,
  polygons: Polygon[],
  zoom: number,
  settings: FillSettings,
  previous?: FillTarget,
): FillTarget | null {
  const mode = settings.target ?? "polygon";
  if (mode === "edge") {
    const hit = nearestFillEdge(point, polygons, 14 / Math.max(zoom, 1e-6));
    if (!hit) return null;
    const width =
      (settings.edgeWidth ?? DEFAULT_FILL_EDGE_WIDTH) * ELMA_PIXEL_SCALE;
    const key = `edge:${hit.index}:${hit.side}:${width}`;
    if (previous?.source === hit.polygon && previous.key === key)
      return previous;
    return {
      source: hit.polygon,
      key,
      edge: hit.edge,
      mode,
      area: [[edgeStrip(hit.edge, hit.side, width)]],
    };
  }
  if (
    mode === "region" &&
    previous?.mode === "region" &&
    areaContains(previous.area, point)
  )
    return previous;
  const containing = polygons.filter(
    (p) =>
      !p.grass && p.vertices.length >= 3 && isPointInPolygon(point, p.vertices),
  );
  const source =
    containing.sort((a, b) => ringArea(a.vertices) - ringArea(b.vertices))[0] ??
    (mode === "polygon"
      ? nearestFillEdge(point, polygons, 12 / Math.max(zoom, 1e-6))?.polygon
      : undefined);
  if (!source) return null;
  if (mode === "polygon")
    return previous?.source === source && previous.mode === mode
      ? previous
      : polygonFillTarget(source);

  let region: MultiPolygon = [asRing(source)];
  const sourceBounds = boundsOf([[source.vertices]]);
  for (const polygon of polygons) {
    if (
      polygon === source ||
      polygon.grass ||
      polygon.vertices.length < 3 ||
      !overlaps(sourceBounds, boundsOf([[polygon.vertices]]))
    )
      continue;
    region = (
      containing.includes(polygon)
        ? polygonClipping.intersection
        : polygonClipping.difference
    )(region, asRing(polygon));
    if (!region.length) return null;
  }
  const area = fromClipping(region).find((part) => areaContains([part], point));
  return area ? { source, area: [area], key: "region", mode } : null;
}

function boundsOf(area: FillArea) {
  const points = area.flat(2);
  return points.reduce(
    (bounds, p) => ({
      minX: Math.min(bounds.minX, p.x),
      minY: Math.min(bounds.minY, p.y),
      maxX: Math.max(bounds.maxX, p.x),
      maxY: Math.max(bounds.maxY, p.y),
    }),
    { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity },
  );
}
function overlaps(
  a: ReturnType<typeof boundsOf>,
  b: ReturnType<typeof boundsOf>,
) {
  return (
    a.minX < b.maxX && a.maxX > b.minX && a.minY < b.maxY && a.maxY > b.minY
  );
}

/** Potentially visible spill in the reachable area, plus explicitly protected edges. */
export function buildFillPenalty(
  target: FillTarget,
  polygons: Polygon[],
  clip: Clip,
  strategy: FillStrategy,
  protectedEdges: FillEdge[],
  padding: number,
): FillArea {
  if (strategy === "efficient" && !protectedEdges.length) return [];
  const bounds = boundsOf(target.area);
  const expanded = {
    minX: bounds.minX - padding,
    minY: bounds.minY - padding,
    maxX: bounds.maxX + padding,
    maxY: bounds.maxY + padding,
  };
  const domain: ClippingPolygon = [
    [
      [expanded.minX, expanded.minY],
      [expanded.maxX, expanded.minY],
      [expanded.maxX, expanded.maxY],
      [expanded.minX, expanded.maxY],
    ],
  ];
  const nearby = polygons.filter(
    (p) =>
      !p.grass &&
      p.vertices.length >= 3 &&
      overlaps(expanded, boundsOf([[p.vertices]])),
  );
  const targetShape = toClipping(target.area);
  const outside = polygonClipping.difference(domain, targetShape);
  let penalty: MultiPolygon = [];
  if (
    strategy === "precise" ||
    (strategy === "smart" && target.mode === "edge")
  ) {
    penalty = outside;
  } else if (strategy === "smart") {
    // Enclosing outer rings are not neighbors; holes and overlapping or nearby rings are.
    const neighbors = nearby.filter(
      (p) =>
        p !== target.source &&
        !target.source.vertices.every((point) =>
          isPointInPolygon(point, p.vertices),
        ),
    );
    for (const polygon of neighbors) {
      const spill = polygonClipping.intersection(outside, asRing(polygon));
      if (spill.length) penalty = polygonClipping.union(penalty, spill);
    }
  }
  for (const edge of protectedEdges) {
    const { from, to } = edge;
    const length = Math.hypot(to.x - from.x, to.y - from.y);
    if (!length) continue;
    const midpoint = { x: (from.x + to.x) / 2, y: (from.y + to.y) / 2 };
    const normal = {
      x: -(to.y - from.y) / length,
      y: (to.x - from.x) / length,
    };
    const epsilon = ELMA_PIXEL_SCALE / 10;
    const left = areaContains(target.area, {
      x: midpoint.x + epsilon * normal.x,
      y: midpoint.y + epsilon * normal.y,
    });
    const right = areaContains(target.area, {
      x: midpoint.x - epsilon * normal.x,
      y: midpoint.y - epsilon * normal.y,
    });
    if (left === right) continue;
    const strip = edgeStrip(edge, left ? -1 : 1, padding);
    const protectedShape: ClippingPolygon = [strip.map(({ x, y }) => [x, y])];
    const protectedArea = polygonClipping.intersection(outside, protectedShape);
    if (protectedArea.length)
      penalty = polygonClipping.union(penalty, protectedArea);
  }
  if (clip !== Clip.Unclipped && penalty.length) {
    // Elma ground is even parity; sky is odd parity. Clipping hides spill across opposing regions.
    let sky: MultiPolygon = [];
    for (const polygon of nearby) {
      const piece = polygonClipping.intersection(domain, asRing(polygon));
      if (piece.length) sky = polygonClipping.xor(sky, piece);
    }
    penalty =
      clip === Clip.Sky
        ? polygonClipping.intersection(penalty, sky)
        : polygonClipping.difference(penalty, sky);
  }
  return fromClipping(penalty);
}
