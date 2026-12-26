import type { Polygon, Position } from "../elma-types";
import { buildPolygonPath } from "../render/world-geometry";
import { getClosestPointOnLineSegment } from "./coordinate-helpers";

const POSITION_EPSILON = 1e-10;
let cachedGroundRegionPath: Path2D | null = null;
let cachedGroundRegionPathPolygons: Polygon[] | null = null;
let groundRegionPathContext: CanvasRenderingContext2D | null | undefined;

export function isPolygonClockwise(vertices: Position[]): boolean {
  let sum = 0;
  for (let i = 0; i < vertices.length; i++) {
    const current = vertices[i];
    const next = vertices[(i + 1) % vertices.length];
    sum += (next.x - current.x) * (next.y + current.y);
  }
  return sum > 0;
}

// Helper function to determine if a polygon should be ground based on winding rule
export function shouldPolygonBeGround(
  polygon: Polygon,
  allPolygons: Polygon[],
): boolean | undefined {
  // Classic determines nesting using the first vertex of the polygon,
  // excluding the polygon itself and decorative grass.
  const point = polygon.vertices[0];
  if (!point) return true;
  let containmentCount = 0;
  for (const other of allPolygons) {
    if (other === polygon || other.grass) continue;
    const inside = isPointOnPolygonBoundary(point, other.vertices)
      ? resolveBoundaryContainment(polygon.vertices, other.vertices)
      : isPointInPolygon(point, other.vertices);
    if (inside === undefined) return undefined;
    if (inside) containmentCount++;
  }
  return containmentCount % 2 === 0;
}

function resolveBoundaryContainment(
  vertices: Position[],
  boundary: Position[],
): boolean | undefined {
  // The first vertex is on the boundary. The remaining vertices can resolve
  // nesting if at least one is off the boundary and they agree on the side.
  let inside: boolean | undefined;
  for (let index = 1; index < vertices.length; index++) {
    const point = vertices[index];
    if (isPointOnPolygonBoundary(point, boundary)) continue;
    const pointInside = isPointInPolygon(point, boundary);
    if (inside !== undefined && inside !== pointInside) return undefined;
    inside = pointInside;
  }
  return inside;
}

function isPointOnPolygonBoundary(point: Position, vertices: Position[]) {
  return vertices.some((start, index) => {
    const end = vertices[(index + 1) % vertices.length];
    if (
      point.x < Math.min(start.x, end.x) - POSITION_EPSILON ||
      point.x > Math.max(start.x, end.x) + POSITION_EPSILON ||
      point.y < Math.min(start.y, end.y) - POSITION_EPSILON ||
      point.y > Math.max(start.y, end.y) + POSITION_EPSILON
    ) {
      return false;
    }
    const closest = getClosestPointOnLineSegment(point, start, end);
    return (
      Math.hypot(point.x - closest.x, point.y - closest.y) < POSITION_EPSILON
    );
  });
}

/** Object and artwork anchors on the outline are not inside the area. */
export function isPointStrictlyInPolygon(
  point: Position,
  vertices: Position[],
): boolean {
  return (
    isPointInPolygon(point, vertices) &&
    !isPointOnPolygonBoundary(point, vertices)
  );
}

/** A whole polygon must fit, including edges through concave regions.
 * Boundary contact is allowed; crossing outside is not. */
export function isPolygonWithinPolygon(
  vertices: Position[],
  boundary: Position[],
): boolean {
  if (vertices.length < 2 || boundary.length < 3) return false;
  const contains = (point: Position) =>
    isPointInPolygon(point, boundary) ||
    isPointOnPolygonBoundary(point, boundary);
  if (!vertices.every(contains)) return false;

  return vertices.every((from, index) => {
    const to = vertices[(index + 1) % vertices.length];
    const dx = to.x - from.x;
    const dy = to.y - from.y;
    const cuts = [0, 1];
    // Split at boundary crossings, including contacts at concave vertices,
    // then check each open interval rather than only checking endpoints.
    for (let i = 0; i < boundary.length; i++) {
      const a = boundary[i];
      const b = boundary[(i + 1) % boundary.length];
      const ex = b.x - a.x;
      const ey = b.y - a.y;
      const denominator = dx * ey - dy * ex;
      if (denominator === 0) continue;
      const ax = a.x - from.x;
      const ay = a.y - from.y;
      const t = (ax * ey - ay * ex) / denominator;
      const u = (ax * dy - ay * dx) / denominator;
      if (t > 0 && t < 1 && u >= -POSITION_EPSILON && u <= 1 + POSITION_EPSILON)
        cuts.push(t);
    }
    cuts.sort((a, b) => a - b);
    return cuts.slice(1).every((end, i) => {
      const t = (cuts[i] + end) / 2;
      return contains({ x: from.x + t * dx, y: from.y + t * dy });
    });
  });
}

export function correctPolygonWinding(
  polygon: Polygon,
  allPolygons: Polygon[],
) {
  // Calculate winding and ground/sky determination
  const isClockwise = isPolygonClockwise(polygon.vertices);
  const shouldBeGround = shouldPolygonBeGround(polygon, allPolygons);

  // LEV winding follows Classic: outer air rings and nested ground rings
  // alternate orientation. The original internal levels establish the file convention.
  const vertices =
    shouldBeGround === isClockwise
      ? [...polygon.vertices].reverse()
      : [...polygon.vertices];
  return { ...polygon, vertices };
}

export function correctPolygonPrecision(polygon: Polygon) {
  const vertices = polygon.vertices.map((pos) => correctVertexPrecision(pos));
  return { ...polygon, vertices };
}

export function isWorldPointInGroundRegion(
  point: Position,
  polygons: Polygon[],
): boolean {
  if (polygons.length === 0) return true;
  if (typeof Path2D !== "undefined") {
    const groundPath = getCachedGroundRegionPath(polygons);
    const context = getGroundRegionHitTestContext();
    if (context) {
      const isPointInPath = (
        context as unknown as {
          isPointInPath: (
            path: Path2D,
            x: number,
            y: number,
            fillRule?: CanvasFillRule,
          ) => boolean;
        }
      ).isPointInPath;
      if (typeof isPointInPath === "function") {
        return !isPointInPath.call(
          context,
          groundPath,
          point.x,
          point.y,
          "evenodd",
        );
      }
    }
  }

  let containmentCount = 0;
  for (const polygon of polygons) {
    if (polygon.grass) continue;
    if (isPointInPolygon(point, polygon.vertices)) {
      containmentCount += 1;
    }
  }

  // Even parity => ground; odd parity => sky.
  return containmentCount % 2 === 0;
}

function getGroundRegionHitTestContext() {
  if (groundRegionPathContext !== undefined) {
    return groundRegionPathContext;
  }

  if (typeof document !== "undefined") {
    const canvas = document.createElement("canvas");
    const context = canvas.getContext("2d");
    if (context) {
      groundRegionPathContext = context;
      return context;
    }
  }

  const offscreenCanvas = (
    globalThis as {
      OffscreenCanvas?: {
        new (
          width: number,
          height: number,
        ): { getContext: (type: string) => any };
      };
    }
  ).OffscreenCanvas;
  if (offscreenCanvas) {
    const canvas = new offscreenCanvas(1, 1);
    const context = canvas.getContext("2d") as CanvasRenderingContext2D | null;
    if (context) {
      groundRegionPathContext = context;
      return context;
    }
  }

  groundRegionPathContext = null;
  return null;
}

function getCachedGroundRegionPath(polygons: Polygon[]): Path2D {
  if (cachedGroundRegionPathPolygons === polygons && cachedGroundRegionPath) {
    return cachedGroundRegionPath;
  }

  const groundPath = buildPolygonPath(polygons);
  cachedGroundRegionPath = groundPath;
  cachedGroundRegionPathPolygons = polygons;
  return groundPath;
}

// Ensure coordinates are floating point (not integers)
export function correctVertexPrecision(pos: Position) {
  return {
    x: Number.isInteger(pos.x) ? parseFloat(pos.x.toFixed(1)) : pos.x,
    y: Number.isInteger(pos.y) ? parseFloat(pos.y.toFixed(1)) : pos.y,
  };
}

// Use a small set of strategic sample points for accuracy while maintaining performance
// Center + one point per edge (midpoint) provides good coverage without excessive checks
function computePolygonSamples(polygon: Polygon) {
  const center = getPolygonCenter(polygon.vertices);
  const samplePoints: Position[] = [center];

  // Add midpoint of each edge for better accuracy
  for (let i = 0; i < polygon.vertices.length; i++) {
    const current = polygon.vertices[i];
    const next = polygon.vertices[(i + 1) % polygon.vertices.length];
    samplePoints.push({
      x: (current.x + next.x) / 2,
      y: (current.y + next.y) / 2,
    });
  }
  return samplePoints;
}

// Helper function to get the center of a polygon
function getPolygonCenter(vertices: Position[]): Position {
  const sumX = vertices.reduce((sum, v) => sum + v.x, 0);
  const sumY = vertices.reduce((sum, v) => sum + v.y, 0);
  return {
    x: sumX / vertices.length,
    y: sumY / vertices.length,
  };
}

// Helper function to check if a point is inside a polygon with improved precision
export function isPointInPolygon(
  point: Position,
  vertices: Position[],
): boolean {
  if (vertices.length < 3) return false;

  let inside = false;
  const epsilon = POSITION_EPSILON;

  for (let i = 0, j = vertices.length - 1; i < vertices.length; j = i++) {
    const xi = vertices[i].x;
    const yi = vertices[i].y;
    const xj = vertices[j].x;
    const yj = vertices[j].y;

    // Handle horizontal edges (avoid division by zero)
    if (Math.abs(yj - yi) < epsilon) {
      // Horizontal edge - check if point is on the edge
      if (Math.abs(point.y - yi) < epsilon) {
        const minX = Math.min(xi, xj);
        const maxX = Math.max(xi, xj);
        if (point.x >= minX - epsilon && point.x <= maxX + epsilon) {
          return true; // Point is on the edge, consider it inside
        }
      }
      continue; // Skip horizontal edges for ray casting
    }

    // Check if the ray intersects this edge
    if (yi > point.y !== yj > point.y) {
      // Calculate intersection x-coordinate
      const intersectX = ((xj - xi) * (point.y - yi)) / (yj - yi) + xi;

      // Use epsilon for floating-point comparison
      if (point.x < intersectX - epsilon) {
        inside = !inside;
      } else if (Math.abs(point.x - intersectX) < epsilon) {
        // Point is exactly on the edge
        return true;
      }
    }
  }

  return inside;
}

// Debug function to help identify polygon orientation issues
export function debugPolygonOrientation(
  polygon: Polygon,
  allPolygons: Polygon[],
): {
  isClockwise: boolean;
  shouldBeGround: boolean | undefined;
  samplePoints: Position[];
  containmentResults: Array<{
    point: Position;
    containmentCount: number;
    isGround: boolean;
  }>;
} {
  const isClockwise = isPolygonClockwise(polygon.vertices);
  const samplePoints = computePolygonSamples(polygon);
  const containmentResults = [];

  for (const point of samplePoints) {
    let containmentCount = 0;

    for (const otherPolygon of allPolygons) {
      // Skip the current polygon and grass polygons (grass is decorative only)
      if (otherPolygon === polygon || otherPolygon.grass) continue;
      if (isPointInPolygon(point, otherPolygon.vertices)) {
        containmentCount++;
      }
    }

    const isGround = containmentCount % 2 === 0;
    containmentResults.push({ point, containmentCount, isGround });
  }

  const shouldBeGround = shouldPolygonBeGround(polygon, allPolygons);

  return {
    isClockwise,
    shouldBeGround,
    samplePoints,
    containmentResults,
  };
}
