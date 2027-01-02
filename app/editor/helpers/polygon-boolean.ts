import polygonClipping, {
  type Polygon as ClippingPolygon,
} from "polygon-clipping";
import type { Polygon } from "~/editor/elma-types";
import type { ConnectedPipe } from "./pipe-connection";
import { isPolygonWithinPolygon } from "./polygon-helpers";

export type PolygonOperation = "union" | "subtract" | "intersect" | "exclude";
export type PolygonOperationResult =
  | { status: "ready"; polygons: Polygon[]; touchingVertices?: boolean }
  | { status: "no-overlap" | "invalid" };

/** Work on enclosed areas; Elma represents holes as separate nested rings. */
export function applyPolygonOperation(
  operation: PolygonOperation,
  first: Polygon,
  second: Polygon,
): PolygonOperationResult {
  if (
    [first, second].some(
      (polygon) =>
        polygon.grass ||
        polygon.vertices.length < 3 ||
        polygon.vertices.some(
          ({ x, y }) => !Number.isFinite(x) || !Number.isFinite(y),
        ),
    )
  )
    return { status: "invalid" };

  const toRing = (polygon: Polygon): ClippingPolygon => [
    polygon.vertices.map(({ x, y }) => [x, y]),
  ];
  try {
    const a = toRing(first);
    const b = toRing(second);
    const overlap = polygonClipping.intersection(a, b);
    // Point/edge contact alone is not an overlapping area.
    if (!overlap.length) return { status: "no-overlap" };
    const result =
      operation === "intersect"
        ? overlap
        : operation === "union"
          ? polygonClipping.union(a, b)
          : operation === "exclude"
            ? polygonClipping.xor(a, b)
            : polygonClipping.difference(a, b);
    // Exact XOR can produce contours that meet at the former intersections.
    // Preserve the geometry and surface this before committing it.
    const touchingVertices =
      operation === "exclude" &&
      result.some((polygon, i) =>
        result
          .slice(i + 1)
          .some((other) =>
            polygon.some((ring) =>
              other.some((otherRing) =>
                ring.some(([x, y]) =>
                  otherRing.some(
                    ([ox, oy]) =>
                      Math.abs(x - ox) < 0.0000002 &&
                      Math.abs(y - oy) < 0.0000002,
                  ),
                ),
              ),
            ),
          ),
      );
    return {
      status: "ready",
      ...(touchingVertices ? { touchingVertices: true } : {}),
      polygons: result.flatMap((polygon) =>
        polygon.map((ring) => ({
          grass: false,
          // Clipping closes rings; Elma closes them implicitly.
          vertices: ring.slice(0, -1).map(([x, y]) => ({ x, y })),
        })),
      ),
    };
  } catch {
    // Numerical failures must never partially change the level.
    return { status: "invalid" };
  }
}

// Keep the enclosing contour and nested islands of merged contours intact.
// Edge-only unions are allowed exclusively at the explicitly snapped cap.
export function mergePipePolygon(
  pipe: Polygon,
  polygons: Polygon[],
  eligible: (polygon: Polygon) => boolean,
  connection?: ConnectedPipe,
): { polygons: Polygon[]; merged: Polygon[] } | undefined {
  const toRing = (polygon: Polygon): ClippingPolygon => [
    polygon.vertices.map(({ x, y }) => [x, y]),
  ];
  const draft = toRing(connection?.pipeForUnion ?? pipe);
  const targetRing = (polygon: Polygon) =>
    toRing(
      polygon === connection?.target ? connection.targetForUnion : polygon,
    );
  const targets: Polygon[] = [];
  try {
    for (const candidate of polygons) {
      if (
        candidate.grass ||
        candidate.vertices.length < 3 ||
        !eligible(candidate)
      )
        continue;
      const ring = targetRing(candidate);
      if (candidate === connection?.target) {
        // Shared edge contact produces one region; point contact does not.
        if (polygonClipping.union(draft, ring).length === 1)
          targets.push(candidate);
        continue;
      }
      if (!polygonClipping.intersection(draft, ring).length) continue;
      if (isPolygonWithinPolygon(pipe.vertices, candidate.vertices)) continue;
      targets.push(candidate);
    }
    if (!targets.length) return undefined;
    const outerTargets = targets.filter(
      (candidate) =>
        !targets.some(
          (other) =>
            other !== candidate &&
            isPolygonWithinPolygon(candidate.vertices, other.vertices),
        ),
    );
    if (!outerTargets.length) return undefined;
    const result = polygonClipping.union(
      draft,
      ...outerTargets.map(targetRing),
    );
    if (result.length !== 1) return undefined;
    const merged = result[0].map((ring) => ({
      grass: false,
      vertices: ring.slice(0, -1).map(([x, y]) => ({ x, y })),
    }));
    const removed = new Set(outerTargets);
    const first = outerTargets[0];
    return {
      polygons: polygons.flatMap((polygon) =>
        polygon === first ? merged : removed.has(polygon) ? [] : [polygon],
      ),
      merged,
    };
  } catch {
    return undefined;
  }
}
