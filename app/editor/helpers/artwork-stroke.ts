import type { Position } from "~/editor/elma-types";

export type ArtworkAlignment = "left" | "center" | "right";
export const DEFAULT_ARTWORK_ALIGNMENT: ArtworkAlignment = "center";
const alignments: ArtworkAlignment[] = ["left", "center", "right"];
const EPSILON = 1e-8;

export const strokeDistance = (a: Position, b: Position) =>
  Math.hypot(b.x - a.x, b.y - a.y);

export function cycleArtworkAlignment(
  alignment: ArtworkAlignment | undefined,
  delta: number,
) {
  const index = alignments.indexOf(alignment ?? DEFAULT_ARTWORK_ALIGNMENT);
  return alignments[(index + delta + alignments.length) % alignments.length];
}

export function isClosedArtworkStroke(points: Position[]) {
  return (
    points.length >= 4 &&
    strokeDistance(points[0], points[points.length - 1]) < EPSILON
  );
}

export function getArtworkStrokeInterior(
  points: Position[],
): "left" | "right" | null {
  if (!isClosedArtworkStroke(points)) return null;
  const origin = points[0];
  let area = 0;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1],
      b = points[i];
    area +=
      (a.x - origin.x) * (b.y - origin.y) - (b.x - origin.x) * (a.y - origin.y);
  }
  // World Y increases downwards, so positive area has its interior on the right.
  return Math.abs(area) <= EPSILON ? null : area > 0 ? "right" : "left";
}

export function getArtworkAlignmentLabel(
  alignment: ArtworkAlignment = DEFAULT_ARTWORK_ALIGNMENT,
  points: Position[] = [],
) {
  if (alignment === "center") return "Center";
  const interior = getArtworkStrokeInterior(points);
  if (interior) return alignment === interior ? "Inside" : "Outside";
  return alignment === "left" ? "Left" : "Right";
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
  alignment: ArtworkAlignment = DEFAULT_ARTWORK_ALIGNMENT,
  offset = 0,
  centerSide: "left" | "right" = "right",
): Position {
  const { point, incoming, outgoing } = sample;
  const centered = {
    x: point.x - size.width / 2,
    y: point.y - size.height / 2,
  };
  if ((!incoming && !outgoing) || (alignment === "center" && offset === 0))
    return centered;

  const offsetSide = alignment === "center" ? centerSide : alignment;
  const side = offsetSide === "left" ? 1 : -1;
  // Screen/world Y grows downwards, so left of an eastbound stroke is above it.
  const normal = (direction: Position) => ({
    x: side * direction.y,
    y: -side * direction.x,
  });
  const support = (n: Position) =>
    (alignment === "center"
      ? 0
      : (Math.abs(n.x) * size.width + Math.abs(n.y) * size.height) / 2) +
    offset;
  const n1 = normal(incoming ?? outgoing!);
  const n2 = normal(outgoing ?? incoming!);
  const r1 = support(n1),
    r2 = support(n2);
  const determinant = n1.x * n2.y - n1.y * n2.x;
  let shift = { x: n2.x * r2, y: n2.y * r2 };

  if (Math.abs(determinant) > EPSILON) {
    // Meet both offset lines at a join, keeping the axis-aligned footprint
    // tangent to both segments instead of rotating the artwork.
    const join = {
      x: (r1 * n2.y - r2 * n1.y) / determinant,
      y: (n1.x * r2 - n2.x * r1) / determinant,
    };
    // Avoid distant objects at near reversals / tight turns.
    if (
      Math.hypot(join.x, join.y) <=
      2 * (Math.hypot(size.width, size.height) + Math.abs(offset))
    )
      shift = join;
  }
  return { x: centered.x + shift.x, y: centered.y + shift.y };
}
