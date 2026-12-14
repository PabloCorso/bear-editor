import { describe, expect, it } from "vitest";
import type { Polygon } from "../elma-types";
import { correctPolygonWinding, isPolygonClockwise } from "./polygon-helpers";

function rectangle(min: number, max: number, grass = false): Polygon {
  return {
    grass,
    vertices: [
      { x: min, y: min },
      { x: max, y: min },
      { x: max, y: max },
      { x: min, y: max },
    ],
  };
}

describe("Classic polygon winding", () => {
  it("alternates winding by nesting depth and ignores grass", () => {
    const outer = rectangle(-20, 20);
    const hole = rectangle(-10, 10);
    const island = rectangle(-5, 5);
    const grass = rectangle(-30, 30, true);
    const polygons = [outer, hole, island, grass];

    expect(isPolygonClockwise(correctPolygonWinding(outer, polygons).vertices)).toBe(false);
    expect(isPolygonClockwise(correctPolygonWinding(hole, polygons).vertices)).toBe(true);
    expect(isPolygonClockwise(correctPolygonWinding(island, polygons).vertices)).toBe(false);
    expect(outer.vertices).toEqual(rectangle(-20, 20).vertices);
  });

  it("uses the boundary of a concave polygon rather than its centroid", () => {
    const concave: Polygon = {
      grass: false,
      vertices: [
        { x: 0, y: 0 },
        { x: 10, y: 0 },
        { x: 10, y: 3 },
        { x: 3, y: 3 },
        { x: 3, y: 10 },
        { x: 0, y: 10 },
      ],
    };
    const inner = rectangle(1, 2);
    const polygons = [concave, inner];
    expect(isPolygonClockwise(correctPolygonWinding(concave, polygons).vertices)).toBe(false);
    expect(isPolygonClockwise(correctPolygonWinding(inner, polygons).vertices)).toBe(true);
  });
});
