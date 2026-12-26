import { describe, expect, it } from "vitest";
import { Clip, Gravity, type Picture, type Polygon } from "../elma-types";
import type { EditorState } from "../editor-state";
import {
  emptyLayerControls,
  layerDistanceScope,
  layerTypeScope,
} from "../layer-controls";
import { defaultLevelVisibility } from "../level-visibility";
import { findPolygonContentsSelection } from "../edit-mode/tools/area-selection";
import {
  correctPolygonWinding,
  isPolygonClockwise,
  isPointStrictlyInPolygon,
  isPolygonWithinPolygon,
} from "./polygon-helpers";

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

    expect(
      isPolygonClockwise(correctPolygonWinding(outer, polygons).vertices),
    ).toBe(false);
    expect(
      isPolygonClockwise(correctPolygonWinding(hole, polygons).vertices),
    ).toBe(true);
    expect(
      isPolygonClockwise(correctPolygonWinding(island, polygons).vertices),
    ).toBe(false);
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
    expect(
      isPolygonClockwise(correctPolygonWinding(concave, polygons).vertices),
    ).toBe(false);
    expect(
      isPolygonClockwise(correctPolygonWinding(inner, polygons).vertices),
    ).toBe(true);
  });
});

describe("Polygon contents selection geometry", () => {
  const outer = rectangle(0, 10).vertices;
  const concave = [
    { x: 0, y: 0 },
    { x: 10, y: 0 },
    { x: 10, y: 3 },
    { x: 3, y: 3 },
    { x: 3, y: 10 },
    { x: 0, y: 10 },
  ];

  it("selects anchors strictly inside, independent of winding", () => {
    for (const boundary of [outer, [...outer].reverse()]) {
      expect(isPointStrictlyInPolygon({ x: 5, y: 5 }, boundary)).toBe(true);
      expect(isPointStrictlyInPolygon({ x: 5, y: 0 }, boundary)).toBe(false);
      expect(isPointStrictlyInPolygon({ x: 10, y: 5 }, boundary)).toBe(false);
      expect(isPointStrictlyInPolygon({ x: 0, y: 0 }, boundary)).toBe(false);
      expect(isPointStrictlyInPolygon({ x: 11, y: 5 }, boundary)).toBe(false);
    }
    expect(isPointStrictlyInPolygon({ x: 5, y: 5 }, concave)).toBe(false);
  });

  it("includes wholly contained polygons even when they touch the outline", () => {
    expect(isPolygonWithinPolygon(rectangle(1, 2).vertices, outer)).toBe(true);
    expect(isPolygonWithinPolygon(rectangle(0, 2).vertices, outer)).toBe(true);
    expect(isPolygonWithinPolygon(rectangle(8, 12).vertices, outer)).toBe(
      false,
    );
    expect(isPolygonWithinPolygon(rectangle(10, 12).vertices, outer)).toBe(
      false,
    );
  });

  it("rejects an edge crossing outside a concave boundary despite its endpoints being inside", () => {
    const crossing = [
      { x: 1, y: 1 },
      { x: 8, y: 2 },
      { x: 2, y: 8 },
    ];
    expect(isPolygonWithinPolygon(crossing, concave)).toBe(false);
    expect(isPolygonWithinPolygon(rectangle(1, 2).vertices, concave)).toBe(
      true,
    );
    expect(isPolygonWithinPolygon(crossing.slice(1), concave)).toBe(false);
  });

  it("includes a contained grass segment but not a crossing segment", () => {
    expect(
      isPolygonWithinPolygon(
        [
          { x: 1, y: 1 },
          { x: 2, y: 5 },
        ],
        concave,
      ),
    ).toBe(true);
    expect(
      isPolygonWithinPolygon(
        [
          { x: 1, y: 1 },
          { x: 5, y: 5 },
        ],
        concave,
      ),
    ).toBe(false);
  });
});

describe("Polygon contents selection", () => {
  it("selects whole nested polygons and anchor positions while honoring hidden and locked layers", () => {
    const outer = rectangle(0, 10);
    const inner = rectangle(1, 2);
    const grass = rectangle(3, 4, true);
    const crossing = rectangle(8, 12);
    const apple = {
      position: { x: 5, y: 5 },
      animation: 1 as const,
      gravity: Gravity.None,
    };
    const killer = { x: 6, y: 6 };
    const boundaryFlower = { x: 0, y: 6 };
    const picture = (x: number, distance: number): Picture => ({
      name: "tree",
      texture: "",
      mask: "",
      position: { x, y: 5 },
      distance,
      clip: Clip.Unclipped,
    });
    const artwork = picture(9.9, 100);
    const lockedArtwork = picture(5, 200);
    const outsideArtwork = picture(-0.1, 100);
    const state = {
      polygons: [outer, inner, grass, crossing],
      apples: [apple],
      killers: [killer],
      flowers: [boundaryFlower],
      start: { x: 20, y: 20 },
      pictures: [artwork, lockedArtwork, outsideArtwork],
      levelVisibility: defaultLevelVisibility,
      layerControls: emptyLayerControls,
    } as EditorState;

    const all = findPolygonContentsSelection(state, outer);
    expect(all.selectedVertices.map(({ polygon }) => polygon)).toEqual([
      ...outer.vertices.map(() => outer),
      ...inner.vertices.map(() => inner),
      ...grass.vertices.map(() => grass),
    ]);
    expect(all.selectedObjects).toEqual([apple.position, killer]);
    expect(all.selectedPictures).toEqual([
      artwork.position,
      lockedArtwork.position,
    ]);

    const restricted = findPolygonContentsSelection(
      {
        ...state,
        layerControls: {
          visibility: [
            { scope: layerTypeScope("grassVertices"), enabled: false },
          ],
          selection: [
            { scope: layerTypeScope("killers"), enabled: false },
            { scope: layerDistanceScope(200), enabled: false },
          ],
        },
      },
      outer,
    );
    expect(restricted.selectedVertices).toEqual(
      all.selectedVertices.filter(({ polygon }) => polygon !== grass),
    );
    expect(restricted.selectedObjects).toEqual([apple.position]);
    expect(restricted.selectedPictures).toEqual([artwork.position]);
  });
});
