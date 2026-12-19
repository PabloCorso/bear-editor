import polygonClipping, {
  type MultiPolygon,
  type Polygon as ClippingPolygon,
} from "polygon-clipping";
import { Clip, type Polygon, type Position } from "~/editor/elma-types";
import { isPointInPolygon } from "./polygon-helpers";
import { getPolygonBounds } from "~/editor/render/world-derived-data-cache";
import { polygonArea } from "./texture-fill";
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

/** Only partial, single-polygon selections define an unambiguous custom outline. */
export function getVertexFillPolygon(
  selection: SelectedVertex[],
  polygons: Polygon[],
): Polygon | null {
  const source = selection[0]?.polygon;
  if (!source || source.grass || !polygons.includes(source)) return null;
  if (
    selection.some(
      ({ polygon, vertex }) =>
        polygon !== source || !source.vertices.includes(vertex),
    )
  )
    return null;
  const selected = new Set(selection.map(({ vertex }) => vertex));
  if (selected.size < 3 || selected.size >= source.vertices.length) return null;
  return {
    grass: false,
    vertices: source.vertices.filter((vertex) => selected.has(vertex)),
  };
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
export function resolveVertexFillRegion(
  selection: SelectedVertex[],
  polygons: Polygon[],
): FillRegion | null {
  const source = getVertexFillPolygon(selection, polygons);
  if (!source || polygonArea(source.vertices) <= 1e-12) return null;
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
  return area.length ? { source, area, clip } : null;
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

/** Smart fill prioritizes visible spill into nearby polygons instead of every boundary. */
export function buildFillPenalty(
  target: Polygon,
  polygons: Polygon[],
  clip: Clip,
  padding: number,
  area: FillArea = [[target.vertices]],
  protectBoundary = false,
): FillArea {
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
  let penalty: MultiPolygon = protectBoundary ? outside : [];
  // Enclosing outer rings are not neighbors; nested and nearby rings are.
  const neighbors = nearby.filter(
    (p) =>
      p !== target &&
      !target.vertices.every((point) => isPointInPolygon(point, p.vertices)),
  );
  for (const polygon of protectBoundary ? [] : neighbors) {
    const spill = polygonClipping.intersection(outside, asRing(polygon));
    if (spill.length) penalty = polygonClipping.union(penalty, spill);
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
