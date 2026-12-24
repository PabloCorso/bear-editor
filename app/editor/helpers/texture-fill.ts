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
  visible?: WorldRect[];
};
export type FillPlacement = { mask: string; position: Position };
export type TextureFillResult = { placements: FillPlacement[]; error?: string };
const PIXEL = ELMA_PIXEL_SCALE;
const MAX_PLACEMENTS = 5000;
const MAX_WORK = 4_000_000;
const MAX_REFINEMENT_WORK = 800_000;
const MAX_VISIBLE_RECTS = 512;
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
    visible: visibleMaskRects(sprite),
    core: {
      minX: (best.minX + 1) * PIXEL,
      minY: (best.minY + 1) * PIXEL,
      maxX: (best.maxX - 1) * PIXEL,
      maxY: (best.maxY - 1) * PIXEL,
    },
  };
}

// Merge visible pixel runs vertically; typical solid or rounded masks need
// only a handful of rectangles. Pathological sprites keep rectangle scoring.
function visibleMaskRects(sprite: MaskPixels): WorldRect[] | undefined {
  const rectangles: WorldRect[] = [];
  let previous = new Map<string, WorldRect>();
  for (let y = 0; y < sprite.height; y++) {
    const current = new Map<string, WorldRect>();
    for (let x = 0; x < sprite.width; ) {
      if (!sprite.pixels[(y * sprite.width + x) * 4 + 3]) {
        x++;
        continue;
      }
      const start = x++;
      while (x < sprite.width && sprite.pixels[(y * sprite.width + x) * 4 + 3])
        x++;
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
  const largest = sorted[0];
  const tileWidth = largest.core.maxX - largest.core.minX;
  const tileHeight = largest.core.maxY - largest.core.minY;
  const bounds = getPolygonBounds(area.flat(2));
  const cols = Math.ceil((bounds.maxX - bounds.minX) / tileWidth);
  const rows = Math.ceil((bounds.maxY - bounds.minY) / tileHeight);
  if (!Number.isFinite(cols * rows) || cols * rows > MAX_PLACEMENTS)
    return fail("This fill would need too many textures.");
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
        total += (i === 0 ? 1 : -1) * polygonArea(clipToRect(ring, rect));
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
  function choose(rect: WorldRect, refine = false): Candidate | undefined {
    const width = rect.maxX - rect.minX,
      height = rect.maxY - rect.minY;
    let fallback: Candidate | undefined;
    let smallestFits = false;
    for (const mask of [...sorted].reverse()) {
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
          clamp(bounds.minX, minX, maxX),
          clamp(bounds.maxX - mask.width, minX, maxX),
          (minX + maxX) / 2,
          minX,
          maxX,
        ]),
      ];
      const ys = [
        ...new Set([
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
      const tried = new Set<string>();
      function tryPosition(x: number, y: number, optional: boolean) {
        const key = `${x},${y}`;
        if (tried.has(key)) return;
        tried.add(key);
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
      tryGrid(xs, ys, refine || (smallestFits && !!fallback));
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
    return smallestFits ? fallback : undefined;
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
  function tighten(rect: WorldRect): WorldRect {
    // Cover the actual target within a boundary cell rather than demanding
    // coverage of empty space. Outer rings give a conservative bounding box.
    let clippedBounds: WorldRect | undefined;
    for (const [outer] of area) {
      refinementWork += outer.length;
      if (refinementWork >= MAX_REFINEMENT_WORK) return rect;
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
  function cover(rect: WorldRect, depth = 0, boundaryDepth = 0): void {
    if (error || alreadyCovered(rect)) return;
    const refining = boundaryDepth > 0;
    const coverage = intersection(rect, area, refining);
    if (!Number.isFinite(coverage) || coverage <= EPSILON) return;
    if (refining) rect = tighten(rect);
    const chosen = choose(rect, refining);
    if (error) return;
    if (chosen && (!penalty || chosen.spill <= EPSILON)) {
      add(chosen);
      return;
    }
    if (penalty && chosen && !refining) {
      const tight = tighten(rect);
      if (
        tight.minX !== rect.minX ||
        tight.minY !== rect.minY ||
        tight.maxX !== rect.maxX ||
        tight.maxY !== rect.maxY
      ) {
        rect = tight;
        const fit = choose(rect, true);
        if (fit && fit.spill <= EPSILON) {
          add(fit);
          return;
        }
      }
    }
    // A leaking fallback must never be committed. Split the affected cell
    // further and leave only the unfillable edge uncovered if no mask fits.
    const boundary = refining || !!chosen;
    const width = rect.maxX - rect.minX;
    const height = rect.maxY - rect.minY;
    if (
      boundary &&
      (boundaryDepth >= 6 ||
        Math.max(width, height) <= PIXEL ||
        refinementWork >= MAX_REFINEMENT_WORK)
    )
      return;
    if (depth >= 40) {
      if (!boundary)
        error = "Could not cover this polygon with the available masks.";
      return;
    }
    const alongX = boundary
      ? width >= height
      : width / smallWidth >= height / smallHeight;
    for (const part of split(rect, alongX))
      cover(part, depth + 1, boundary ? boundaryDepth + 1 : 0);
  }
  for (let row = 0; row < rows && !error; row++) {
    for (let col = 0; col < cols && !error; col++) {
      const minX = bounds.minX + col * tileWidth,
        minY = bounds.minY + row * tileHeight;
      cover({
        minX,
        minY,
        maxX: Math.min(minX + tileWidth, bounds.maxX),
        maxY: Math.min(minY + tileHeight, bounds.maxY),
      });
    }
  }
  if (!error && penalty && !placements.length)
    return fail("Cannot fill this area without spilling.");
  return error ? fail(error) : { placements };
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
