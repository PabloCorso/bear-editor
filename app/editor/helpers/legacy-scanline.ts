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
  const x =
    (Math.floor(start.x * LEGACY_SCANLINE_SCALE) + 0.5) / LEGACY_SCANLINE_SCALE;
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
type Crossing = { x: number; ground: boolean };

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
  const crossings: Crossing[] = [];
  for (const polygon of polygons) {
    const vertices = polygon.vertices;
    for (let index = 0; index < vertices.length; index++) {
      const a = vertices[index];
      const b = vertices[(index + 1) % vertices.length];
      if (
        Math.abs(b.y - a.y) * scale < 0.001 ||
        y < Math.min(a.y, b.y) ||
        y >= Math.max(a.y, b.y)
      )
        continue;
      const x = a.x + ((b.x - a.x) * (y - a.y)) / (b.y - a.y);
      crossings.push({ x: Math.floor(x * scale), ground: b.y > a.y });
    }
  }
  crossings.sort((a, b) => a.x - b.x);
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
