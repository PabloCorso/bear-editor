import type { Position } from "~/editor/elma-types";

import {
  artworkAnchors,
  normalizeArtworkAnchor,
  type ArtworkAnchor,
} from "./artwork-anchor";
const EPSILON = 1e-8;

export const strokeDistance = (a: Position, b: Position) =>
  Math.hypot(b.x - a.x, b.y - a.y);

export function cycleArtworkAlignment(
  alignment: ArtworkAnchor | undefined,
  delta: number,
) {
  const index = artworkAnchors.findIndex(
    (anchor) => anchor.value === normalizeArtworkAnchor(alignment),
  );
  return artworkAnchors[
    (index + delta + artworkAnchors.length) % artworkAnchors.length
  ].value;
}

export function isClosedArtworkStroke(points: Position[]) {
  return (
    points.length >= 4 &&
    strokeDistance(points[0], points[points.length - 1]) < EPSILON
  );
}

type Dimensions = { width: number; height: number };
type Sample = { point: Position; incoming?: Position; outgoing?: Position };

function tangent(a: Position, b: Position): Position {
  const length = strokeDistance(a, b);
  return { x: (b.x - a.x) / length, y: (b.y - a.y) / length };
}

// Generate samples with their actual path tangents, including both directions
// at explicit vertices. Freehand spacing accumulates across input events.
export function sampleArtworkStroke(
  points: Position[],
  step: number,
  mode: "stamp" | "line" | "draw",
  limit: number,
): Sample[] {
  if (!points.length || limit <= 0 || !Number.isFinite(step) || step <= 0)
    return [];
  const path = points.filter(
    (point, i) => !i || strokeDistance(point, points[i - 1]) > EPSILON,
  );
  if (path.length === 1) return [{ point: path[0] }];
  const closed = isClosedArtworkStroke(path);
  const directions = path.slice(1).map((point, i) => tangent(path[i], point));
  const vertex = (i: number): Sample => ({
    point: path[i],
    incoming: directions[i - 1] ?? (closed ? directions.at(-1) : undefined),
    outgoing: directions[i] ?? (closed ? directions[0] : undefined),
  });
  const result = [vertex(0)];
  let untilNext = step;

  for (let i = 1; i < path.length && result.length < limit; i++) {
    const a = path[i - 1],
      b = path[i];
    const length = strokeDistance(a, b);
    const direction = directions[i - 1];
    for (
      let offset = untilNext;
      offset < length - EPSILON && result.length < limit;
      offset += step
    ) {
      result.push({
        point: { x: a.x + direction.x * offset, y: a.y + direction.y * offset },
        incoming: direction,
        outgoing: direction,
      });
    }
    const atEndpoint = closed && i === path.length - 1;
    const remainder = (((length - untilNext) % step) + step) % step;
    const onStep =
      Math.abs(length - untilNext) <= EPSILON ||
      (length >= untilNext &&
        (remainder <= EPSILON || step - remainder <= EPSILON));
    if (
      !atEndpoint &&
      result.length < limit &&
      (mode === "line" || onStep || i === path.length - 1)
    ) {
      result.push(vertex(i));
    }
    untilNext = mode === "line" || onStep ? step : step - remainder;
  }
  return result;
}

export function getAlignedArtworkPosition(
  sample: Sample,
  size: Dimensions,
  alignment: ArtworkAnchor = "center",
  offset = 0,
): Position {
  const { point, incoming, outgoing } = sample;
  const anchor =
    artworkAnchors.find((option) => option.value === alignment) ??
    artworkAnchors[0];
  const anchored = {
    x: point.x - size.width * anchor.x,
    y: point.y - size.height * anchor.y,
  };
  if (offset === 0) return anchored;

  // Offset the anchor to the right of the directed path. Before a segment
  // exists, use the same downward normal for the hover and first point.
  const normal = (direction: Position) => ({
    x: -direction.y,
    y: direction.x,
  });
  const n1 = normal(incoming ?? outgoing ?? { x: 1, y: 0 });
  const n2 = normal(outgoing ?? incoming ?? { x: 1, y: 0 });
  const determinant = n1.x * n2.y - n2.x * n1.y;
  let shift = { x: n2.x * offset, y: n2.y * offset };
  if (Math.abs(determinant) > EPSILON) {
    const join = {
      x: (offset * n2.y - offset * n1.y) / determinant,
      y: (n1.x * offset - n2.x * offset) / determinant,
    };
    // Limit the miter at tight turns and near reversals.
    if (Math.hypot(join.x, join.y) <= 2 * Math.abs(offset)) shift = join;
  }
  return { x: anchored.x + shift.x, y: anchored.y + shift.y };
}
