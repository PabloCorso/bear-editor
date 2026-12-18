import clipping, {
  type MultiPolygon,
  type Polygon as ClipPolygon,
  type Ring,
} from "polygon-clipping";
import { Clip, type Polygon, type Position } from "~/editor/elma-types";
import { getPolygonBounds } from "~/editor/render/world-derived-data-cache";
import type { WorldRect } from "~/editor/render/world-geometry";
import { clipToRect, polygonArea as getArea } from "./texture-fill";

export type ColorFillQuality = "edge" | "compact";
const EPSILON = 1e-8;

function outline(vertices: Position[]): ClipPolygon {
  const ring: Ring = vertices.map(({ x, y }) => [x, y]);
  return [[...ring, ring[0]]];
}

function rectangle({ minX, minY, maxX, maxY }: WorldRect): ClipPolygon {
  return outline([
    { x: minX, y: minY },
    { x: maxX, y: minY },
    { x: maxX, y: maxY },
    { x: minX, y: maxY },
  ]);
}

function prepareArea(shape: MultiPolygon) {
  return shape.map((polygon) =>
    polygon.map((ring) => {
      const vertices = ring.slice(0, -1).map(([x, y]) => ({ x, y }));
      return { vertices, bounds: getPolygonBounds(vertices) };
    }),
  );
}

function areaInRect(shape: ReturnType<typeof prepareArea>, rect: WorldRect) {
  return shape.reduce(
    (total, polygon) =>
      total +
      polygon.reduce((area, { vertices, bounds }, index) => {
        if (!overlaps(bounds, rect)) return area;
        return (
          area + (index === 0 ? 1 : -1) * getArea(clipToRect(vertices, rect))
        );
      }, 0),
    0,
  );
}

function overlaps(a: WorldRect, b: WorldRect) {
  return (
    a.minX < b.maxX && a.maxX > b.minX && a.minY < b.maxY && a.maxY > b.minY
  );
}

export function planColorFill(
  vertices: Position[],
  polygons: Polygon[],
  width: number,
  height: number,
  clip: Clip,
  quality: ColorFillQuality,
  budget: number,
  preferredEdge?: number,
): { positions: Position[]; error?: string } {
  if (vertices.length < 3 || getArea(vertices) <= EPSILON)
    return { positions: [], error: "This region has no area to fill." };
  const bounds = getPolygonBounds(vertices);
  const columns = Math.ceil((bounds.maxX - bounds.minX) / width) + 1;
  const rows = Math.ceil((bounds.maxY - bounds.minY) / height) + 1;
  if (columns * rows > 8000)
    return { positions: [], error: "This region is too large to preview." };

  const envelope = {
    minX: bounds.minX - width,
    maxX: bounds.maxX + width,
    minY: bounds.minY - height,
    maxY: bounds.maxY + height,
  };
  const region = outline(vertices);
  const surface = rectangle(envelope);
  let visible: MultiPolygon | null = null;
  let target: MultiPolygon;
  let priorityVisible: ReturnType<typeof prepareArea> | null = null;
  let priorityTarget: ReturnType<typeof prepareArea> | null = null;
  try {
    target = clipping.intersection(region);
    if (clip !== Clip.Unclipped) {
      const localPolygons = polygons.filter(
        (polygon) =>
          !polygon.grass &&
          polygon.vertices.length >= 3 &&
          overlaps(getPolygonBounds(polygon.vertices), envelope),
      );
      const [first, ...rest] = localPolygons.map(({ vertices }) =>
        clipping.intersection(surface, outline(vertices)),
      );
      const sky = first ? clipping.xor(first, ...rest) : [];
      visible = clip === Clip.Sky ? sky : clipping.difference(surface, sky);
      target = clipping.intersection(target, visible);
    }
    const band =
      preferredEdge === undefined
        ? null
        : edgeBand(vertices, preferredEdge, Math.min(width, height) / 2);
    if (band) {
      priorityVisible = prepareArea(
        visible ? clipping.intersection(visible, band) : [band],
      );
      priorityTarget = prepareArea(clipping.intersection(target, band));
    }
  } catch {
    return {
      positions: [],
      error: "Could not resolve clipping for this region.",
    };
  }

  const targetArea = prepareArea(target);
  const visibleArea = visible && prepareArea(visible);
  if (!targetArea.length)
    return {
      positions: [],
      error: "This region is outside the selected clipping area.",
    };

  const tileArea = width * height;
  let best: { positions: Position[]; score: number } | undefined;
  for (const shiftY of [0, 1 / 3, 2 / 3]) {
    for (const shiftX of [0, 1 / 3, 2 / 3]) {
      const tiles: {
        position: Position;
        covered: number;
        exposed: number;
        spill: number;
        edgeCovered: number;
        edgeSpill: number;
      }[] = [];
      for (let row = 0; row < rows; row++) {
        const y = bounds.minY + (row - shiftY) * height;
        for (let col = 0; col < columns; col++) {
          const x = bounds.minX + (col - shiftX) * width;
          const tile = { minX: x, minY: y, maxX: x + width, maxY: y + height };
          const covered = areaInRect(targetArea, tile);
          if (covered <= EPSILON) continue;
          const exposed = visibleArea
            ? areaInRect(visibleArea, tile)
            : tileArea;
          const edgeCovered = priorityTarget
            ? areaInRect(priorityTarget, tile)
            : 0;
          const edgeSpill = priorityVisible
            ? Math.max(0, areaInRect(priorityVisible, tile) - edgeCovered)
            : 0;
          tiles.push({
            position: { x, y },
            covered,
            exposed,
            edgeCovered,
            edgeSpill,
            spill: Math.max(0, exposed - covered),
          });
        }
      }
      // Within one grid the tiles don't overlap. Ignore a tile when the sprite
      // would mostly paint outside the target, unless Elma clips away the spill.
      for (const coverage of quality === "edge"
        ? [0, 0.14, 0.3]
        : [0, 0.25, 0.5]) {
        const positions: Position[] = [];
        let score = 0;
        for (const tile of tiles) {
          if (tile.spill > EPSILON && tile.covered < coverage * tile.exposed) {
            score += (3 * (tile.covered + 3 * tile.edgeCovered)) / tileArea;
            continue;
          }
          positions.push(tile.position);
          score +=
            (tile.spill + 3 * tile.edgeSpill) / tileArea +
            (quality === "compact" ? 0.3 : 0.015);
        }
        if (
          positions.length &&
          positions.length <= budget &&
          (!best || score < best.score)
        )
          best = { positions, score };
      }
    }
  }
  return (
    best ?? {
      positions: [],
      error: "This fill exceeds the level picture limit.",
    }
  );
}

function edgeBand(vertices: Position[], index: number, radius: number) {
  const a = vertices[index];
  const b = vertices[(index + 1) % vertices.length];
  const length = Math.hypot(b.x - a.x, b.y - a.y);
  if (!length) return null;
  const dx = ((a.y - b.y) / length) * radius;
  const dy = ((b.x - a.x) / length) * radius;
  return outline([
    { x: a.x + dx, y: a.y + dy },
    { x: b.x + dx, y: b.y + dy },
    { x: b.x - dx, y: b.y - dy },
    { x: a.x - dx, y: a.y - dy },
  ]);
}
