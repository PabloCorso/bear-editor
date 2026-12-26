import polygonClipping, {
  type MultiPolygon,
  type Polygon as ClippingPolygon,
} from "polygon-clipping";
import { ELMA_PIXEL_SCALE as PIXEL } from "~/editor/constants";
import { Clip, type Polygon } from "~/editor/elma-types";
import { getPolygonBounds } from "~/editor/render/world-derived-data-cache";
import {
  defaultAutoGrassOptions,
  generateAutoGrassPolygons,
  type AutoGrassOptions,
} from "./auto-grass";
import { getGrassEdgeIndices } from "~/editor/render/world-geometry";
import { getSimpleGrassFillQuads } from "~/editor/render/webgl-geometry";
import { buildFillPenalty, type FillArea } from "./smart-fill";
import {
  compactGrassFill,
  generateTextureFill,
  generateTextureFillOnFineGrid,
  measureProtectedSpill,
  hasNoProtectedSpill,
  polygonArea,
  type FillMask,
  type FillPlacement,
  type TextureFillResult,
} from "./texture-fill";
import { EOL_LEVEL_LIMITS } from "./level-limits";

export type ArtworkGrassRegion = {
  area: FillArea;
  allowance: FillArea;
};
const EPSILON = 1e-9;

function toArea(shape: MultiPolygon): FillArea {
  return shape.map((polygon) =>
    polygon.map((ring) => {
      const first = ring[0],
        last = ring[ring.length - 1];
      const open =
        first[0] === last[0] && first[1] === last[1] ? ring.slice(0, -1) : ring;
      return open.map(([x, y]) => ({ x, y }));
    }),
  );
}

/** Start from the simple grass renderer footprint, using AutoGrass's
 * surface detection and corner joins. The temporary polygons are never committed. */
export function resolveArtworkGrass(
  target: Polygon,
  polygons: Polygon[],
  options: AutoGrassOptions = defaultAutoGrassOptions,
): ArtworkGrassRegion | null {
  if (
    !Number.isFinite(options.depth) ||
    options.depth <= 0 ||
    !Number.isFinite(options.endInset) ||
    options.endInset < 0
  )
    return null;
  const { depth } = options;
  const grass = generateAutoGrassPolygons({
    polygons,
    sourcePolygons: [target],
    options,
  });
  const quads = grass.flatMap((polygon) =>
    getSimpleGrassFillQuads({
      vertices: polygon.vertices,
      grassEdgeIndices: getGrassEdgeIndices(polygon.vertices),
      // Fix at game pixel scale so zoom does not alter exported artwork.
      zoom: 1 / PIXEL,
      depth,
    }).map(([from, to, innerTo, innerFrom]) => {
      // Native grass sprites have a fixed height. Artwork can use taller
      // bands: extend the footprint to the surface when the requested normal
      // depth exceeds the sprite height (including on slopes).
      const dx = Math.abs(to.x - from.x);
      if (dx <= EPSILON) return [from, to, innerTo, innerFrom] as const;
      const verticalDepth = (depth * Math.hypot(dx, to.y - from.y)) / dx;
      const height = Math.max(from.y - innerFrom.y, verticalDepth + PIXEL);
      return [
        from,
        to,
        { x: to.x, y: to.y - height },
        { x: from.x, y: from.y - height },
      ] as const;
    }),
  );
  const strips: ClippingPolygon[] = quads.map((quad) => [
    quad.map(({ x, y }) => [x, y]),
  ]);
  if (!strips.length) return null;
  const raw = polygonClipping.union(strips[0], ...strips.slice(1));
  let sky: MultiPolygon = [];
  for (const polygon of polygons) {
    if (polygon.grass || polygon.vertices.length < 3) continue;
    const ring: ClippingPolygon = [polygon.vertices.map(({ x, y }) => [x, y])];
    const piece = polygonClipping.intersection(raw, ring);
    if (piece.length) sky = polygonClipping.xor(sky, piece);
  }
  // Native grass uses the ground stencil. Clip out sky with identical parity.
  const nativeArea = polygonClipping.difference(raw, sky);
  const area = toArea(nativeArea);
  if (!area.length) return null;
  // Allow a two-game-pixel fringe only for mask selection. The target and
  // outline remain the unpadded grass geometry.
  const fringe = 2 * PIXEL;
  const padded: ClippingPolygon[] = quads.map(
    ([from, to, innerTo, innerFrom]) => {
      const [a, b, upperA, upperB] =
        from.x <= to.x
          ? [from, to, innerFrom, innerTo]
          : [to, from, innerTo, innerFrom];
      const slope = (b.y - a.y) / (b.x - a.x);
      const shift = Number.isFinite(slope) ? slope * fringe : 0;
      return [
        [
          [a.x - fringe, a.y - shift + fringe],
          [b.x + fringe, b.y + shift + fringe],
          [b.x + fringe, upperB.y + shift - fringe],
          [a.x - fringe, upperA.y - shift - fringe],
        ],
      ];
    },
  );
  return {
    area,
    allowance: toArea(polygonClipping.union(padded[0], ...padded.slice(1))),
  };
}

/** Rectangular runs have an exact horizontal cover; try single-mask tilings
 * widest first, with the bottom of the opaque core aligned to the band.
 * Reject any candidate which would visibly paint beyond the allowed fringe. */
function flatPlacements(
  area: FillArea,
  masks: FillMask[],
  penalty: FillArea,
): FillPlacement[] | undefined {
  if (area.length !== 1 || area[0].length !== 1) return;
  const ring = area[0][0];
  const bounds = getPolygonBounds(ring);
  const width = bounds.maxX - bounds.minX;
  const height = bounds.maxY - bounds.minY;
  // Auto Grass uses a one-pixel triangle even for a straight run.
  // Let a conservative rectangle cover that tiny deviation.
  if (width * height - polygonArea(ring) > width * PIXEL + EPSILON) return;
  const sorted = [...masks].sort(
    (a, b) => b.core.maxX - b.core.minX - (a.core.maxX - a.core.minX),
  );
  for (const mask of sorted) {
    const inset = mask.coreInset ?? 0;
    const w = mask.core.maxX - mask.core.minX + 2 * inset;
    if (
      w <= 0 ||
      mask.core.maxY - mask.core.minY + 2 * inset + EPSILON < height
    )
      continue;
    const count = Math.max(1, Math.ceil(width / w - EPSILON));
    if (count > EOL_LEVEL_LIMITS.pictures) continue;
    const placements = Array.from({ length: count }, (_, i) => ({
      mask: mask.mask,
      position: {
        x:
          (w > width
            ? bounds.minX - (w - width) / 2
            : Math.min(bounds.minX + i * w, bounds.maxX - w)) -
          mask.core.minX +
          inset,
        y: bounds.maxY - mask.core.maxY - inset,
      },
    }));
    if (hasNoProtectedSpill(placements, masks, penalty)) return placements;
  }
}

export function generateArtworkGrass(
  target: Polygon,
  polygons: Polygon[],
  masks: FillMask[],
  region: ArtworkGrassRegion,
): TextureFillResult {
  if (!masks.length) return { placements: [], error: "No usable artwork" };
  const padding = Math.max(
    ...masks.map((mask) => Math.max(mask.width, mask.height)),
  );
  const penalty = buildFillPenalty(
    target,
    polygons,
    Clip.Ground,
    padding,
    region.allowance,
  );
  const placements: FillPlacement[] = [];
  // Solve each connected native grass area with the existing adaptive fill.
  for (const part of region.area) {
    const area = [part];
    const flat = flatPlacements(area, masks, penalty);
    let result: TextureFillResult = flat
      ? { placements: flat }
      : generateTextureFill(target, masks, penalty, area);
    // Spill scoring is optional quality work. A complete cover must not be
    // discarded just because measuring it exceeds the optimization budget.
    const areaSize = part.reduce(
      (sum, ring, index) => sum + (index === 0 ? 1 : -1) * polygonArea(ring),
      0,
    );
    const idealSpill = Math.max(4 * PIXEL * PIXEL, areaSize * 0.03);
    const score = (plan: TextureFillResult) =>
      plan.error || !plan.placements.length
        ? Infinity
        : measureProtectedSpill(
            plan.placements,
            masks,
            penalty,
            Infinity,
            false,
            100 * PIXEL * PIXEL,
          );
    const complete = (plan: TextureFillResult) =>
      !plan.error && plan.placements.length > 0;
    const spill = score(result);
    if (spill > idealSpill && masks.length > 1) {
      const fine = generateTextureFillOnFineGrid(target, masks, penalty, area);
      const fineSpill = score(fine);
      if (
        complete(fine) &&
        (!complete(result) ||
          fineSpill < spill ||
          (!Number.isFinite(spill) &&
            !Number.isFinite(fineSpill) &&
            fine.placements.length < result.placements.length))
      ) {
        result = fine;
      }
    }
    if (!complete(result)) return result;
    // A fixed-size sprite can genuinely be unsuitable for a narrow band.
    // Reject it only if the spill check completed and proved excessive spill,
    // not if the measurement itself ran out of work.
    if (
      masks.length === 1 &&
      !Number.isFinite(spill) &&
      Number.isFinite(measureProtectedSpill(result.placements, masks, penalty))
    ) {
      return { placements: [] };
    }
    if (!flat) result = compactGrassFill(result, masks, area, penalty);
    placements.push(...result.placements);
    if (placements.length > EOL_LEVEL_LIMITS.pictures)
      return { placements: [], error: "Picture limit exceeded" };
  }
  return { placements };
}
