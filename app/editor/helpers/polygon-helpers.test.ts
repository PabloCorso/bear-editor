import { describe, expect, it, vi } from "vitest";
import { createPipePolygon } from "./pipe";
import { createRollerCoasterPolygons } from "./roller-coaster";
import { WHEEL_RADIUS } from "../play-mode/engine/core/constants";
import { findPipeEnd, createConnectedPipe } from "./pipe-connection";
import { mergePipePolygon, applyPolygonOperation } from "./polygon-boolean";
import { Clip, Gravity, type Picture, type Polygon } from "../elma-types";
import type { EditorState } from "../editor-state";
import { createEditorStore } from "../editor-store";
import { syncEditorPreferencesToLocalStorage } from "../editor-preferences";
import {
  snapToGrid,
  snapGridTranslation,
  normalizeGridSettings,
} from "../grid";
import {
  SelectTool,
  type SelectToolState,
} from "../edit-mode/tools/select-tool";
import { VertexTool } from "../edit-mode/tools/vertex-tool";
import { ShapeTool } from "../edit-mode/tools/shape-tool";
import { buildEditorWorldScene } from "../edit-mode/scene/editor-scene-builder";
import { getCachedTriangulation } from "../render/webgl-geometry";
import {
  getEditorGrassBatches,
  getEditorGrassPlacements,
  type EditorGrassAssets,
} from "../render/grass-renderer";
import { normalizeShapeContent, type CustomShape } from "./shapes";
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

  it("handles containment of polygons and grass segments along a concave boundary", () => {
    const crossing = [
      { x: 1, y: 1 },
      { x: 8, y: 2 },
      { x: 2, y: 8 },
    ];
    expect(isPolygonWithinPolygon(crossing, concave)).toBe(false);
    expect(isPolygonWithinPolygon(rectangle(1, 2).vertices, concave)).toBe(
      true,
    );
    // Grass segments can have only two vertices; both containment and
    // deviation through the concave gap still matter.
    expect(isPolygonWithinPolygon(crossing.slice(1), concave)).toBe(false);
    expect(
      isPolygonWithinPolygon(
        [
          { x: 1, y: 1 },
          { x: 2, y: 5 },
        ],
        concave,
      ),
    ).toBe(true);
  });
});

describe("Grid-aligned geometry", () => {
  it("shares the repositioned origin between rendered grid and snapping without moving geometry", () => {
    const store = createEditorStore({ initialToolId: "select" });
    const polygons = [rectangle(0, 4)];
    store.setState({ polygons, zoom: 100 });
    const { setGrid } = store.getState().actions;
    const origin = { x: 0.25, y: -0.5 };
    setGrid({ visible: true, snap: true, size: 1, origin });
    const grid = store.getState().grid;
    const target = snapToGrid({ x: -1.6, y: 0.7 }, grid);
    expect(target).toEqual({ x: -1.75, y: 0.5 });
    expect(snapGridTranslation(origin, { x: 1.1, y: -0.9 }, grid)).toEqual({
      x: 1,
      y: -1,
    });
    const viewportRect = { minX: -3, minY: -3, maxX: 3, maxY: 3 };
    const scene = () =>
      buildEditorWorldScene({
        state: store.getState(),
        viewportRect,
        viewportSize: { width: 600, height: 600 },
      });
    expect(scene().backgroundOverlays).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ type: "line", from: { x: target.x, y: -3 } }),
        expect.objectContaining({ type: "line", from: { x: -3, y: target.y } }),
      ]),
    );
    setGrid({ size: 2 });
    expect(store.getState().grid.origin).toEqual(origin);
    setGrid({ origin: { x: 0, y: 0 } });
    expect(store.getState().polygons).toBe(polygons);
    expect(snapToGrid({ x: -1.6, y: 0.7 }, store.getState().grid)).toEqual({
      x: -2,
      y: 0,
    });
    expect(normalizeGridSettings({ size: 2 }).origin).toEqual({ x: 0, y: 0 });
  });

  it("batches grid preference writes and flushes pending changes when leaving", () => {
    const store = createEditorStore({ initialToolId: "select" });
    const setItem = vi.fn();
    const browserWindow = Object.assign(new EventTarget(), {
      localStorage: { getItem: () => null, setItem },
    });
    const browserDocument = Object.assign(new EventTarget(), {
      visibilityState: "visible",
    });
    vi.stubGlobal("window", browserWindow);
    vi.stubGlobal("document", browserDocument);
    vi.useFakeTimers();
    const stop = syncEditorPreferencesToLocalStorage(store);
    const { setGrid, setMousePosition } = store.getState().actions;
    const lastSavedGrid = () =>
      JSON.parse(setItem.mock.lastCall![1]).preferences.grid;

    try {
      for (let x = 1; x <= 10; x++) {
        setGrid({ origin: { x, y: 0 } });
        vi.advanceTimersByTime(20);
      }
      expect(setItem).not.toHaveBeenCalled();
      // Unrelated pointer updates must not delay preference persistence.
      for (let x = 1; x <= 10; x++) {
        setMousePosition({ x, y: 0 });
        vi.advanceTimersByTime(20);
      }
      expect(setItem).toHaveBeenCalledTimes(1);
      expect(lastSavedGrid().origin).toEqual({ x: 10, y: 0 });

      setGrid({ origin: { x: 11, y: 0 } });
      browserWindow.dispatchEvent(new Event("pagehide"));
      expect(lastSavedGrid().origin).toEqual({ x: 11, y: 0 });

      setGrid({ origin: { x: 12, y: 0 } });
      browserDocument.visibilityState = "hidden";
      browserDocument.dispatchEvent(new Event("visibilitychange"));
      expect(lastSavedGrid().origin).toEqual({ x: 12, y: 0 });

      setGrid({ origin: { x: 0, y: 0 } });
      stop();
      expect(lastSavedGrid().origin).toEqual({ x: 0, y: 0 });
      vi.runAllTimers();
      expect(setItem).toHaveBeenCalledTimes(4);
    } finally {
      stop();
      vi.useRealTimers();
      vi.unstubAllGlobals();
    }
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

describe("AutoGrass surface and level actions", () => {
  it("previews and applies only the continuous run under Ctrl/Cmd, then clears grass with undo", () => {
    const sky: Polygon = {
      grass: false,
      vertices: [
        { x: 0, y: 0 },
        { x: 20, y: 0 },
        { x: 20, y: 8 },
        { x: 15, y: 8 },
        { x: 12, y: 7 },
        { x: 10, y: 7 },
        { x: 10, y: 4 },
        { x: 0, y: 4 },
      ],
    };
    const store = createEditorStore({ initialToolId: "vertex" });
    const tool = new VertexTool(store);
    const picture: Picture = {
      position: { x: 1, y: 2 },
      name: "tree1",
      texture: "",
      mask: "",
      distance: 500,
      clip: Clip.Unclipped,
    };
    store.setState({
      polygons: [sky],
      pictures: [picture],
      zoom: 100,
      mouseOnCanvas: true,
      mousePosition: { x: 16, y: 8 },
      toolsMap: new Map([["vertex", tool]]),
    });
    tool.onActivate("autoGrass");
    const whole = tool.getDrafts().polygons;
    expect(whole).toHaveLength(2);
    tool.setAutoGrassSurfaceOnly(true);
    const surface = tool.getDrafts().polygons;
    expect(surface).toHaveLength(1);
    expect(whole).toContainEqual(surface[0]);
    tool.setAutoGrassSurfaceOnly(false);
    expect(tool.getDrafts().polygons).toEqual(whole);
    tool.setAutoGrassSurfaceOnly(true);
    store.setState({ mousePosition: { x: 10, y: 5.5 } });
    expect(tool.getDrafts().polygons).toEqual([]);
    store.setState({ mousePosition: { x: 13.5, y: 7.5 } });
    expect(tool.getDrafts().polygons).toEqual(surface);
    vi.stubGlobal("window", { navigator: { platform: "Linux" } });
    try {
      const position = store.getState().mousePosition;
      expect(
        tool.onPointerDown({ button: 0, ctrlKey: true } as PointerEvent, {
          worldPos: position,
          screenX: 0,
          screenY: 0,
        }),
      ).toBe(true);
    } finally {
      vi.unstubAllGlobals();
    }
    expect(store.getState().polygons).toEqual([sky, ...surface]);
    store.history.undo();
    expect(store.getState().polygons).toEqual([sky]);
    expect(tool.autoGrassAll()).toBe(true);
    expect(store.getState().polygons).toEqual([sky, ...whole]);
    store
      .getState()
      .actions.setLayerRule(
        "selection",
        layerTypeScope("grassVertices"),
        false,
      );
    expect(tool.clearGrass()).toBe(false);
    store
      .getState()
      .actions.setLayerRule("selection", layerTypeScope("grassVertices"), true);
    expect(tool.clearGrass()).toBe(true);
    expect(store.getState().polygons).toEqual([sky]);
    expect(store.getState().pictures).toEqual([picture]);
    expect(tool.clearGrass()).toBe(false);
    store.history.undo();
    expect(store.getState().polygons).toEqual([sky, ...whole]);
    store.history.redo();
    expect(store.getState().polygons).toEqual([sky]);
  });

  it("targets the closest eligible surface across nearby polygons", () => {
    const left: Polygon = {
      grass: false,
      vertices: [
        { x: 0, y: 0 },
        { x: 10, y: 0 },
        { x: 10, y: 4 },
        { x: 0, y: 4 },
      ],
    };
    const right: Polygon = {
      grass: false,
      vertices: left.vertices.map(({ x, y }) => ({ x: x + 10.04, y })),
    };
    const below: Polygon = {
      grass: false,
      vertices: left.vertices.map(({ x, y }) => ({ x, y: y + 5 })),
    };
    const store = createEditorStore({ initialToolId: "vertex" });
    const tool = new VertexTool(store);
    store.setState({
      polygons: [right],
      zoom: 100,
      mouseOnCanvas: true,
      mousePosition: { x: 15, y: 4 },
      toolsMap: new Map([["vertex", tool]]),
    });
    tool.onActivate("autoGrass");
    tool.setAutoGrassSurfaceOnly(true);
    const rightSurface = tool.getDrafts().polygons;
    expect(rightSurface).toHaveLength(1);
    for (const polygons of [
      [left, right],
      [right, left],
    ]) {
      store.setState({ polygons, mousePosition: { x: 10.05, y: 4 } });
      expect(tool.getDrafts().polygons).toEqual(rightSurface);
    }

    // A nearer non-grassable ceiling must not mask a nearby floor.
    store.setState({ polygons: [left], mousePosition: { x: 5, y: 4 } });
    const leftSurface = tool.getDrafts().polygons;
    expect(leftSurface).toHaveLength(1);
    store.setState({
      polygons: [below, left],
      zoom: 5,
      mousePosition: { x: 5, y: 4.8 },
    });
    expect(tool.getDrafts().polygons).toEqual(leftSurface);
  });
});

describe("Complex custom shape placement", () => {
  it("transforms only the last placed shape without entering selection mode", () => {
    const store = createEditorStore({ initialToolId: "shape" });
    const tool = new ShapeTool(store);
    const shape: CustomShape = {
      id: "logo",
      name: "Logo",
      polygons: [rectangle(0, 4)],
      apples: [
        { position: { x: 1, y: 2 }, animation: 1, gravity: Gravity.None },
      ],
      killers: [{ x: 2, y: 1 }],
      flowers: [{ x: 3, y: 2 }],
      pictures: [
        {
          position: { x: 2, y: 3 },
          name: "tree1",
          texture: "",
          mask: "",
          distance: 500,
          clip: Clip.Unclipped,
        },
      ],
    };
    store.setState({
      customShapes: [shape],
      zoom: 100,
      shapeAnchors: { logo: "top-left" },
      toolsMap: new Map([["shape", tool]]),
    });
    tool.onActivate();
    tool.selectShape(shape.id);
    const event = { button: 0, altKey: true, shiftKey: false } as PointerEvent;
    const at = (x: number, y: number) => ({
      worldPos: { x, y },
      screenX: x * 100,
      screenY: y * 100,
    });
    const place = (x: number, y: number) => {
      tool.onPointerDown(event, at(x, y));
      tool.onPointerUp(event, at(x, y));
    };
    const drag = (x: number, y: number, endX: number, endY: number) => {
      tool.onPointerDown(event, at(x, y));
      tool.onPointerMove(event, at(endX, endY));
      tool.onPointerUp(event, at(endX, endY));
    };
    const viewportRect = { minX: -100, minY: -100, maxX: 100, maxY: 100 };
    vi.stubGlobal("window", { navigator: { platform: "Linux" } });
    try {
      place(-20, 0);
      const first = store.getState().polygons[0];
      place(0, 0);
      expect(tool.getWorldOverlays({ viewportRect }).length).toBeGreaterThan(0);
      expect(tool.getCursor(at(4, 2))).toBe("ew-resize");
      // Resize only the second shape via its right edge.
      drag(4, 2, 8, 2);
      expect(store.getState().polygons[0]).toBe(first);
      expect(store.getState().polygons[1].vertices).toEqual([
        { x: 0, y: 0 },
        { x: 8, y: 0 },
        { x: 8, y: 4 },
        { x: 0, y: 4 },
      ]);
      expect(store.getState().apples[1].position).toEqual({ x: 2, y: 2 });
      expect(store.getState().pictures[1].position).toEqual({ x: 4, y: 3 });
      // Rotate 90 degrees around the resized shape's center (4, 2).
      drag(-0.12, -0.12, 6.12, -2.12);
      const rotated = store.getState();
      expect(rotated.polygons[1].vertices[0].x).toBeCloseTo(6);
      expect(rotated.polygons[1].vertices[0].y).toBeCloseTo(-2);
      expect(rotated.apples[1].position.x).toBeCloseTo(4);
      expect(rotated.apples[1].position.y).toBeCloseTo(0);
      expect(rotated.pictures[1].position.x).toBeCloseTo(3);
      expect(rotated.pictures[1].position.y).toBeCloseTo(2);
      expect(rotated.activeToolId).toBe("shape");
      expect(shape.polygons[0]).toEqual(rectangle(0, 4));
      expect(store.history.state.getState().entries).toHaveLength(4);
      const corner = rotated.polygons[1].vertices[0];
      // Simply clicking a rotated handle is not an edit.
      place(corner.x, corner.y);
      expect(store.getState().polygons).toBe(rotated.polygons);
      expect(store.history.state.getState().entries).toHaveLength(4);
      // Returning to the starting position is also not an edit.
      tool.onPointerDown(event, at(corner.x, corner.y));
      tool.onPointerMove(event, at(corner.x + 2, corner.y));
      tool.onPointerUp(event, at(corner.x, corner.y));
      expect(store.getState().polygons).toBe(rotated.polygons);
      expect(store.history.state.getState().entries).toHaveLength(4);
      // Cancel a second transform and retain the existing placement.
      tool.onPointerDown(event, at(corner.x, corner.y));
      tool.onPointerMove(event, at(corner.x + 2, corner.y));
      tool.onPointerUp(
        { ...event, type: "pointercancel" },
        at(corner.x + 2, corner.y),
      );
      expect(store.getState().polygons).toEqual(rotated.polygons);
      expect(store.history.state.getState().entries).toHaveLength(4);
      expect(tool.getWorldOverlays({ viewportRect }).length).toBeGreaterThan(0);
      // The next placement uses the original saved shape, not the transformed copy.
      place(20, 20);
      expect(store.getState().polygons[2]).toEqual(rectangle(20, 24));
      expect(store.getState().polygons[1]).toEqual(rotated.polygons[1]);
      store.history.undo();
      expect(store.getState().polygons).toHaveLength(2);
      expect(tool.getWorldOverlays({ viewportRect })).toHaveLength(0);
      store.history.undo();
      expect(store.getState().polygons[1].vertices[1]).toEqual({ x: 8, y: 0 });
      store.history.redo();
      expect(store.getState().polygons[1]).toEqual(rotated.polygons[1]);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("reuses each draft and triangulation and commits the same grass geometry", () => {
    const store = createEditorStore({ initialToolId: "shape" });
    const shapeTool = new ShapeTool(store);
    const polygon = {
      grass: false,
      vertices: Array.from({ length: 400 }, (_, index) => {
        const angle = (index * Math.PI * 2) / 400;
        const radius = index % 2 ? 20 : 15;
        return {
          x: 30 + radius * Math.cos(angle),
          y: 30 + radius * Math.sin(angle),
        };
      }),
    };
    const shape = {
      id: "complex",
      name: "Complex",
      ...normalizeShapeContent({
        polygons: [
          polygon,
          ...Array.from({ length: 36 }, (_, i) => rectangle(i, i + 2, true)),
        ],
        apples: [
          { position: { x: 20, y: 20 }, animation: 1, gravity: Gravity.None },
        ],
        killers: [{ x: 10, y: 15 }],
        flowers: [{ x: 40, y: 40 }],
        pictures: [
          {
            position: { x: 20, y: 30 },
            name: "tree1",
            texture: "",
            mask: "",
            distance: 500,
            clip: Clip.Unclipped,
          },
        ],
      })!,
    };
    store.setState({
      customShapes: [shape],
      mouseOnCanvas: true,
      toolsMap: new Map([["shape", shapeTool]]),
    });
    shapeTool.onActivate();
    shapeTool.selectShape(shape.id);
    const event = { button: 0, shiftKey: false, altKey: true } as PointerEvent;
    const at = (x: number, y: number) => ({
      worldPos: { x, y },
      screenX: x,
      screenY: y,
    });
    const viewportRect = { minX: -1000, minY: -1000, maxX: 1000, maxY: 1000 };
    const buildScene = () =>
      buildEditorWorldScene({
        state: store.getState(),
        viewportRect,
        viewportSize: { width: 2000, height: 2000 },
      });
    shapeTool.onPointerDown(event, at(0, 0));
    const sourceTriangles = getCachedTriangulation(shape.polygons[0].vertices);
    for (const i of [1, 60, 120]) {
      shapeTool.onPointerMove(event, at(i + 10, i + 5));
      const draft = shapeTool.getDrafts(true);
      expect(shapeTool.getDrafts(true)).toBe(draft);
      expect(getCachedTriangulation(draft.polygons![0].vertices)).toBe(
        sourceTriangles,
      );
      expect(draft.polygons).toHaveLength(shape.polygons.length);
      const grass = buildScene().polygons.filter((p) => p.isGrass);
      expect(grass).toHaveLength(36);
      expect(grass.every((p) => p.grassEdgeIndices.length > 0)).toBe(true);
    }
    const finalDraft = shapeTool.getDrafts(true);
    shapeTool.onPointerUp(event, at(130, 125));
    expect(store.getState().polygons).toEqual(finalDraft.polygons);
    expect(store.getState().apples).toEqual(finalDraft.apples);
    expect(store.getState().killers).toEqual(finalDraft.killers);
    expect(store.getState().flowers).toEqual(finalDraft.flowers);
    expect(store.getState().pictures).toEqual(finalDraft.pictures);
    const committed = buildEditorWorldScene({
      state: store.getState(),
      viewportRect,
      viewportSize: { width: 2000, height: 2000 },
      includeDrafts: false,
    });
    expect(
      committed.polygons.filter((p) => p.isGrass).map((p) => p.vertices),
    ).toEqual(
      finalDraft.polygons!.filter((p) => p.grass).map((p) => p.vertices),
    );
  });
});

describe("Editor grass rendering", () => {
  it("batches large grass polygons into reusable sprite quads without losing coverage", () => {
    const variant = {
      sprite: {} as ImageBitmap,
      widthPx: 10,
      heightPx: 20,
      fallPx: 0,
      bordersPx: Array(10).fill(2),
    };
    const atlas = { width: 10, height: 76 } as HTMLCanvasElement;
    const assets: EditorGrassAssets = {
      base: { width: 8, height: 8 } as HTMLCanvasElement,
      variants: [variant],
      textures: new Map([[variant, atlas]]),
    };
    const polygon = rectangle(0, 200, true);
    const placements = getEditorGrassPlacements(polygon.vertices, assets);
    expect(placements.length).toBeGreaterThan(4096 / variant.widthPx);
    const batches = getEditorGrassBatches(placements, assets, {
      minX: -1,
      maxX: 201,
      minY: -201,
      maxY: 201,
    });
    expect(batches.size).toBe(1);
    expect(batches.get(atlas)).toHaveLength(placements.length * 6 * 6);
    const visible = getEditorGrassBatches(placements, assets, {
      minX: 100,
      maxX: 101,
      minY: -201,
      maxY: 201,
    });
    expect(visible.get(atlas)!.length).toBeLessThan(batches.get(atlas)!.length);
  });
});

describe("Artwork selection navigation", () => {
  it.each(["Linux", "MacIntel"])(
    "selects adjacent artwork without modifying its order on %s",
    (platform) => {
      const picture = (
        x: number,
        distance: number,
        clip = Clip.Unclipped,
      ): Picture => ({
        name: "tree",
        texture: "",
        mask: "",
        position: { x, y: 0 },
        distance,
        clip,
      });
      const front = picture(0, 100, Clip.Ground);
      const sameDistance = picture(1, 100);
      const sameLayer = picture(2, 100);
      const locked = picture(3, 200);
      const hidden = picture(4, 300);
      const back = {
        ...picture(5, 400),
        name: "",
        texture: "brick",
        mask: "maskbig",
      };
      const pictures = [back, sameDistance, locked, front, hidden, sameLayer];
      const store = createEditorStore();
      const { actions } = store.getState();
      const tool = new SelectTool(store);
      actions.registerTool(tool);
      actions.activateTool("select");
      actions.setPictures(pictures);
      actions.setLayerRule("selection", layerDistanceScope(200), false);
      actions.setLayerRule("visibility", layerDistanceScope(300), false);
      actions.setToolState<SelectToolState>("select", {
        selectedVertices: [],
        selectedObjects: [],
        selectedPictures: [front.position],
        isDragging: false,
      });
      const selection = () =>
        store.getState().actions.getToolState<SelectToolState>("select")
          ?.selectedPictures;
      const history = store.history.state.getState();
      vi.stubGlobal("window", { navigator: { platform } });
      vi.stubGlobal("Element", class {});
      const press = (behind: boolean) => {
        const event = Object.assign(
          new Event("keydown", { cancelable: true }),
          {
            altKey: true,
            key:
              platform === "MacIntel"
                ? behind
                  ? "“"
                  : "‘"
                : behind
                  ? "["
                  : "]",
            code: behind ? "BracketLeft" : "BracketRight",
          },
        ) as KeyboardEvent;
        expect(
          tool.onKeyDown(event, {
            worldPos: { x: 0, y: 0 },
            screenX: 0,
            screenY: 0,
          }),
        ).toBe(true);
        expect(event.defaultPrevented).toBe(true);
      };
      try {
        expect(tool.canSelectAdjacentPicture("above")).toBe(false);
        expect(tool.canSelectAdjacentPicture("behind")).toBe(true);
        press(false);
        expect(selection()).toEqual([front.position]);
        press(true);
        expect(selection()).toEqual([sameDistance.position]);
        press(true);
        expect(selection()).toEqual([sameLayer.position]);
        press(true);
        expect(selection()).toEqual([back.position]);
        press(true);
        expect(selection()).toEqual([back.position]);
        press(false);
        expect(selection()).toEqual([sameLayer.position]);
        expect(tool.canSelectAdjacentPicture("behind")).toBe(true);
        tool.selectAdjacentPicture("behind");
        expect(selection()).toEqual([back.position]);
        expect(tool.canSelectAdjacentPicture("behind")).toBe(false);
        expect(tool.canSelectAdjacentPicture("above")).toBe(true);
        tool.selectAdjacentPicture("above");
        expect(selection()).toEqual([sameLayer.position]);
        expect(store.getState().pictures).toBe(pictures);
        expect(store.history.state.getState()).toBe(history);
        actions.setToolState<SelectToolState>("select", {
          selectedPictures: [front.position, back.position],
        });
        expect(tool.canSelectAdjacentPicture("above")).toBe(false);
        expect(tool.canSelectAdjacentPicture("behind")).toBe(false);
        tool.selectAdjacentPicture("behind");
        press(false);
        expect(selection()).toEqual([front.position, back.position]);
      } finally {
        vi.unstubAllGlobals();
      }
    },
  );
});

describe("Pipe continuation and automatic union", () => {
  it("previews and commits a continuation in one undo step and can disable merging", () => {
    const original = createPipePolygon(
      [
        { x: 0, y: 0 },
        { x: 10, y: 0 },
      ],
      2,
    )!;
    const store = createEditorStore({ initialToolId: "vertex" });
    const tool = new VertexTool(store);
    store.setState({
      polygons: [original],
      zoom: 50,
      mouseOnCanvas: true,
      toolsMap: new Map([["vertex", tool]]),
    });
    tool.onActivate("pipe");
    tool.adjustPipeWidth(6); // Default 90px + 6px = 2 world units.
    const at = (x: number, y: number) => ({
      worldPos: { x, y },
      screenX: x * 50,
      screenY: y * 50,
    });
    const event = { button: 0, altKey: false } as PointerEvent;
    tool.onPointerDown(event, at(10.05, 0));

    // On touch devices the pointer leaves after the first tap. The source
    // outline and connection handle must persist until drawing continues.
    const viewportRect = { minX: -30, minY: -10, maxX: 30, maxY: 10 };
    store.setState({ mouseOnCanvas: false });
    expect(tool.getWorldOverlays({ viewportRect })).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          type: "polyline",
          points: original.vertices,
          closed: true,
          layer: "top",
        }),
        expect.objectContaining({ type: "rect" }),
      ]),
    );

    tool.clear();
    expect(tool.getWorldOverlays({ viewportRect })).toEqual([]);
    tool.onPointerDown(event, at(10.05, 0));
    store.setState({ mouseOnCanvas: true, mousePosition: { x: 20, y: 0 } });
    const preview = tool.getDrafts().replacementPolygons;
    expect(preview).toHaveLength(1);
    expect(store.getState().polygons).toEqual([original]);
    tool.onPointerDown(event, at(20, 0));
    tool.onRightClick({} as MouseEvent, at(20, 0));
    expect(store.getState().polygons).toEqual(preview);
    store.setState({ mouseOnCanvas: false });
    expect(tool.getWorldOverlays({ viewportRect })).toEqual([]);
    store.history.undo();
    expect(store.getState().polygons).toEqual([original]);
    tool.setPipeAutoMerge(false);
    tool.onPointerDown(event, at(9, 0));
    store.setState({ mousePosition: { x: 20, y: 0 } });
    expect(tool.getDrafts().replacementPolygons).toBeUndefined();
    tool.onPointerDown(event, at(20, 0));
    tool.onRightClick({} as MouseEvent, at(20, 0));
    expect(store.getState().polygons).toHaveLength(2);
  });

  it("previews and merges a Brush stroke independently of Pipe settings", () => {
    const original = createPipePolygon(
      [
        { x: 0, y: 0 },
        { x: 10, y: 0 },
      ],
      2,
    )!;
    const store = createEditorStore({ initialToolId: "vertex" });
    const tool = new VertexTool(store);
    store.setState({
      polygons: [original],
      zoom: 50,
      toolsMap: new Map([["vertex", tool]]),
    });
    tool.onActivate("pipe");
    tool.setPipeAutoMerge(false);
    tool.onActivate("brush");
    const at = (x: number, y: number) => ({
      worldPos: { x, y },
      screenX: x * 50,
      screenY: y * 50,
    });
    const event = { button: 0, altKey: false } as PointerEvent;
    tool.onPointerDown(event, at(9, 0));
    tool.onPointerMove(event, at(20, 0));
    const preview = tool.getDrafts().replacementPolygons;
    expect(preview).toHaveLength(1);
    expect(store.getState().polygons).toEqual([original]);
    tool.onPointerUp(event, at(20, 0));
    expect(store.getState().polygons).toEqual(preview);
    store.history.undo();
    expect(store.getState().polygons).toEqual([original]);

    tool.setPipeAutoMerge(false);
    tool.onPointerDown(event, at(9, 0));
    tool.onPointerMove(event, at(20, 0));
    expect(tool.getDrafts().replacementPolygons).toBeUndefined();
    tool.onPointerUp(event, at(20, 0));
    expect(store.getState().polygons).toHaveLength(2);
    store.history.undo();

    tool.setPipeAutoMerge(true);
    tool.onActivate("pipe");
    tool.onPointerDown(event, at(9, 0));
    store.setState({ mouseOnCanvas: true, mousePosition: { x: 20, y: 0 } });
    expect(tool.getDrafts().replacementPolygons).toBeUndefined();
    tool.clear();
  });

  it("joins an exact end without changing normal Union edge-contact behavior", () => {
    const original = createPipePolygon(
      [
        { x: 0, y: 0 },
        { x: 10, y: 0 },
      ],
      2,
    )!;
    const end = findPipeEnd([original], { x: 10.1, y: 0 }, 0.5)!;
    expect(end.center).toEqual({ x: 10, y: 0 });
    const connection = createConnectedPipe(
      [end.center, { x: 20, y: 0 }],
      2,
      end,
    )!;
    const pipe = connection.polygon;
    expect(pipe.vertices).toContain(end.a);
    expect(pipe.vertices).toContain(end.b);
    expect(applyPolygonOperation("union", original, pipe).status).toBe(
      "no-overlap",
    );
    const result = mergePipePolygon(pipe, [original], () => true, connection)!;
    expect(result.polygons).toHaveLength(1);
    expect(result.polygons[0].vertices).toHaveLength(4);
  });

  it("centers narrower and wider pipes without tapering or a width limit", () => {
    const original = createPipePolygon(
      [
        { x: 0, y: 0 },
        { x: 10, y: 0 },
      ],
      2,
    )!;
    const end = findPipeEnd([original], { x: 10, y: 0 }, 0.5)!;
    expect(
      findPipeEnd([original, { ...original }], end.center, 0.5),
    ).toBeUndefined();
    expect(
      createConnectedPipe([end.center, { x: 8, y: 0 }], 2, end),
    ).toBeNull();

    for (const width of [0.5, 8]) {
      const connection = createConnectedPipe(
        [end.center, { x: 20, y: 0 }],
        width,
        end,
      )!;
      const pipe = connection.polygon;
      expect(pipe.vertices.every(({ y }) => Math.abs(y) === width / 2)).toBe(
        true,
      );
      const result = mergePipePolygon(
        pipe,
        [original],
        () => true,
        connection,
      )!;
      expect(result.polygons).toHaveLength(1);
      const step = result.polygons[0].vertices.filter(({ x }) => x === 10);
      expect(step).toHaveLength(4);
      expect(step.map(({ y }) => y).sort((a, b) => a - b)).toEqual(
        [-1, 1, -width / 2, width / 2].sort((a, b) => a - b),
      );
    }
  });

  it("merges centered width steps on a slanted cap", () => {
    const original = createPipePolygon(
      [
        { x: 0, y: 0 },
        { x: 10, y: 7 },
      ],
      2,
    )!;
    const end = findPipeEnd([original], { x: 10, y: 7 }, 0.5)!;
    for (const width of [0.5, 8]) {
      const connection = createConnectedPipe(
        [end.center, { x: 20, y: 14 }],
        width,
        end,
      )!;
      const result = mergePipePolygon(
        connection.polygon,
        [original],
        () => true,
        connection,
      )!;
      expect(result.polygons).toHaveLength(1);
      expect(result.polygons[0].vertices).toHaveLength(8);
    }
  });

  it("merges multiple crossed polygons without bridging an intentional gap", () => {
    const first = createPipePolygon(
      [
        { x: 0, y: -3 },
        { x: 0, y: 3 },
      ],
      2,
    )!;
    const second = createPipePolygon(
      [
        { x: 5, y: -3 },
        { x: 5, y: 3 },
      ],
      2,
    )!;
    const gap = createPipePolygon(
      [
        { x: 12, y: 0 },
        { x: 14, y: 0 },
      ],
      2,
    )!;
    const pipe = createPipePolygon(
      [
        { x: -3, y: 0 },
        { x: 10, y: 0 },
      ],
      2,
    )!;
    const result = mergePipePolygon(pipe, [first, second, gap], () => true)!;
    expect(result.polygons).toHaveLength(2);
    expect(result.polygons).toContain(gap);
    expect(result.polygons).not.toContain(first);
    expect(result.polygons).not.toContain(second);
  });

  it("merges crossed contours but preserves enclosing, nested, excluded and grass contours", () => {
    const enclosure = rectangle(-30, 30);
    const target = createPipePolygon(
      [
        { x: -10, y: 0 },
        { x: 0, y: 0 },
      ],
      4,
    )!;
    const island = rectangle(-1, 1);
    const grass = rectangle(-3, 3, true);
    const excluded = createPipePolygon(
      [
        { x: 3, y: -3 },
        { x: 3, y: 3 },
      ],
      2,
    )!;
    const pipe = createPipePolygon(
      [
        { x: -5, y: 0 },
        { x: 8, y: 0 },
      ],
      2,
    )!;
    // Keep the nested island strictly inside the target.
    const nested = {
      ...island,
      vertices: island.vertices.map(({ x, y }) => ({ x: x - 3, y })),
    };
    const result = mergePipePolygon(
      pipe,
      [enclosure, target, nested, grass, excluded],
      (p) => p !== excluded,
    )!;
    expect(result.polygons).toHaveLength(5);
    expect(result.polygons).toContain(enclosure);
    expect(result.polygons).toContain(nested);
    expect(result.polygons).toContain(grass);
    expect(result.polygons).toContain(excluded);
    expect(result.polygons).not.toContain(target);
  });
});

describe("Roller coaster", () => {
  it("keeps the wheel-relative opening inside a closed frame and commits both contours together", () => {
    const store = createEditorStore({ initialToolId: "vertex" });
    const tool = new VertexTool(store);
    store.setState({
      polygons: [],
      zoom: 50,
      mouseOnCanvas: true,
      toolsMap: new Map([["vertex", tool]]),
    });
    tool.onActivate("rollerCoaster");
    tool.adjustRollerCoasterWidth(-15); // 0.95: narrower than a wheel is intentional.
    const at = (x: number, y: number) => ({
      worldPos: { x, y },
      screenX: x * 50,
      screenY: y * 50,
    });
    const event = { button: 0, altKey: false } as PointerEvent;
    const points = [
      { x: 0, y: 0 },
      { x: 10, y: 0 },
    ];
    tool.onPointerDown(event, at(0, 0));
    store.setState({ mousePosition: points[1] });
    const preview = tool.getDrafts().polygons!;
    expect(preview).toHaveLength(2);
    expect(preview).toEqual(createRollerCoasterPolygons(points, 0.95, 25));
    const [outer, inner] = preview;
    expect(
      Math.max(...inner.vertices.map((p) => p.y)) -
        Math.min(...inner.vertices.map((p) => p.y)),
    ).toBeCloseTo(2 * WHEEL_RADIUS * 0.95);
    expect(isPolygonWithinPolygon(inner.vertices, outer.vertices)).toBeTruthy();
    expect(Math.min(...outer.vertices.map((p) => p.x))).toBeLessThan(0);
    expect(Math.max(...outer.vertices.map((p) => p.x))).toBeGreaterThan(10);
    expect(store.getState().polygons).toEqual([]);
    tool.onPointerDown(event, at(10, 0));
    tool.onRightClick({} as MouseEvent, at(10, 0));
    expect(store.getState().polygons).toEqual(preview);
    store.history.undo();
    expect(store.getState().polygons).toEqual([]);
  });
});
