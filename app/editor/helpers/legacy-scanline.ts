import { ELMA_PIXELS_PER_WORLD_UNIT } from "../constants";
import type { Polygon, Position } from "../elma-types";
import {
  correctPolygonWinding,
  isPointInPolygon,
  isWorldPointInGroundRegion,
} from "./polygon-helpers";
import { validateLevelTopology } from "./level-topology";

export const LEGACY_SCANLINE_SCALE = ELMA_PIXELS_PER_WORLD_UNIT;
const SEAM_GAP = 0.0002;
const WALL_WIDTH = 0.1;

/** Two ground islands; the right edge of each is serialized first. */
export function createHiddenPassage(
  start: Position,
  end: Position,
  polygons: Polygon[],
  playScale = LEGACY_SCANLINE_SCALE,
): Polygon[] | null {
  const top = Math.min(start.y, end.y);
  const bottom = Math.max(start.y, end.y);
  if (
    !Number.isFinite(start.x) ||
    !Number.isFinite(top) ||
    !Number.isFinite(bottom) ||
    bottom - top < 0.05
  )
    return null;
  // Center the three closely spaced edges within one Classic pixel.
  const center =
    (Math.floor(start.x * LEGACY_SCANLINE_SCALE) + 0.5) / LEGACY_SCANLINE_SCALE;
  const fitsPixel = (x: number, scale: number) =>
    Math.floor(x * scale) === Math.floor((x + 2 * SEAM_GAP) * scale) &&
    Math.floor((x - WALL_WIDTH) * scale) < Math.floor(x * scale);
  // Prefer the center but avoid a pixel boundary at the current play zoom.
  const x = [0, -1, 1, -2, 2, -4, 4, -8, 8, -16, 16, -32, 32]
    .map((step) => center + step * SEAM_GAP)
    .find(
      (candidate) =>
        fitsPixel(candidate, LEGACY_SCANLINE_SCALE) &&
        fitsPixel(candidate, playScale),
    );
  if (x === undefined) return null;
  const rectangle = (left: number, right: number): Polygon => ({
    grass: false,
    vertices: [
      { x: right, y: bottom },
      { x: right, y: top },
      { x: left, y: top },
      { x: left, y: bottom },
    ],
  });
  const islands = [
    rectangle(x - WALL_WIDTH, x),
    rectangle(x + SEAM_GAP, x + 2 * SEAM_GAP),
  ];
  if (
    islands.some((island) =>
      island.vertices.some((vertex) =>
        isWorldPointInGroundRegion(vertex, polygons),
      ),
    )
  )
    return null;
  if (
    polygons.some(
      (polygon) =>
        !polygon.grass &&
        polygon.vertices.some((vertex) =>
          islands.some((island) => isPointInPolygon(vertex, island.vertices)),
        ),
    )
  )
    return null;
  const combined = [...polygons, ...islands];
  const result = validateLevelTopology({ polygons: combined });
  if (
    result.intersectionScanIncomplete ||
    result.issues.some((issue) =>
      [
        "polygon-intersection",
        "self-intersection",
        "duplicate-vertex",
        "nearby-vertex",
        "bounds",
        "limit",
      ].includes(issue.type),
    )
  )
    return null;
  return islands;
}

export type ScanlineDifference = { from: number; to: number; ground: boolean };
type Crossing = { x: number; ground: boolean; order: number };
type ScanlineEdge = {
  a: Position;
  b: Position;
  first: number;
  last: number;
  order: number;
};

function scanlineEdges(
  polygons: readonly { vertices: Position[] }[],
  scale: number,
) {
  const edges: ScanlineEdge[] = [];
  for (const { vertices } of polygons) {
    for (let index = 0; index < vertices.length; index++) {
      const a = vertices[index];
      const b = vertices[(index + 1) % vertices.length];
      if (Math.abs(b.y - a.y) * scale < 0.001) continue;
      edges.push({
        a,
        b,
        first: Math.ceil(Math.min(a.y, b.y) * scale),
        last: Math.ceil(Math.max(a.y, b.y) * scale),
        order: edges.length,
      });
    }
  }
  return edges;
}

function crossingAt(
  { a, b, order }: ScanlineEdge,
  y: number,
  scale: number,
): Crossing {
  const x = a.x + ((b.x - a.x) * (y - a.y)) / (b.y - a.y);
  return { x: Math.floor(x * scale), ground: b.y > a.y, order };
}

/** Snapshot the actual export winding, without changing the document. */
export function getLegacyScanlinePolygons(polygons: Polygon[]) {
  return polygons
    .filter((polygon) => !polygon.grass)
    .map((polygon) => correctPolygonWinding(polygon, polygons));
}

/**
 * Diagnostic model of the main-view scanline tie behavior at 48 px/unit.
 * Editor y is opposite to the Classic canvas y. Sample exactly on a Classic row.
 * Compare directed chunk merging with ordinary parity at the same raster crossings;
 * this isolates the ordering discrepancy from ordinary pixel rounding.
 */
export function getLegacyScanlineDifferences(
  polygons: Polygon[],
  y: number,
  scale = LEGACY_SCANLINE_SCALE,
): ScanlineDifference[] {
  const crossings = scanlineEdges(polygons, scale)
    .filter(({ a, b }) => y >= Math.min(a.y, b.y) && y < Math.max(a.y, b.y))
    .map((edge) => crossingAt(edge, y, scale));
  return scanlineDifferences(crossings, scale);
}

function scanlineDifferences(
  crossings: Crossing[],
  scale: number,
): ScanlineDifference[] {
  crossings.sort((a, b) => a.x - b.x || a.order - b.order);
  let legacyGround = true;
  let parityGround = true;
  const differences: ScanlineDifference[] = [];
  for (let index = 0; index < crossings.length; ) {
    const x = crossings[index].x;
    let end = index + 1;
    while (end < crossings.length && crossings[end].x === x) end++;
    // Adjacent identical events collapse to one; opposite events cancel.
    // A group reduces independently of the other x coordinates.
    let survivor: boolean | undefined;
    for (let i = index; i < end; i++) {
      const ground = crossings[i].ground;
      survivor =
        survivor === undefined
          ? ground
          : survivor === ground
            ? survivor
            : undefined;
    }
    if (survivor !== undefined) legacyGround = survivor;
    if ((end - index) % 2) parityGround = !parityGround;
    if (legacyGround !== parityGround) {
      differences.push({
        from: x / scale,
        to: end < crossings.length ? crossings[end].x / scale : Infinity,
        ground: legacyGround,
      });
    }
    index = end;
  }
  return differences;
}

export type LegacyScanlineRect = ScanlineDifference & {
  minY: number;
  maxY: number;
};

/** Merge equal spans on consecutive raster rows. Only discrepancies are drawn;
 * all ordinary geometry continues to use the normal polygon stencil. */
export function buildLegacyScanlineRects(
  polygons: readonly { vertices: Position[] }[],
  scale = LEGACY_SCANLINE_SCALE,
): LegacyScanlineRect[] {
  if (!Number.isFinite(scale) || scale <= 0) return [];
  const edges = scanlineEdges(polygons, scale)
    .filter((edge) => edge.first < edge.last)
    .sort((a, b) => a.first - b.first);
  if (
    edges.some(
      ({ first, last }) =>
        !Number.isFinite(first) ||
        !Number.isFinite(last) ||
        last - first > 100000,
    )
  )
    return [];
  const rects: LegacyScanlineRect[] = [];
  let previous = new Map<string, LegacyScanlineRect>();
  let active: ScanlineEdge[] = [];
  let next = 0;
  let row = edges[0]?.first ?? 0;
  let work = 0;
  while (next < edges.length || active.length) {
    active = active.filter((edge) => edge.last > row);
    if (!active.length && next < edges.length && edges[next].first > row) {
      row = edges[next].first;
      previous.clear();
    }
    while (next < edges.length && edges[next].first <= row)
      active.push(edges[next++]);
    if (!active.length) break;
    // Bound synchronous work on malformed or exceptionally complex levels.
    work += active.length;
    if (work > 12_000_000) return [];
    const spans = scanlineDifferences(
      active.map((edge) => crossingAt(edge, row / scale, scale)),
      scale,
    );
    const current = new Map<string, LegacyScanlineRect>();
    for (const span of spans) {
      const key = `${span.from}:${span.to}:${span.ground}`;
      const existing = previous.get(key);
      const maxY = (row + 0.5) / scale;
      if (existing) {
        existing.maxY = maxY;
        current.set(key, existing);
      } else {
        const rect = {
          ...span,
          from: span.from + 0.5 / scale,
          to: span.to + 0.5 / scale,
          minY: (row - 0.5) / scale,
          maxY,
        };
        rects.push(rect);
        current.set(key, rect);
      }
    }
    previous = current;
    row++;
  }
  return rects;
}

const editorRects = new WeakMap<Polygon[], LegacyScanlineRect[]>();
export function getEditorLegacyScanlineRects(polygons: Polygon[]) {
  let rects = editorRects.get(polygons);
  if (!rects) {
    rects = buildLegacyScanlineRects(getLegacyScanlinePolygons(polygons));
    editorRects.set(polygons, rects);
  }
  return rects;
}
