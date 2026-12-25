import polygonClipping, {
  type MultiPolygon,
  type Polygon as ClippingPolygon,
} from "polygon-clipping";
import { Clip, type Polygon, type Position } from "~/editor/elma-types";
import { isPointInPolygon } from "./polygon-helpers";
import { getPolygonBounds } from "~/editor/render/world-derived-data-cache";
import { polygonArea } from "./texture-fill";
import type { FillSpill } from "./fill-spill";
import type { WorldRect } from "~/editor/render/world-geometry";

export type FillArea = Position[][][];
export type FillRegion = { source: Polygon; area: FillArea; clip: Clip };

export function areaContains(area: FillArea, point: Position) {
  return area.some(
    ([outer, ...holes]) =>
      isPointInPolygon(point, outer) &&
      !holes.some((hole) => isPointInPolygon(point, hole)),
  );
}

function toClipping(area: FillArea): MultiPolygon {
  return area.map((polygon) =>
    polygon.map((ring) => ring.map(({ x, y }) => [x, y])),
  );
}

/** The bounded connected cell of the terrain under the pointer. */
export function resolveFillRegion(
  point: Position,
  polygons: Polygon[],
  previous?: FillRegion,
): FillRegion | null {
  if (previous && areaContains(previous.area, point)) return previous;
  const candidates = polygons.filter((p) => !p.grass && p.vertices.length >= 3);
  const containing = candidates.filter((p) =>
    isPointInPolygon(point, p.vertices),
  );
  if (!containing.length) return null;
  const source = containing.reduce((a, b) =>
    polygonArea(a.vertices) <= polygonArea(b.vertices) ? a : b,
  );
  const bounds = getPolygonBounds(source.vertices);
  let region: MultiPolygon = [asRing(source)];
  for (const p of candidates) {
    if (p === source || !overlaps(bounds, getPolygonBounds(p.vertices)))
      continue;
    region = containing.includes(p)
      ? polygonClipping.intersection(region, asRing(p))
      : polygonClipping.difference(region, asRing(p));
    if (!region.length) return null;
  }
  const area = fromClipping(region).find((part) => areaContains([part], point));
  return area
    ? {
        source,
        area: [area],
        clip: containing.length % 2 === 0 ? Clip.Ground : Clip.Sky,
      }
    : null;
}

type SelectedVertex = { polygon: Polygon; vertex: Position };

export type SelectionFillRegion = FillRegion & { protectBoundary: boolean };

type SelectionFillTarget = { source: Polygon; partial: boolean };

/** Whole polygons can be filled together; a custom outline uses one polygon. */
export function getSelectionFillTargets(
  selection: SelectedVertex[],
  polygons: Polygon[],
): SelectionFillTarget[] {
  const groups = new Map<Polygon, Set<Position>>();
  const available = new Set(polygons);
  for (const { polygon, vertex } of selection) {
    if (polygon.grass) continue;
    if (!available.has(polygon) || !polygon.vertices.includes(vertex))
      return [];
    let vertices = groups.get(polygon);
    if (!vertices) groups.set(polygon, (vertices = new Set()));
    vertices.add(vertex);
  }
  const targets: SelectionFillTarget[] = [];
  for (const [polygon, selected] of groups) {
    if (selected.size < 3) return [];
    const partial = selected.size < polygon.vertices.length;
    if (partial && groups.size > 1) return [];
    targets.push({
      source: partial
        ? {
            grass: false,
            vertices: polygon.vertices.filter((vertex) => selected.has(vertex)),
          }
        : polygon,
      partial,
    });
  }
  return targets;
}

/** Fill the polygon's own terrain region, excluding its nested polygons.
 * Containment depth, not winding or relative area, determines clipping. */
function resolveWholePolygonFillRegion(
  source: Polygon,
  polygons: Polygon[],
): SelectionFillRegion | null {
  if (polygonArea(source.vertices) <= 1e-12) return null;
  const shape = asRing(source);
  const bounds = getPolygonBounds(source.vertices);
  let area: MultiPolygon = [shape];
  let depth = 0;
  for (const polygon of polygons) {
    if (polygon === source || polygon.grass || polygon.vertices.length < 3)
      continue;
    const otherBounds = getPolygonBounds(polygon.vertices);
    if (!overlaps(bounds, otherBounds)) continue;
    const ring = asRing(polygon);
    const encloses =
      otherBounds.minX <= bounds.minX &&
      otherBounds.minY <= bounds.minY &&
      otherBounds.maxX >= bounds.maxX &&
      otherBounds.maxY >= bounds.maxY &&
      polygonClipping.difference(shape, ring).length === 0;
    if (encloses) {
      depth++;
    } else {
      area = polygonClipping.difference(area, ring);
      if (!area.length) return null;
    }
  }
  return {
    source,
    area: fromClipping(area),
    clip: depth % 2 === 0 ? Clip.Sky : Clip.Ground,
    protectBoundary: false,
  };
}

export function resolveSelectionFillRegions(
  selection: SelectedVertex[],
  polygons: Polygon[],
): SelectionFillRegion[] {
  const targets = getSelectionFillTargets(selection, polygons);
  const regions: SelectionFillRegion[] = [];
  for (const { source, partial } of targets) {
    const region = partial
      ? resolvePartialFillRegion(source, polygons)
      : resolveWholePolygonFillRegion(source, polygons);
    if (!region) return [];
    regions.push(region);
  }
  return regions;
}

function fillAreaSize(area: FillArea) {
  return area.reduce(
    (total, [outer, ...holes]) =>
      total +
      polygonArea(outer) -
      holes.reduce((sum, hole) => sum + polygonArea(hole), 0),
    0,
  );
}

/** Close the selection without adding any terrain. Infer clipping from the
 * dominant terrain inside the outline (including concave cave entrances). */
function resolvePartialFillRegion(
  source: Polygon,
  polygons: Polygon[],
): SelectionFillRegion | null {
  if (polygonArea(source.vertices) <= 1e-12) return null;
  const shape = asRing(source);
  const bounds = getPolygonBounds(source.vertices);
  let sky: MultiPolygon = [];
  for (const polygon of polygons) {
    if (
      polygon.grass ||
      polygon.vertices.length < 3 ||
      !overlaps(bounds, getPolygonBounds(polygon.vertices))
    )
      continue;
    const piece = polygonClipping.intersection(shape, asRing(polygon));
    if (piece.length) sky = polygonClipping.xor(sky, piece);
  }
  const skyArea = fromClipping(sky);
  const groundArea = fromClipping(polygonClipping.difference(shape, sky));
  const clip =
    fillAreaSize(skyArea) >= fillAreaSize(groundArea) ? Clip.Sky : Clip.Ground;
  const area = clip === Clip.Sky ? skyArea : groundArea;
  return area.length ? { source, area, clip, protectBoundary: true } : null;
}

function asRing(polygon: Polygon): ClippingPolygon {
  return [polygon.vertices.map(({ x, y }) => [x, y])];
}
function fromClipping(area: MultiPolygon): FillArea {
  return area.map((polygon) =>
    polygon.map((ring) => {
      // The source ring may still be open when there were no boolean operations.
      // Only remove the closing point when it is a duplicate of the first.
      const first = ring[0];
      const last = ring[ring.length - 1];
      const closed =
        first && last && first[0] === last[0] && first[1] === last[1];
      return (closed ? ring.slice(0, -1) : ring).map(([x, y]) => ({ x, y }));
    }),
  );
}
function overlaps(a: WorldRect, b: WorldRect) {
  return (
    a.minX < b.maxX && a.maxX > b.minX && a.minY < b.maxY && a.maxY > b.minY
  );
}

/** An artificial edge may use a low-spill fallback only when no other
 * terrain polygon is within reach of any possible mask placement. */
export function hasIsolatedFillBoundary(
  target: Polygon,
  polygons: Polygon[],
  padding: number,
  area: FillArea = [[target.vertices]],
) {
  const bounds = getPolygonBounds(area.flat(2));
  const expanded = {
    minX: bounds.minX - padding,
    minY: bounds.minY - padding,
    maxX: bounds.maxX + padding,
    maxY: bounds.maxY + padding,
  };
  const nearby = polygons.filter(
    (p) =>
      !p.grass &&
      p.vertices.length >= 3 &&
      overlaps(expanded, getPolygonBounds(p.vertices)),
  );
  return (
    nearby.length === 1 &&
    target.vertices.every((vertex) => nearby[0].vertices.includes(vertex))
  );
}

/** Protect visible terrain outside the chosen fill area according to the spill policy. */
export function buildFillPenalty(
  target: Polygon,
  polygons: Polygon[],
  clip: Clip,
  padding: number,
  area: FillArea = [[target.vertices]],
  spill: FillSpill = "none",
): FillArea {
  // An explicit empty penalty retains adaptive placement and pruning.
  if (spill === "both") return [];
  const bounds = getPolygonBounds(area.flat(2));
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
      overlaps(expanded, getPolygonBounds(p.vertices)),
  );
  const outside = polygonClipping.difference(domain, toClipping(area));
  if (clip === Clip.Unclipped) return fromClipping(protectedArea(outside));

  // Clipping is a global terrain parity test, not a per-polygon mask.
  // Enclosing sky regions and the unbounded ground can be visible too.
  // Only overflow hidden by the actual clip mode is harmless.
  let sky: MultiPolygon = [];
  for (const polygon of nearby) {
    const piece = polygonClipping.intersection(domain, asRing(polygon));
    if (piece.length) sky = polygonClipping.xor(sky, piece);
  }
  return fromClipping(
    protectedArea(
      clip === Clip.Sky
        ? polygonClipping.intersection(outside, sky)
        : polygonClipping.difference(outside, sky),
    ),
  );

  function protectedArea(visible: MultiPolygon) {
    if (spill === "none" || !visible.length) return visible;
    // The outer rings distinguish enclosed holes from the surrounding world.
    // Do not expand the target itself or paint every nested polygon.
    const shells = toClipping(area.map(([outer]) => [outer]));
    return spill === "inside"
      ? polygonClipping.difference(visible, shells)
      : polygonClipping.intersection(visible, shells);
  }
}
