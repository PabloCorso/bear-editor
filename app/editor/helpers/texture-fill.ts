import type { Polygon, Position } from "~/editor/elma-types";
import { ELMA_PIXEL_SCALE } from "~/editor/constants";
import { getPolygonBounds } from "~/editor/render/world-derived-data-cache";
import type { WorldRect } from "~/editor/render/world-geometry";
import type { FillArea } from "./smart-fill";

type MaskPixels = { width: number; height: number; pixels: Uint8ClampedArray };
export type FillMask = {
  mask: string;
  width: number;
  height: number;
  core: WorldRect;
  coreInset?: number;
  visible?: WorldRect[];
  // Fully opaque pixel runs with the same one-pixel inset as the core.
  opaque?: WorldRect[];
};
export type FillPlacement = { mask: string; position: Position };
export type TextureFillResult = { placements: FillPlacement[]; error?: string };
const PIXEL = ELMA_PIXEL_SCALE;
const MAX_PLACEMENTS = 5000;
const MAX_WORK = 4_000_000;
const MAX_REFINEMENT_WORK = 800_000;
const MAX_VISIBLE_RECTS = 512;
const MAX_OPTIMIZATION_WORK = 200_000;
const EPSILON = 1e-12;

// Largest fully opaque rectangle, found in linear time using a histogram.
// An inset leaves real overlap around every covered cell, including mask corners.
export function createFillMask(
  mask: string,
  sprite: MaskPixels,
): FillMask | null {
  const heights = new Int32Array(sprite.width);
  let best = { minX: 0, minY: 0, maxX: 0, maxY: 0 };
  let bestArea = 0;
  for (let y = 0; y < sprite.height; y++) {
    for (let x = 0; x < sprite.width; x++) {
      heights[x] =
        sprite.pixels[(y * sprite.width + x) * 4 + 3] === 255
          ? heights[x] + 1
          : 0;
    }
    const stack: number[] = [];
    for (let x = 0; x <= sprite.width; x++) {
      const height = heights[x] ?? 0;
      while (stack.length && heights[stack[stack.length - 1]] > height) {
        const h = heights[stack.pop()!];
        const left = stack.length ? stack[stack.length - 1] + 1 : 0;
        const area = h * (x - left);
        if (area > bestArea) {
          bestArea = area;
          best = { minX: left, minY: y + 1 - h, maxX: x, maxY: y + 1 };
        }
      }
      stack.push(x);
    }
  }
  if (best.maxX - best.minX <= 2 || best.maxY - best.minY <= 2) return null;
  return {
    mask,
    width: sprite.width * PIXEL,
    height: sprite.height * PIXEL,
    visible: maskRects(sprite),
    opaque: maskRects(sprite, true),
    coreInset: PIXEL,
    core: {
      minX: (best.minX + 1) * PIXEL,
      minY: (best.minY + 1) * PIXEL,
      maxX: (best.maxX - 1) * PIXEL,
      maxY: (best.maxY - 1) * PIXEL,
    },
  };
}

// Merge pixel runs vertically. Complex masks fall back to their footprint
// for visible spill and their inset core for guaranteed opaque coverage.
function maskRects(
  sprite: MaskPixels,
  opaque = false,
): WorldRect[] | undefined {
  const alpha = (x: number, y: number) =>
    sprite.pixels[(y * sprite.width + x) * 4 + 3];
  const included = (x: number, y: number) => {
    if (!opaque) return alpha(x, y) > 0;
    // Keep the same one-pixel overlap margin as the rectangular core.
    if (x === 0 || y === 0 || x === sprite.width - 1 || y === sprite.height - 1)
      return false;
    for (let dy = -1; dy <= 1; dy++)
      for (let dx = -1; dx <= 1; dx++)
        if (alpha(x + dx, y + dy) !== 255) return false;
    return true;
  };
  const rectangles: WorldRect[] = [];
  let previous = new Map<string, WorldRect>();
  for (let y = 0; y < sprite.height; y++) {
    const current = new Map<string, WorldRect>();
    for (let x = 0; x < sprite.width; ) {
      if (!included(x, y)) {
        x++;
        continue;
      }
      const start = x++;
      while (x < sprite.width && included(x, y)) x++;
      const key = `${start},${x}`;
      const existing = previous.get(key);
      if (existing) {
        existing.maxY = (y + 1) * PIXEL;
        current.set(key, existing);
      } else {
        const rect = {
          minX: start * PIXEL,
          minY: y * PIXEL,
          maxX: x * PIXEL,
          maxY: (y + 1) * PIXEL,
        };
        rectangles.push(rect);
        if (rectangles.length > MAX_VISIBLE_RECTS) return undefined;
        current.set(key, rect);
      }
    }
    previous = current;
  }
  if (
    rectangles.length === 1 &&
    rectangles[0].minX === 0 &&
    rectangles[0].minY === 0 &&
    rectangles[0].maxX === sprite.width * PIXEL &&
    rectangles[0].maxY === sprite.height * PIXEL
  )
    return undefined;
  return rectangles;
}

export function generateTextureFill(
  polygon: Polygon,
  masks: FillMask[],
  penalty?: FillArea,
  area: FillArea = [[polygon.vertices]],
  preferBoundaryFallback = false,
): TextureFillResult {
  const initial = generateTextureFillForGrid(
    polygon,
    masks,
    penalty,
    area,
    undefined,
    preferBoundaryFallback,
  );
  // Silhouette conversion minimizes spill beyond the traced outline.
  if (!penalty || initial.error || initial.placements.length <= 1)
    return initial;

  let best = pruneFill(initial, masks, area);
  // With no protected terrain, an edge-aligned grid can need fewer masks.
  // Keep the balanced grid as the fallback and compare the resulting counts.
  if (
    !penalty.length &&
    best.placements.length > 1 &&
    best.placements.length <= 64
  ) {
    const alternate = generateTextureFillForGrid(
      polygon,
      masks,
      penalty,
      area,
      undefined,
      preferBoundaryFallback,
      true,
    );
    if (!alternate.error) {
      const candidate = pruneFill(alternate, masks, area);
      if (candidate.placements.length < best.placements.length)
        best = candidate;
    }
  }
  // Clean up extra masks where a protected boundary needed adaptive placement.
  const finish = () => {
    if (!penalty.length) return best;
    return optimizeProtectedFill(
      best,
      masks,
      area,
      penalty,
      preferBoundaryFallback,
    );
  };
  if (best.placements.length <= 1 || masks.length <= 1) return finish();

  // Area alone doesn't pick the best lattice for a wide or tall region.
  // Only try one alternative, and only when its bounding grid is smaller.
  const bounds = getPolygonBounds(area.flat(2));
  const gridCellCount = (mask: FillMask) =>
    Math.ceil((bounds.maxX - bounds.minX) / (mask.core.maxX - mask.core.minX)) *
    Math.ceil((bounds.maxY - bounds.minY) / (mask.core.maxY - mask.core.minY));
  const largest = masks.reduce((a, b) => (coreArea(a) >= coreArea(b) ? a : b));
  const grid = masks.reduce(
    (a, b) => (gridCellCount(a) <= gridCellCount(b) ? a : b),
    largest,
  );
  if (grid === largest || gridCellCount(grid) >= gridCellCount(largest))
    return finish();

  const alternative = generateTextureFillForGrid(
    polygon,
    masks,
    penalty,
    area,
    grid,
    preferBoundaryFallback,
  );
  if (alternative.error) return finish();
  const candidate = pruneFill(alternative, masks, area);
  // The default remains the fallback. Accept another lattice only when it
  // improves the count and we can prove it introduces no protected-area spill.
  if (
    candidate.placements.length < best.placements.length &&
    hasNoProtectedSpill(candidate.placements, masks, penalty)
  ) {
    best = candidate;
  }
  return finish();
}

/** Grass fallback: keep Smart Fill's coverage constraints but start with its
 * smallest lattice, trying wide zero-spill masks before tiny masks. */
export function generateTextureFillOnFineGrid(
  polygon: Polygon,
  masks: FillMask[],
  penalty: FillArea,
  area: FillArea,
): TextureFillResult {
  if (!masks.length)
    return { placements: [], error: "No usable texture masks in this LGR." };
  const grid = masks.reduce((a, b) => (coreArea(a) <= coreArea(b) ? a : b));
  const result = generateTextureFillForGrid(
    polygon,
    masks,
    penalty,
    area,
    grid,
    false,
    true,
    true,
  );
  return result.error
    ? result
    : optimizeProtectedFill(
        pruneFill(result, masks, area),
        masks,
        area,
        penalty,
      );
}

// Both the standard and fine-grid plans use the same coverage-preserving
// larger-mask cleanup. Silhouette conversion can additionally merge aligned masks.
function optimizeProtectedFill(
  result: TextureFillResult,
  masks: FillMask[],
  area: FillArea,
  penalty: FillArea,
  preferBoundaryFallback = false,
): TextureFillResult {
  const pruned = pruneFill(result, masks, area, true);
  const promoted = preferLargerFillMasks(pruned, masks, area, penalty);
  const cleaned =
    promoted === pruned ? pruned : pruneFill(promoted, masks, area, true);
  if (!preferBoundaryFallback) return cleaned;
  const consistent = mergeAlignedSmallMasks(cleaned, masks, area, penalty);
  const merged =
    consistent === cleaned
      ? mergeAlignedSmallMasks(cleaned, masks, area, penalty, false)
      : consistent;
  return merged === cleaned ? cleaned : pruneFill(merged, masks, area, true);
}

function generateTextureFillForGrid(
  polygon: Polygon,
  masks: FillMask[],
  penalty: FillArea | undefined,
  area: FillArea,
  grid?: FillMask,
  preferBoundaryFallback = false,
  edgeAligned = false,
  preferLarge = false,
): TextureFillResult {
  const fail = (error: string): TextureFillResult => ({
    placements: [],
    error,
  });
  const vertices = polygon.vertices;
  if (
    polygon.grass ||
    vertices.length < 3 ||
    vertices.some((p) => !Number.isFinite(p.x) || !Number.isFinite(p.y))
  ) {
    return fail("Choose a closed ground or sky polygon.");
  }
  if (!masks.length) return fail("No usable texture masks in this LGR.");
  let work = 0;
  // Reject crossings rather than making an ambiguous fill for invalid geometry.
  for (let i = 0; i < vertices.length; i++) {
    const a = vertices[i],
      b = vertices[(i + 1) % vertices.length];
    for (let j = i + 2; j < vertices.length; j++) {
      if (++work > MAX_WORK)
        return fail("This polygon is too complex to fill.");
      if (i === 0 && j === vertices.length - 1) continue;
      const c = vertices[j],
        d = vertices[(j + 1) % vertices.length];
      if (
        cross(a, b, c) * cross(a, b, d) < 0 &&
        cross(c, d, a) * cross(c, d, b) < 0
      ) {
        return fail("Fix the polygon’s intersecting edges before filling.");
      }
    }
  }
  if (polygonArea(vertices) <= EPSILON)
    return fail("This polygon has no area to fill.");
  const sorted = [...masks].sort((a, b) => coreArea(b) - coreArea(a));
  const smallest = sorted[sorted.length - 1];
  const smallWidth = smallest.core.maxX - smallest.core.minX;
  const smallHeight = smallest.core.maxY - smallest.core.minY;
  const largest = grid ?? sorted[0];
  const tileWidth = largest.core.maxX - largest.core.minX;
  const tileHeight = largest.core.maxY - largest.core.minY;
  const bounds = getPolygonBounds(area.flat(2));
  const cols = Math.ceil((bounds.maxX - bounds.minX) / tileWidth);
  const rows = Math.ceil((bounds.maxY - bounds.minY) / tileHeight);
  if (
    !Number.isFinite(cols * rows) ||
    (preferLarge ? cols : cols * rows) > MAX_PLACEMENTS
  )
    return fail("This fill would need too many textures.");
  // Smart fills use a balanced grid; silhouette conversion starts at the
  // outline bounds to preserve its tighter edge placement. Neither depends
  // on the user's manual artwork anchor.
  const originX =
    penalty && !edgeAligned
      ? bounds.minX - (cols * tileWidth - (bounds.maxX - bounds.minX)) / 2
      : bounds.minX;
  const originY =
    penalty && !edgeAligned
      ? bounds.minY - (rows * tileHeight - (bounds.maxY - bounds.minY)) / 2
      : bounds.minY;
  const placements: FillPlacement[] = [];
  const covered = new Map<string, WorldRect[]>();
  function buckets(rect: WorldRect) {
    const keys: string[] = [];
    for (
      let y = Math.floor(rect.minY / tileHeight);
      y <= Math.floor(rect.maxY / tileHeight);
      y++
    ) {
      for (
        let x = Math.floor(rect.minX / tileWidth);
        x <= Math.floor(rect.maxX / tileWidth);
        x++
      )
        keys.push(`${x},${y}`);
    }
    return keys;
  }
  function alreadyCovered(rect: WorldRect) {
    return buckets(rect).some((key) =>
      covered
        .get(key)
        ?.some(
          (core) =>
            core.minX <= rect.minX + EPSILON &&
            core.minY <= rect.minY + EPSILON &&
            core.maxX >= rect.maxX - EPSILON &&
            core.maxY >= rect.maxY - EPSILON,
        ),
    );
  }
  let error: string | undefined;
  let refinementWork = 0;
  const ringBounds = new Map<Position[], WorldRect>();
  const clippedArea = createRectIntersectionArea();
  function intersection(rect: WorldRect, shape = area, refine = false) {
    let total = 0;
    for (const polygon of shape) {
      for (const [i, ring] of polygon.entries()) {
        // Optional work is budgeted separately so precision never makes an
        // otherwise valid fill fail its normal work limit.
        if (refine && ++refinementWork > MAX_REFINEMENT_WORK) return Infinity;
        let bounds = ringBounds.get(ring);
        if (!bounds) {
          bounds = getPolygonBounds(ring);
          ringBounds.set(ring, bounds);
        }
        if (
          rect.maxX <= bounds.minX ||
          rect.minX >= bounds.maxX ||
          rect.maxY <= bounds.minY ||
          rect.minY >= bounds.maxY
        ) {
          continue;
        }
        if (refine) {
          refinementWork += ring.length;
          if (refinementWork > MAX_REFINEMENT_WORK) return Infinity;
        } else {
          work += ring.length;
          if (work > MAX_WORK) {
            error = "This polygon is too complex to fill.";
            return 0;
          }
        }
        total += (i === 0 ? 1 : -1) * clippedArea(ring, rect);
      }
    }
    return Math.max(0, total);
  }
  type Candidate = { mask: FillMask; position: Position; spill: number };
  const clamp = (v: number, min: number, max: number) =>
    Math.max(min, Math.min(v, max));
  function translate(rect: WorldRect, x: number, y: number): WorldRect {
    return {
      minX: rect.minX + x,
      minY: rect.minY + y,
      maxX: rect.maxX + x,
      maxY: rect.maxY + y,
    };
  }
  function spill(mask: FillMask, x: number, y: number, refine: boolean) {
    const footprint = {
      minX: x,
      minY: y,
      maxX: x + mask.width,
      maxY: y + mask.height,
    };
    if (!penalty) return mask.width * mask.height - intersection(footprint);
    const boxSpill = intersection(footprint, penalty, refine);
    if (boxSpill <= EPSILON || !mask.visible || !Number.isFinite(boxSpill))
      return boxSpill;
    // A transparent mask corner can cross a neighbor without visibly painting it.
    // If the optional budget runs out, keep the conservative rectangle score.
    let visibleSpill = 0;
    for (const rect of mask.visible) {
      if (++refinementWork > MAX_REFINEMENT_WORK) return boxSpill;
      visibleSpill += intersection(translate(rect, x, y), penalty, true);
      if (!Number.isFinite(visibleSpill)) return boxSpill;
    }
    return Math.min(boxSpill, visibleSpill);
  }
  function choose(
    rect: WorldRect,
    refine = false,
    gridOrigin?: Position,
  ): Candidate | undefined {
    const width = rect.maxX - rect.minX,
      height = rect.maxY - rect.minY;
    let fallback: Candidate | undefined;
    let smallestFits = false;
    for (const mask of preferLarge ? sorted : [...sorted].reverse()) {
      if (
        mask.core.maxX - mask.core.minX + EPSILON < width ||
        mask.core.maxY - mask.core.minY + EPSILON < height
      )
        continue;
      if (mask === smallest) smallestFits = true;
      const minX = rect.maxX - mask.core.maxX;
      const maxX = Math.max(minX, rect.minX - mask.core.minX);
      const minY = rect.maxY - mask.core.maxY;
      const maxY = Math.max(minY, rect.minY - mask.core.minY);
      const xs = [
        ...new Set([
          ...(penalty
            ? [
                gridOrigin && mask === largest
                  ? clamp(gridOrigin.x - mask.core.minX, minX, maxX)
                  : maxX - (maxX - minX) * (edgeAligned ? 0 : 0.5),
              ]
            : []),
          clamp(bounds.minX, minX, maxX),
          clamp(bounds.maxX - mask.width, minX, maxX),
          (minX + maxX) / 2,
          minX,
          maxX,
        ]),
      ];
      const ys = [
        ...new Set([
          ...(penalty
            ? [
                gridOrigin && mask === largest
                  ? clamp(gridOrigin.y - mask.core.minY, minY, maxY)
                  : maxY - (maxY - minY) * (edgeAligned ? 0 : 0.5),
              ]
            : []),
          clamp(bounds.minY, minY, maxY),
          clamp(bounds.maxY - mask.height, minY, maxY),
          (minY + maxY) / 2,
          minY,
          maxY,
        ]),
      ];
      const fringe = penalty
        ? EPSILON
        : 2 * PIXEL * (mask.width + mask.height) + EPSILON;
      let best: Candidate | undefined;
      const tried = new Map<number, Set<number>>();
      function tryPosition(x: number, y: number, optional: boolean) {
        let ys = tried.get(x);
        if (!ys) tried.set(x, (ys = new Set()));
        if (ys.has(y)) return;
        ys.add(y);
        const outside = spill(mask, x, y, optional);
        if (Number.isFinite(outside) && (!best || outside < best.spill))
          best = { mask, position: { x, y }, spill: outside };
      }
      function tryGrid(xs: number[], ys: number[], optional: boolean) {
        for (const x of xs) {
          for (const y of ys) {
            if (
              error ||
              (optional && refinementWork >= MAX_REFINEMENT_WORK) ||
              (best && best.spill <= fringe)
            )
              return;
            tryPosition(x, y, optional);
          }
        }
      }
      // Once the smallest fitting mask provides a fallback, further work is
      // optional; preserve the regular fill budget for subsequent cells.
      tryGrid(
        xs,
        ys,
        refine ||
          (smallestFits && !!fallback) ||
          (preferLarge && mask !== smallest),
      );
      // A fine grass lattice has many cells. Only spend the full adaptive
      // position search on the small mask; big candidates are opportunistic.
      if (preferLarge && mask !== smallest) {
        if (best && best.spill <= fringe) return best;
        continue;
      }
      if (best && best.spill <= fringe) return best;
      if (error) return;
      if (penalty && best && refinementWork < MAX_REFINEMENT_WORK) {
        // Only explore additional positions when the cheap search found spill.
        // First try positions flush with nearby protected edges. Unlike a
        // uniform grid, this can find a gap narrower than one search step.
        const edgeX = new Set(xs),
          edgeY = new Set(ys);
        for (const polygon of penalty) {
          for (const ring of polygon) {
            if (++refinementWork >= MAX_REFINEMENT_WORK) break;
            const edge = ringBounds.get(ring);
            if (
              !edge ||
              edge.maxX < minX ||
              edge.minX > maxX + mask.width ||
              edge.maxY < minY ||
              edge.minY > maxY + mask.height
            )
              continue;
            for (const x of [
              edge.minX,
              edge.maxX,
              edge.minX - mask.width,
              edge.maxX - mask.width,
            ])
              if (edgeX.size < 16 && x >= minX && x <= maxX) edgeX.add(x);
            for (const y of [
              edge.minY,
              edge.maxY,
              edge.minY - mask.height,
              edge.maxY - mask.height,
            ])
              if (edgeY.size < 16 && y >= minY && y <= maxY) edgeY.add(y);
          }
          if (refinementWork >= MAX_REFINEMENT_WORK) break;
        }
        tryGrid([...edgeX], [...edgeY], true);
        // Sample the remaining feasible interval, then refine around the best.
        const samples = (min: number, max: number) =>
          Array.from({ length: 9 }, (_, i) => min + ((max - min) * i) / 8);
        tryGrid(samples(minX, maxX), samples(minY, maxY), true);
        let dx = (maxX - minX) / 8,
          dy = (maxY - minY) / 8;
        for (
          let i = 0;
          i < 4 && best.spill > fringe && refinementWork < MAX_REFINEMENT_WORK;
          i++
        ) {
          dx /= 2;
          dy /= 2;
          const { x, y } = best.position;
          tryGrid(
            [x - dx, x, x + dx].map((v) => clamp(v, minX, maxX)),
            [y - dy, y, y + dy].map((v) => clamp(v, minY, maxY)),
            true,
          );
        }
        if (best.spill <= fringe) return best;
      }
      if (
        best &&
        (penalty || mask === smallest) &&
        (!fallback || best.spill < fallback.spill)
      )
        fallback = best;
      if (!penalty && fallback) return fallback;
    }
    // On an isolated artificial selection boundary, a larger candidate with
    // small estimated spill can enter the same refinement pass immediately.
    // Otherwise we split until the smallest mask fits, even when that creates
    // hundreds of tiny textures. Four pixels times the cell's longest edge
    // bounds this extra allowance by the local cell size.
    if (smallestFits) return fallback;
    if (
      preferBoundaryFallback &&
      penalty &&
      fallback &&
      fallback.spill <= 4 * PIXEL * Math.max(width, height)
    )
      return fallback;
    return undefined;
  }
  function split(rect: WorldRect, alongX: boolean): [WorldRect, WorldRect] {
    if (alongX) {
      const middle = (rect.minX + rect.maxX) / 2;
      return [
        { ...rect, maxX: middle },
        { ...rect, minX: middle },
      ];
    }
    const middle = (rect.minY + rect.maxY) / 2;
    return [
      { ...rect, maxY: middle },
      { ...rect, minY: middle },
    ];
  }
  function tighten(rect: WorldRect, required = false): WorldRect {
    // Cover the actual target within a boundary cell rather than demanding
    // coverage of empty space. Outer rings give a conservative bounding box.
    let clippedBounds: WorldRect | undefined;
    for (const [outer] of area) {
      if (required) {
        work += outer.length;
        if (work > MAX_WORK) {
          error = "This polygon is too complex to fill.";
          return rect;
        }
      } else {
        refinementWork += outer.length;
        if (refinementWork >= MAX_REFINEMENT_WORK) return rect;
      }
      const clipped = clipToRect(outer, rect);
      if (polygonArea(clipped) <= EPSILON) continue;
      const b = getPolygonBounds(clipped);
      clippedBounds = clippedBounds
        ? {
            minX: Math.min(clippedBounds.minX, b.minX),
            minY: Math.min(clippedBounds.minY, b.minY),
            maxX: Math.max(clippedBounds.maxX, b.maxX),
            maxY: Math.max(clippedBounds.maxY, b.maxY),
          }
        : b;
    }
    return clippedBounds ?? rect;
  }
  function add(candidate: Candidate) {
    const { mask, position } = candidate;
    placements.push({ mask: mask.mask, position });
    const core = translate(mask.core, position.x, position.y);
    for (const key of buckets(core))
      covered.set(key, [...(covered.get(key) ?? []), core]);
    if (placements.length > MAX_PLACEMENTS)
      error = "This fill would need too many textures.";
  }
  function refineBoundary(
    rect: WorldRect,
    candidate: Candidate,
    depth = 0,
  ): Candidate[] {
    let best = [candidate];
    let bestSpill = candidate.spill;
    if (bestSpill <= EPSILON || refinementWork >= MAX_REFINEMENT_WORK)
      return best;

    // The original candidate covers this entire cell. Keep it as a fallback
    // unless a new plan covers the same target with less visible spill.
    const tight = tighten(rect);
    if (
      tight.minX !== rect.minX ||
      tight.minY !== rect.minY ||
      tight.maxX !== rect.maxX ||
      tight.maxY !== rect.maxY
    ) {
      rect = tight;
      const fit = choose(rect, true);
      if (fit && fit.spill < bestSpill) {
        best = [fit];
        bestSpill = fit.spill;
      }
    }
    if (depth >= 3 || bestSpill <= EPSILON) return best;

    // A split is speculative: if either half cannot be covered or the
    // refinement budget runs out, retain the complete parent placement.
    for (const alongX of [true, false]) {
      if (refinementWork >= MAX_REFINEMENT_WORK) break;
      if ((alongX ? rect.maxX - rect.minX : rect.maxY - rect.minY) <= PIXEL)
        continue;
      let valid = true;
      let total = 0;
      const trial: Candidate[] = [];
      for (const part of split(rect, alongX)) {
        if (alreadyCovered(part)) continue;
        const coverage = intersection(part, area, true);
        if (!Number.isFinite(coverage)) {
          valid = false;
          break;
        }
        if (coverage <= EPSILON) continue;
        const cell = tighten(part);
        const fit = choose(cell, true);
        if (!fit) {
          valid = false;
          break;
        }
        const refined = refineBoundary(cell, fit, depth + 1);
        trial.push(...refined);
        total += refined.reduce((sum, item) => sum + item.spill, 0);
        if (total >= bestSpill - EPSILON) {
          valid = false;
          break;
        }
      }
      if (
        valid &&
        trial.length &&
        total < bestSpill - EPSILON &&
        placements.length + trial.length <= MAX_PLACEMENTS
      ) {
        best = trial;
        bestSpill = total;
        if (bestSpill <= EPSILON) break;
      }
    }
    return best;
  }
  function cover(rect: WorldRect, depth = 0, gridOrigin?: Position): void {
    if (error || alreadyCovered(rect) || intersection(rect) <= EPSILON) return;
    if (preferLarge) rect = tighten(rect, true);
    if (error || alreadyCovered(rect)) return;
    const chosen = choose(rect, false, gridOrigin);
    if (error) return;
    if (chosen) {
      const plan = penalty ? refineBoundary(rect, chosen) : [chosen];
      for (const candidate of plan) add(candidate);
      return;
    }
    if (depth >= 40) {
      error = "Could not cover this polygon with the available masks.";
      return;
    }
    const alongX =
      (rect.maxX - rect.minX) / smallWidth >=
      (rect.maxY - rect.minY) / smallHeight;
    for (const part of split(rect, alongX)) cover(part, depth + 1);
  }
  if (preferLarge) {
    // For long diagonal strips the full bounding-box grid can be enormous.
    // Clip each column to the actual area and anchor its rows locally.
    let cells = 0;
    for (let col = 0; col < cols && !error; col++) {
      const minX = originX + col * tileWidth;
      const column = {
        minX: Math.max(minX, bounds.minX),
        minY: bounds.minY,
        maxX: Math.min(minX + tileWidth, bounds.maxX),
        maxY: bounds.maxY,
      };
      if (intersection(column) <= EPSILON) continue;
      const strip = tighten(column, true);
      const count = Math.ceil((strip.maxY - strip.minY) / tileHeight);
      if ((cells += count) > MAX_PLACEMENTS) {
        error = "This fill would need too many textures.";
        break;
      }
      for (let row = 0; row < count && !error; row++) {
        const minY = strip.maxY - (row + 1) * tileHeight;
        cover(
          {
            ...strip,
            minY: Math.max(minY, strip.minY),
            maxY: Math.min(minY + tileHeight, strip.maxY),
          },
          0,
          { x: minX, y: minY },
        );
      }
    }
  } else {
    for (let row = 0; row < rows && !error; row++) {
      for (let col = 0; col < cols && !error; col++) {
        const minX = originX + col * tileWidth,
          minY = originY + row * tileHeight;
        cover(
          {
            minX: Math.max(minX, bounds.minX),
            minY: Math.max(minY, bounds.minY),
            maxX: Math.min(minX + tileWidth, bounds.maxX),
            maxY: Math.min(minY + tileHeight, bounds.maxY),
          },
          0,
          { x: minX, y: minY },
        );
      }
    }
  }
  return error ? fail(error) : { placements };
}

type OptimizationBudget = { remaining: number };

function spendOptimizationWork(budget: OptimizationBudget, work = 1) {
  budget.remaining -= work;
  return budget.remaining >= 0;
}

// Use the existing inset opaque cores as coverage certificates. Removing a
// placement is safe only if the union of the remaining cores covers its part
// of the target. The optional shape pass uses the full inset opaque shape.
// No mask margins, clipping decisions or positions are changed.
function pruneFill(
  result: TextureFillResult,
  masks: FillMask[],
  area: FillArea,
  fullShape = false,
): TextureFillResult {
  if (result.error || result.placements.length <= 1) return result;
  const budget = { remaining: MAX_OPTIMIZATION_WORK };
  const byName = new Map(masks.map((mask) => [mask.mask, mask]));
  const footprint = (mask: FillMask): WorldRect => ({
    minX: 0,
    minY: 0,
    maxX: mask.width,
    maxY: mask.height,
  });
  const entries = result.placements.map((placement) => {
    const mask = byName.get(placement.mask)!;
    return {
      placement,
      mask,
      bounds: translateRect(
        fullShape ? footprint(mask) : mask.core,
        placement.position,
      ),
      coverage: (fullShape ? (mask.opaque ?? [mask.core]) : [mask.core]).map(
        (rect) => translateRect(rect, placement.position),
      ),
      active: true,
    };
  });
  const width = Math.max(
    ...masks.map((m) => (fullShape ? m.width : m.core.maxX - m.core.minX)),
  );
  const height = Math.max(
    ...masks.map((m) => (fullShape ? m.height : m.core.maxY - m.core.minY)),
  );
  const buckets = new Map<string, number[]>();
  const keys = (rect: WorldRect) => {
    const result: string[] = [];
    for (
      let y = Math.floor(rect.minY / height);
      y <= Math.floor(rect.maxY / height);
      y++
    ) {
      for (
        let x = Math.floor(rect.minX / width);
        x <= Math.floor(rect.maxX / width);
        x++
      ) {
        result.push(`${x},${y}`);
      }
    }
    return result;
  };
  entries.forEach(({ bounds }, index) => {
    for (const key of keys(bounds)) {
      const bucket = buckets.get(key);
      if (bucket) bucket.push(index);
      else buckets.set(key, [index]);
    }
  });
  const intersection = createOptimizationIntersection(area, budget);

  // Preserve the original grid pruning order. In the extra shape pass,
  // try smaller masks first so equivalent coverage favors larger masks.
  const order = entries.map((_, index) => index).reverse();
  if (fullShape)
    order.sort((a, b) => coreArea(entries[a].mask) - coreArea(entries[b].mask));
  let activeCount = entries.length;
  for (const index of order) {
    if (activeCount <= 1) break;
    const entry = entries[index];
    const neighbors = new Set<number>();
    for (const key of keys(entry.bounds)) {
      for (const neighbor of buckets.get(key) ?? []) {
        if (!spendOptimizationWork(budget)) return finish();
        if (neighbor !== index && entries[neighbor].active)
          neighbors.add(neighbor);
      }
    }
    if (!neighbors.size) continue;
    // The extra pass removes a shape only when its visible contribution to
    // the target is covered by other inset opaque runs (never partial alpha).
    const required = fullShape
      ? (entry.mask.visible ?? [footprint(entry.mask)])
      : [entry.mask.core];
    if (fullShape && !spendOptimizationWork(budget, required.length))
      return finish();
    let uncovered = required.map((rect) =>
      translateRect(rect, entry.placement.position),
    );
    let scratch: WorldRect[] = [];
    for (const neighbor of [...neighbors].sort((a, b) => a - b)) {
      if (!uncovered.length) break;
      const other = entries[neighbor];
      // Bucket neighbors need not intersect the entry. Preserve the work
      // accounting and traversal order without subtracting disjoint shapes.
      if (
        other.bounds.maxX <= entry.bounds.minX ||
        other.bounds.minX >= entry.bounds.maxX ||
        other.bounds.maxY <= entry.bounds.minY ||
        other.bounds.minY >= entry.bounds.maxY
      ) {
        if (
          !spendOptimizationWork(
            budget,
            other.coverage.length * uncovered.length,
          )
        )
          return finish();
        continue;
      }
      for (const covered of other.coverage) {
        if (!uncovered.length) break;
        if (!spendOptimizationWork(budget, uncovered.length)) return finish();
        scratch.length = 0;
        for (const part of uncovered) subtractRectInto(part, covered, scratch);
        const previous = uncovered;
        uncovered = scratch;
        scratch = previous;
      }
    }
    let missing = 0;
    for (const rect of uncovered) {
      const coverage = intersection(rect);
      if (coverage === undefined) return finish();
      missing += coverage;
      if (missing > EPSILON) break;
    }
    if (missing <= EPSILON) {
      entry.active = false;
      activeCount--;
    }
  }
  return finish();

  function finish(): TextureFillResult {
    return {
      placements: entries
        .filter((entry) => entry.active)
        .map((entry) => entry.placement),
    };
  }
}

// Prefer a larger editable mask when its inset core can cover the entire
// previous footprint and the replacement cannot paint protected terrain.
// This is a bounded cleanup: it never adds placements or changes the fill grid.
function preferLargerFillMasks(
  result: TextureFillResult,
  masks: FillMask[],
  area: FillArea,
  penalty: FillArea,
): TextureFillResult {
  const budget = { remaining: MAX_OPTIMIZATION_WORK };
  const intersection = createOptimizationIntersection(penalty, budget);
  const targetIntersection = createOptimizationIntersection(area, budget);
  const sorted = [...masks].sort((a, b) => coreArea(b) - coreArea(a));
  const byName = new Map(masks.map((mask) => [mask.mask, mask]));
  let changed = false;
  const placements = result.placements.map((placement) => {
    const original = byName.get(placement.mask)!;
    const { x, y } = placement.position;
    let originalCoverage: number | undefined;
    for (const mask of sorted) {
      if (budget.remaining <= 0 || coreArea(mask) <= coreArea(original)) break;
      const minX = x + original.width - mask.core.maxX;
      const maxX = x - mask.core.minX;
      const minY = y + original.height - mask.core.maxY;
      const maxY = y - mask.core.minY;
      if (minX > maxX || minY > maxY) continue;
      // Try the extremes and center of the interval that preserves all of
      // the old mask. The whole footprint test is fast and conservative.
      for (const px of [minX, maxX, (minX + maxX) / 2]) {
        for (const py of [minY, maxY, (minY + maxY) / 2]) {
          if (!spendOptimizationWork(budget)) return placement;
          const position = { x: px, y: py };
          const spill = intersection({
            minX: px,
            minY: py,
            maxX: px + mask.width,
            maxY: py + mask.height,
          });
          if (spill === undefined) return placement;
          if (spill > EPSILON) {
            if (!mask.visible) continue;
            // A transparent rounded corner can touch the protected side.
            // Accept it only if every visible run is clear.
            let safe = true;
            for (const rect of mask.visible) {
              if (!spendOptimizationWork(budget)) return placement;
              const visibleSpill = intersection(translateRect(rect, position));
              if (visibleSpill === undefined) return placement;
              if (visibleSpill > EPSILON) {
                safe = false;
                break;
              }
            }
            if (!safe) continue;
          }
          // Do not enlarge a mask just to extend into clipped-away space.
          originalCoverage ??= targetIntersection({
            minX: x,
            minY: y,
            maxX: x + original.width,
            maxY: y + original.height,
          });
          const coverage = targetIntersection(
            translateRect(mask.core, position),
          );
          if (originalCoverage === undefined || coverage === undefined)
            return placement;
          if (coverage <= originalCoverage + EPSILON) continue;
          changed = true;
          return { mask: mask.mask, position };
        }
      }
    }
    return placement;
  });
  return changed ? { placements } : result;
}

// Small masks often form a whole row or column along an artificial edge.
// Match the actual painted target contribution of the run with one larger
// inset core. Unlike per-mask promotion, compare spill against the union of
// the entire run, so overlapping small masks don't inflate the allowance.
function mergeAlignedSmallMasks(
  result: TextureFillResult,
  masks: FillMask[],
  area: FillArea,
  penalty: FillArea,
  includeSingles = true,
): TextureFillResult {
  if (masks.length < 2 || result.placements.length < 2) return result;
  const sorted = [...masks].sort((a, b) => coreArea(b) - coreArea(a));
  const smallest = sorted[sorted.length - 1];
  const budget = { remaining: MAX_OPTIMIZATION_WORK };
  const intersection = createOptimizationIntersection(penalty, budget);
  const byName = new Map(masks.map((mask) => [mask.mask, mask]));
  const visible = (mask: FillMask, position: Position) =>
    (
      mask.visible ?? [
        { minX: 0, minY: 0, maxX: mask.width, maxY: mask.height },
      ]
    ).map((rect) => translateRect(rect, position));
  let placements = result.placements;

  function spill(rects: WorldRect[]) {
    let total = 0;
    for (const rect of rects) {
      if (!spendOptimizationWork(budget)) return;
      const value = intersection(rect);
      if (value === undefined) return;
      total += value;
    }
    return total;
  }

  // The visible runs of different placements may overlap. Measure their
  // union in protected terrain, skipping pieces that cannot spill.
  function unionSpill(rects: WorldRect[]) {
    const events: { x: number; rect: WorldRect; start: boolean }[] = [];
    for (const rect of rects) {
      if (!spendOptimizationWork(budget)) return;
      const potential = intersection(rect);
      if (potential === undefined) return;
      if (potential <= 0) continue;
      events.push(
        { x: rect.minX, rect, start: true },
        { x: rect.maxX, rect, start: false },
      );
    }
    events.sort((a, b) => a.x - b.x);
    const active = new Set<WorldRect>();
    let total = 0;
    let previous = events[0]?.x ?? 0;
    for (const event of events) {
      // Between consecutive x edges, union the active y intervals. This
      // avoids repeatedly subtracting hundreds of overlapping mask runs.
      if (event.x > previous && active.size) {
        if (!spendOptimizationWork(budget, active.size)) return;
        const intervals = [...active].sort((a, b) => a.minY - b.minY);
        let minY = intervals[0].minY;
        let maxY = intervals[0].maxY;
        for (let i = 1; i <= intervals.length; i++) {
          const next = intervals[i];
          if (next && next.minY <= maxY) {
            maxY = Math.max(maxY, next.maxY);
            continue;
          }
          const value = intersection({
            minX: previous,
            maxX: event.x,
            minY,
            maxY,
          });
          if (value === undefined) return;
          total += value;
          if (next) {
            minY = next.minY;
            maxY = next.maxY;
          }
        }
      }
      if (event.start) active.add(event.rect);
      else active.delete(event.rect);
      previous = event.x;
    }
    return total;
  }

  function merge(run: FillPlacement[]): FillPlacement | undefined {
    if (run.length < (includeSingles ? 1 : 2) || budget.remaining <= 0) return;
    const rects = run.flatMap((p) => visible(smallest, p.position));
    // Only the pixels inside the fill target need to be preserved. Bounding
    // all outer-ring intersections is conservative even in the presence of holes.
    const points: Position[] = [];
    for (const rect of rects) {
      for (const [outer] of area) {
        if (!spendOptimizationWork(budget, outer.length)) return;
        const clipped = clipToRect(outer, rect);
        if (polygonArea(clipped) > EPSILON) points.push(...clipped);
      }
    }
    if (!points.length) return;
    const bounds = getPolygonBounds(points);
    const oldSpill = unionSpill(rects);
    if (oldSpill === undefined) return;
    let best: FillPlacement | undefined;
    // Also try single leftovers for a consistent mask size on the edge.
    // Any provisional local allowance must pass the final union spill check.
    let bestSpill =
      oldSpill +
      (run.length === 1 ? 2 : 1) *
        PIXEL *
        (bounds.maxX - bounds.minX + bounds.maxY - bounds.minY) +
      EPSILON;
    for (const mask of sorted) {
      if (coreArea(mask) <= coreArea(smallest)) break;
      const minX = bounds.maxX - mask.core.maxX;
      const maxX = bounds.minX - mask.core.minX;
      const minY = bounds.maxY - mask.core.maxY;
      const maxY = bounds.minY - mask.core.minY;
      if (minX > maxX || minY > maxY) continue;
      for (const x of [minX, maxX, (minX + maxX) / 2]) {
        for (const y of [minY, maxY, (minY + maxY) / 2]) {
          const position = { x, y };
          const candidateSpill = spill(visible(mask, position));
          if (candidateSpill === undefined) return best;
          if (
            candidateSpill <= bestSpill &&
            (!best || candidateSpill < bestSpill)
          ) {
            best = { mask: mask.mask, position };
            bestSpill = candidateSpill;
          }
        }
      }
    }
    return best;
  }

  for (const axis of ["y", "x"] as const) {
    const along = axis === "y" ? "x" : "y";
    const length = axis === "y" ? smallest.width : smallest.height;
    const rows = new Map<number, FillPlacement[]>();
    for (const placement of placements) {
      if (placement.mask !== smallest.mask) continue;
      // Ignore floating-point noise, not actual differences in alignment.
      const key = Math.round((placement.position[axis] / PIXEL) * 1e6);
      const row = rows.get(key);
      if (row) row.push(placement);
      else rows.set(key, [placement]);
    }
    const removed = new Set<FillPlacement>();
    const replacements: FillPlacement[] = [];
    for (const row of rows.values()) {
      if (budget.remaining <= 0) break;
      if (!includeSingles && row.length < 2) continue;
      row.sort((a, b) => a.position[along] - b.position[along]);
      let start = 0;
      for (let end = 1; end <= row.length; end++) {
        if (
          end < row.length &&
          row[end].position[along] <=
            row[end - 1].position[along] + length + EPSILON
        )
          continue;
        const run = row.slice(start, end);
        const replacement = merge(run);
        if (replacement) {
          for (const placement of run) removed.add(placement);
          replacements.push(replacement);
        }
        start = end;
      }
    }
    if (replacements.length)
      placements = [
        ...placements.filter((p) => !removed.has(p)),
        ...replacements,
      ];
  }
  if (placements === result.placements) return result;
  const measure = (items: FillPlacement[]) =>
    unionSpill(items.flatMap((p) => visible(byName.get(p.mask)!, p.position)));
  const before = measure(result.placements);
  const after = measure(placements);
  return before !== undefined &&
    after !== undefined &&
    after <= before + EPSILON
    ? { placements }
    : result;
}

/** Grass is a narrow strip along real ground. Larger ground-clipped masks
 * can cover several staggered small masks while their excess is hidden in sky.
 * Work from the existing complete cover so this remains optional and cannot
 * trade coverage for a lower picture count. */
export function compactGrassFill(
  result: TextureFillResult,
  masks: FillMask[],
  area: FillArea,
  penalty: FillArea,
): TextureFillResult {
  if (result.error || masks.length < 2 || result.placements.length < 2)
    return result;
  const sorted = [...masks].sort((a, b) => coreArea(b) - coreArea(a));
  const smallest = sorted[sorted.length - 1];
  const transparentArea = new Map(
    sorted.map((mask) => [
      mask,
      mask.width * mask.height -
        (mask.visible?.reduce(
          (sum, rect) =>
            sum + (rect.maxX - rect.minX) * (rect.maxY - rect.minY),
          0,
        ) ?? mask.width * mask.height),
    ]),
  );
  const budget = { remaining: MAX_WORK };
  const intersection = createOptimizationIntersection(penalty, budget);
  // A replacement must cover the entire visible contribution to the target,
  // not just its center or the opaque core of the old picture.
  const entries: {
    placement: FillPlacement;
    bounds: WorldRect;
    active: boolean;
  }[] = [];
  for (const placement of result.placements) {
    if (placement.mask !== smallest.mask) continue;
    const footprint = translateRect(
      { minX: 0, minY: 0, maxX: smallest.width, maxY: smallest.height },
      placement.position,
    );
    const points: Position[] = [];
    for (const [outer] of area) {
      if (!spendOptimizationWork(budget, outer.length)) return result;
      const clipped = clipToRect(outer, footprint);
      if (polygonArea(clipped) > EPSILON) points.push(...clipped);
    }
    if (points.length)
      entries.push({
        placement,
        bounds: getPolygonBounds(points),
        active: true,
      });
  }
  entries.sort((a, b) => a.bounds.minX - b.bounds.minX);
  const replacements: FillPlacement[] = [];
  const anchors = [...entries].sort((a, b) => b.bounds.maxY - a.bounds.maxY);
  for (const entry of anchors) {
    if (budget.remaining <= 0) break;
    if (!entry.active) continue;
    const { bounds } = entry;
    let best: { placement: FillPlacement; covered: typeof entries } | undefined;
    for (const mask of sorted) {
      if (coreArea(mask) <= coreArea(smallest) || budget.remaining <= 0) break;
      // The lower edge follows the grass; excess height can extend into sky.
      const y = bounds.maxY - mask.core.maxY;
      for (const x of [
        bounds.minX - mask.core.minX,
        bounds.maxX - mask.core.maxX,
      ]) {
        const position = { x, y };
        const core = translateRect(mask.core, position);
        const covered: typeof entries = [];
        // Locate the local run, including staggered rows on slopes.
        let first = 0,
          last = entries.length;
        while (first < last) {
          const mid = (first + last) >>> 1;
          if (entries[mid].bounds.minX < core.minX - EPSILON) first = mid + 1;
          else last = mid;
        }
        for (let i = first; i < entries.length; i++) {
          const other = entries[i];
          if (other.bounds.minX >= core.maxX || !spendOptimizationWork(budget))
            break;
          if (
            other.active &&
            other.bounds.maxX <= core.maxX + EPSILON &&
            other.bounds.minY >= core.minY - EPSILON &&
            other.bounds.maxY <= core.maxY + EPSILON
          )
            covered.push(other);
        }
        if (covered.length <= (best?.covered.length ?? 1)) continue;
        const spill = intersection(
          translateRect(
            { minX: 0, minY: 0, maxX: mask.width, maxY: mask.height },
            position,
          ),
        );
        if (spill === undefined) break;
        // A conservative footprint check is sufficient; a visible-run
        // check additionally permits transparent corners.
        if (spill > EPSILON) {
          if (
            !mask.visible ||
            spill > transparentArea.get(mask)! + EPSILON ||
            !mask.visible.every(
              (rect) =>
                (intersection(translateRect(rect, position)) ?? Infinity) <=
                EPSILON,
            )
          )
            continue;
        }
        best = { placement: { mask: mask.mask, position }, covered };
      }
    }
    if (best) {
      for (const other of best.covered) other.active = false;
      replacements.push(best.placement);
    }
  }
  if (!replacements.length) return result;
  const removed = new Set(
    entries.filter((entry) => !entry.active).map((entry) => entry.placement),
  );
  return {
    placements: [
      ...result.placements.filter((p) => !removed.has(p)),
      ...replacements,
    ],
  };
}

function translateRect(rect: WorldRect, { x, y }: Position): WorldRect {
  return {
    minX: rect.minX + x,
    maxX: rect.maxX + x,
    minY: rect.minY + y,
    maxY: rect.maxY + y,
  };
}

// Rectangle difference decomposes into at most four disjoint rectangles.
function subtractRectInto(
  rect: WorldRect,
  other: WorldRect,
  output: WorldRect[],
) {
  const minX = Math.max(rect.minX, other.minX);
  const minY = Math.max(rect.minY, other.minY);
  const maxX = Math.min(rect.maxX, other.maxX);
  const maxY = Math.min(rect.maxY, other.maxY);
  if (maxX <= minX || maxY <= minY) {
    output.push(rect);
    return;
  }
  if (minX > rect.minX) output.push({ ...rect, maxX: minX });
  if (rect.maxX > maxX) output.push({ ...rect, minX: maxX });
  if (minY > rect.minY)
    output.push({ minX, maxX, minY: rect.minY, maxY: minY });
  if (rect.maxY > maxY)
    output.push({ minX, maxX, minY: maxY, maxY: rect.maxY });
}

function createOptimizationIntersection(
  area: FillArea,
  budget: OptimizationBudget,
) {
  const ringBounds = new Map<Position[], WorldRect>();
  const clippedArea = createRectIntersectionArea();
  return (rect: WorldRect): number | undefined => {
    let total = 0;
    for (const polygon of area) {
      for (const [index, ring] of polygon.entries()) {
        if (!spendOptimizationWork(budget)) return;
        let bounds = ringBounds.get(ring);
        if (!bounds) {
          if (!spendOptimizationWork(budget, ring.length)) return;
          bounds = getPolygonBounds(ring);
          ringBounds.set(ring, bounds);
        }
        if (
          rect.maxX <= bounds.minX ||
          rect.minX >= bounds.maxX ||
          rect.maxY <= bounds.minY ||
          rect.minY >= bounds.maxY
        ) {
          continue;
        }
        if (!spendOptimizationWork(budget, ring.length)) return;
        total += (index === 0 ? 1 : -1) * clippedArea(ring, rect);
      }
    }
    return Math.max(0, total);
  };
}

export function hasNoProtectedSpill(
  placements: FillPlacement[],
  masks: FillMask[],
  penalty: FillArea,
) {
  return (
    measureProtectedSpill(placements, masks, penalty, EPSILON, true) <= EPSILON
  );
}

/** Conservative visible-spill score: overlapping footprint rectangles may be
 * counted more than once. Used to compare experimental Grass plans. */
export function measureProtectedSpill(
  placements: FillPlacement[],
  masks: FillMask[],
  penalty: FillArea,
  stopAbove = Infinity,
  largestOnly = false,
  maxPerPlacement = Infinity,
) {
  if (!penalty.length) return 0;
  const budget = { remaining: MAX_OPTIMIZATION_WORK };
  const intersection = createOptimizationIntersection(penalty, budget);
  const byName = new Map(masks.map((mask) => [mask.mask, mask]));
  let total = 0;
  for (const { mask: name, position } of placements) {
    const mask = byName.get(name)!;
    let placementSpill = 0;
    // Missing visible runs can mean a complex mask; its bounds are conservative.
    const visible = mask.visible ?? [
      { minX: 0, minY: 0, maxX: mask.width, maxY: mask.height },
    ];
    for (const rect of visible) {
      if (!spendOptimizationWork(budget)) return Infinity;
      const spill = intersection(translateRect(rect, position));
      if (spill === undefined) return Infinity;
      placementSpill += spill;
      if (placementSpill > maxPerPlacement) return Infinity;
      total = largestOnly ? Math.max(total, spill) : total + spill;
      if (total > stopAbove) return total;
    }
  }
  return total;
}

function coreArea(mask: FillMask) {
  return (mask.core.maxX - mask.core.minX) * (mask.core.maxY - mask.core.minY);
}
function cross(a: Position, b: Position, c: Position) {
  return (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
}
export function polygonArea(vertices: Position[]) {
  if (vertices.length < 3) return 0;
  const origin = vertices[0];
  let area = 0;
  for (let i = 1; i < vertices.length - 1; i++)
    area += cross(origin, vertices[i], vertices[i + 1]);
  return Math.abs(area) / 2;
}

// Calculate intersection area directly without constructing clipped polygons.
// Precompute nonvertical edges once per ring because each fill tests many
// candidate rectangles against the same geometry.
function createRectIntersectionArea() {
  const cache = new Map<Position[], Float64Array>();
  return (vertices: Position[], rect: WorldRect) => {
    let edges = cache.get(vertices);
    if (!edges) {
      const packed: number[] = [];
      let previous = vertices[vertices.length - 1];
      for (const current of vertices) {
        const dx = current.x - previous.x;
        // Vertical edges have no contribution to the y dx integral.
        if (dx !== 0)
          packed.push(
            Math.min(previous.x, current.x),
            Math.max(previous.x, current.x),
            previous.x,
            previous.y,
            dx,
            current.y - previous.y,
          );
        previous = current;
      }
      edges = new Float64Array(packed);
      cache.set(vertices, edges);
    }
    // Green's theorem: integrate y dx along edges after projecting onto
    // the rectangle. Outside pieces project to its boundary, preserving
    // the winding-number area of the intersection.
    const height = rect.maxY - rect.minY;
    let area = 0;
    for (let i = 0; i < edges.length; i += 6) {
      const left = Math.max(rect.minX, edges[i]);
      const right = Math.min(rect.maxX, edges[i + 1]);
      if (right <= left) continue;
      const x = edges[i + 2],
        y = edges[i + 3],
        dx = edges[i + 4],
        dy = edges[i + 5];
      let average: number;
      if (dy === 0) {
        average = Math.min(height, Math.max(0, y - rect.minY));
      } else {
        const a = y + ((left - x) / dx) * dy - rect.minY;
        const b = y + ((right - x) / dx) * dy - rect.minY;
        const low = Math.min(a, b),
          high = Math.max(a, b);
        // Mean height of a linear edge clamped to [0, height]: integrate
        // the trapezoid (or triangle) plus any saturated horizontal part.
        average = 0;
        if (low >= height) average = height;
        else if (high > 0) {
          if (low >= 0 && high <= height) average = (a + b) / 2;
          else if (low < 0 && high <= height)
            average = (high * high) / (2 * (high - low));
          else if (low >= 0)
            average = height - (height - low) ** 2 / (2 * (high - low));
          else average = (height * (high - height / 2)) / (high - low);
        }
      }
      area += (dx > 0 ? 1 : -1) * (right - left) * average;
    }
    return Math.abs(area);
  };
}

// Sutherland–Hodgman clipping against a rectangle; signed area also accounts
// for the boundary bridges produced when a concave intersection is disconnected.
function clipToRect(vertices: Position[], rect: WorldRect): Position[] {
  let result = vertices;
  for (const [axis, limit, direction] of [
    ["x", rect.minX, 1],
    ["x", rect.maxX, -1],
    ["y", rect.minY, 1],
    ["y", rect.maxY, -1],
  ] as const) {
    const input = result;
    result = [];
    if (!input.length) break;
    let previous = input[input.length - 1];
    for (const current of input) {
      const currentInside = (current[axis] - limit) * direction >= 0;
      const previousInside = (previous[axis] - limit) * direction >= 0;
      if (currentInside !== previousInside) {
        const t = (limit - previous[axis]) / (current[axis] - previous[axis]);
        result.push({
          x: previous.x + t * (current.x - previous.x),
          y: previous.y + t * (current.y - previous.y),
        });
      }
      if (currentInside) result.push(current);
      previous = current;
    }
  }
  return result;
}
