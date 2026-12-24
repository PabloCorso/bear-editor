import polygonClipping, {
  type MultiPolygon,
  type Polygon as ClippingPolygon,
} from "polygon-clipping";
import { Clip, type Polygon, type Position } from "~/editor/elma-types";
import { isPointInPolygon } from "./polygon-helpers";
import { getPolygonBounds } from "~/editor/render/world-derived-data-cache";
import type { WorldRect } from "~/editor/render/world-geometry";

export type FillArea = Position[][][];

function asRing(polygon: Polygon): ClippingPolygon {
  return [polygon.vertices.map(({ x, y }) => [x, y])];
}
function fromClipping(area: MultiPolygon): FillArea {
  return area.map((polygon) =>
    polygon.map((ring) => ring.slice(0, -1).map(([x, y]) => ({ x, y }))),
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
): FillArea {
  const bounds = getPolygonBounds(target.vertices);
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
  const outside = polygonClipping.difference(domain, asRing(target));
  let penalty: MultiPolygon = [];
  // Enclosing outer rings are not neighbors; nested and nearby rings are.
  const neighbors = nearby.filter(
    (p) =>
      p !== target &&
      !target.vertices.every((point) => isPointInPolygon(point, p.vertices)),
  );
  for (const polygon of neighbors) {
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
