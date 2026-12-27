import { readFileSync } from "node:fs";
import { expect, it, vi } from "vitest";
import {
  SelectTool,
  type SelectToolState,
} from "../edit-mode/tools/select-tool";
import {
  getLevVertexOrder,
  POLYGON_ORDER_SHORTCUT,
} from "../edit-mode/tools/polygon-order";
import { HiddenPassageTool } from "../edit-mode/tools/hidden-passage-tool";
import { createEditorStore } from "../editor-store";
import type { EditorLevel } from "../elma-types";
import { levelToBlob } from "./download-level";
import {
  editorLevelFromBuffer,
  elmaLevelFromEditorState,
} from "./level-parser";
import {
  buildLegacyScanlineRects,
  createHiddenPassage,
  getLegacyScanlineDifferences,
  getLegacyScanlinePolygons,
} from "./legacy-scanline";
import { buildEditorWorldScene } from "../edit-mode/scene/editor-scene-builder";
import { convertLevelToGameData } from "../play-mode/level-converter";
import {
  DEFAULT_PLAY_MODE_ZOOM,
  PLAY_MODE_PIXELS_PER_METER,
} from "../play-mode/play-settings";
import { writeLegacyScanlineStencil } from "../render/webgl-legacy-scanlines";
import type { WebGLRenderContext } from "../render/webgl-render-context";
import { validateLevelTopology } from "./level-topology";

function readFixture(name: string) {
  const bytes = Uint8Array.from(
    readFileSync(
      new URL(`./fixtures/polygon-intersections/${name}.lev`, import.meta.url),
    ),
  ).buffer;
  return editorLevelFromBuffer(bytes);
}

function exportLevel(level: EditorLevel) {
  const store = createEditorStore();
  store.getState().actions.replaceDocument({
    level,
    origin: { kind: "builtin", label: level.levelName, canOverwrite: false },
  });
  return levelToBlob(elmaLevelFromEditorState(store.getState())).arrayBuffer();
}

it.each([
  ["ipoint", "polygon-intersection"],
  ["iself", "self-intersection"],
  ["itee", "polygon-intersection"],
  ["ioverlap", "polygon-intersection"],
  ["icross", "polygon-intersection"],
  ["inear", null],
] as const)(
  "%s preserves edges and matches Classic’s intersection check and LEV flag",
  async (name, expectedCheck) => {
    const original = await readFixture(name);

    const topology = validateLevelTopology(original);
    expect(
      topology.checks
        .filter((check) => check.status === "failed")
        .map((check) => check.id),
    ).toEqual(expectedCheck ? [expectedCheck] : []);

    const exported = await exportLevel(original);
    const header = new DataView(exported);
    expect(
      header.getFloat64(11, true) + header.getFloat64(27, true) > 20000,
    ).toBe(expectedCheck !== null);

    const roundTrip = await editorLevelFromBuffer(exported);
    if (name !== "icross") {
      expect(roundTrip.polygons).toEqual(original.polygons);
      const savedAgain = await editorLevelFromBuffer(
        await exportLevel(roundTrip),
      );
      expect(savedAgain.polygons).toEqual(original.polygons);
      return;
    }

    expect(roundTrip.polygons).toHaveLength(original.polygons.length);
    for (const [index, polygon] of original.polygons.entries()) {
      // The exporter can reverse the whole ring. Every edge, including both
      // visits to a repeated vertex, must survive that reversal.
      expect([
        polygon.vertices,
        [...polygon.vertices].reverse(),
      ]).toContainEqual(roundTrip.polygons[index].vertices);
    }
  },
);

it.each(["separate", "nested"] as const)(
  "normalizes %s polygons that share a first vertex",
  async (arrangement) => {
    const original = await readFixture("ipoint");
    if (arrangement === "nested") {
      original.polygons.pop();
      const [room, triangle] = original.polygons;
      room.vertices.splice(3, 0, { x: 14, y: -5 });
      triangle.vertices = triangle.vertices.map(({ x, y }) => ({
        x: x + 14,
        y,
      }));
    }

    const level = structuredClone(original);
    for (const ring of level.polygons.slice(1)) {
      const [first, ...rest] = ring.vertices;
      ring.vertices = [first, ...rest.reverse()];
    }

    const exported = await exportLevel(level);
    const header = new DataView(exported);
    expect(
      header.getFloat64(11, true) + header.getFloat64(27, true),
    ).toBeGreaterThan(20000);

    const saved = await editorLevelFromBuffer(exported);
    for (const [index, { vertices }] of original.polygons.entries()) {
      const actual = saved.polygons[index].vertices;
      const start = actual.findIndex(
        ({ x, y }) => x === vertices[0].x && y === vertices[0].y,
      );
      expect(start).toBeGreaterThanOrEqual(0);
      expect([...actual.slice(start), ...actual.slice(0, start)]).toEqual(
        vertices,
      );
    }
    const savedAgain = await editorLevelFromBuffer(await exportLevel(saved));
    expect(savedAgain.polygons).toEqual(saved.polygons);
  },
);

it.each([false, true])(
  "orders exported edges and polygons (reversed input: %s)",
  async (reverse) => {
    const bytes = Uint8Array.from(
      readFileSync(
        new URL(
          "../../../docs/investigations/scanline-fixtures/seam.lev",
          import.meta.url,
        ),
      ),
    ).buffer;
    const level = await editorLevelFromBuffer(bytes);
    if (reverse) level.polygons[1].vertices.reverse();
    const store = createEditorStore();
    store.getState().actions.replaceDocument({
      level,
      origin: { kind: "builtin", label: level.levelName, canOverwrite: false },
    });
    const tool = new SelectTool(store);
    const { actions, polygons } = store.getState();
    actions.registerTool(tool);
    actions.activateTool("select");
    const polygon = polygons[1];
    actions.setToolState<SelectToolState>("select", {
      selectedVertices: polygon.vertices.map((vertex) => ({ polygon, vertex })),
      selectedObjects: [],
      selectedPictures: [],
      isDragging: false,
    });
    const originalOrder = getLevVertexOrder(polygon, polygons);
    const key = (key: string) =>
      Object.assign(new Event("keydown", { cancelable: true }), {
        key,
      }) as KeyboardEvent;
    const press = (value: string) =>
      tool.onKeyDown(key(value), {
        worldPos: { x: 0, y: 0 },
        screenX: 0,
        screenY: 0,
      });
    vi.stubGlobal("Element", class {});
    vi.stubGlobal("window", { navigator: { platform: "Linux" } });
    try {
      expect(press(POLYGON_ORDER_SHORTCUT)).toBe(false);
      expect(tool.togglePolygonOrder()).toBe(false);
      actions.setExperimentalPolygonTools(true);
      expect(press(POLYGON_ORDER_SHORTCUT)).toBe(true);
      expect(press("ArrowRight")).toBe(true);
      expect(press("ArrowUp")).toBe(true);
      expect(tool.onKeyUp(key(POLYGON_ORDER_SHORTCUT))).toBe(false);
      expect(press(POLYGON_ORDER_SHORTCUT)).toBe(true);
      const reordered = store.getState();
      const expected = [...originalOrder.slice(1), originalOrder[0]];
      expect(
        getLevVertexOrder(reordered.polygons[0], reordered.polygons),
      ).toEqual(expected);
      expect(reordered.polygons[1]).toEqual(polygons[0]);
      expect(
        reordered.actions.getToolState<SelectToolState>("select")
          ?.showPolygonOrder,
      ).toBe(false);
      const exported = await levelToBlob(
        elmaLevelFromEditorState(reordered),
      ).arrayBuffer();
      expect(
        (await editorLevelFromBuffer(exported)).polygons[0].vertices,
      ).toEqual(expected);
      const header = new DataView(exported);
      expect(
        header.getFloat64(11, true) + header.getFloat64(27, true),
      ).toBeLessThan(20000);
      store.history.undo();
      expect(store.getState().polygons).toEqual(polygons);
      store.history.redo();
      expect(store.getState().polygons).toEqual(reordered.polygons);
      expect(tool.togglePolygonOrder()).toBe(true);
      tool.changePolygonOrder("ArrowLeft");
      tool.finishPolygonOrder(false);
      expect(store.getState().polygons).toEqual(reordered.polygons);
    } finally {
      vi.unstubAllGlobals();
    }
  },
);

it("models the existing seam and creates a standalone ordered pair in air", async () => {
  const fixture = async (name: string) =>
    editorLevelFromBuffer(
      Uint8Array.from(
        readFileSync(
          new URL(
            `../../../docs/investigations/scanline-fixtures/${name}.lev`,
            import.meta.url,
          ),
        ),
      ).buffer,
    );
  const seam = await fixture("seam");
  const control = await fixture("rotate");
  const hiddenAt = (polygons: EditorLevel["polygons"], x: number, y: number) =>
    getLegacyScanlineDifferences(getLegacyScanlinePolygons(polygons), y).some(
      (span) => span.ground && span.from <= x && span.to > x,
    );
  expect(hiddenAt(seam.polygons, 8, -3)).toBe(true);
  expect(hiddenAt(control.polygons, 8, -3)).toBe(false);
  const containsGround = (polygons: EditorLevel["polygons"]) =>
    buildLegacyScanlineRects(getLegacyScanlinePolygons(polygons)).some(
      (rect) =>
        rect.ground &&
        rect.from <= 8 &&
        rect.to > 8 &&
        rect.minY <= -3 &&
        rect.maxY > -3,
    );
  expect(containsGround(seam.polygons)).toBe(true);
  expect(containsGround(control.polygons)).toBe(false);
  const room = [seam.polygons[0]];
  expect(buildLegacyScanlineRects(getLegacyScanlinePolygons(room))).toEqual([]);
  const islands = createHiddenPassage({ x: 6, y: -5 }, { x: 6, y: -2 }, room);
  expect(islands).toHaveLength(2);
  if (!islands) throw new Error("Expected standalone passage");
  const level = { ...seam, polygons: [...room, ...islands] };
  expect(hiddenAt(level.polygons, 8, -3)).toBe(true);
  expect(hiddenAt(level.polygons, 8, -1)).toBe(false);
  expect(
    createHiddenPassage({ x: -1, y: -5 }, { x: -1, y: -2 }, room),
  ).toBeNull();
  expect(
    validateLevelTopology(level).checks.filter(
      (check) => check.status === "failed",
    ),
  ).toEqual([]);
  const exported = await exportLevel(level);
  const saved = await editorLevelFromBuffer(exported);
  expect(hiddenAt(saved.polygons, 8, -3)).toBe(true);
  const header = new DataView(exported);
  expect(
    header.getFloat64(11, true) + header.getFloat64(27, true),
  ).toBeLessThan(20000);
});

it("creates a passage with two touch pointer events and undoes the pair", async () => {
  const fixture = await editorLevelFromBuffer(
    Uint8Array.from(
      readFileSync(
        new URL(
          "../../../docs/investigations/scanline-fixtures/seam.lev",
          import.meta.url,
        ),
      ),
    ).buffer,
  );
  const store = createEditorStore();
  const { actions } = store.getState();
  actions.replaceDocument({
    level: { ...fixture, polygons: [fixture.polygons[0]] },
    origin: { kind: "builtin", label: "Room", canOverwrite: false },
  });
  const tool = new HiddenPassageTool(store);
  actions.registerTool(tool);
  actions.registerTool(new SelectTool(store));
  actions.activateTool("hiddenPassage");
  expect(store.getState().activeToolId).not.toBe("hiddenPassage");
  actions.setExperimentalPolygonTools(true);
  actions.activateTool("hiddenPassage");
  const tap = (x: number, y: number) =>
    tool.onPointerDown({ button: 0, pointerType: "touch" } as PointerEvent, {
      worldPos: { x, y },
      screenX: 0,
      screenY: 0,
    });
  expect(tap(6, -5)).toBe(true);
  expect(store.getState().polygons).toHaveLength(1);
  expect(tap(6, -2)).toBe(true);
  expect(store.getState().polygons).toHaveLength(3);
  expect(store.getState().showLegacyScanlines).toBe(true);
  const state = store.getState();
  const scene = buildEditorWorldScene({
    state,
    viewportSize: { width: 800, height: 600 },
    viewportRect: { minX: 0, maxX: 10, minY: -6, maxY: 0 },
  });
  const containsPassage = (
    rects: ReturnType<typeof buildLegacyScanlineRects>,
  ) =>
    rects.some(
      (rect) =>
        rect.ground &&
        rect.from <= 8 &&
        rect.to > 8 &&
        rect.minY <= -3 &&
        rect.maxY > -3,
    );
  expect(containsPassage(scene.legacyScanlines ?? [])).toBe(true);
  const game = convertLevelToGameData(elmaLevelFromEditorState(state));
  expect(
    containsPassage(
      buildLegacyScanlineRects(
        game.polygons.filter((p) => !p.isGrass),
        DEFAULT_PLAY_MODE_ZOOM * PLAY_MODE_PIXELS_PER_METER,
      ),
    ),
  ).toBe(true);
  const gl = {
    stencilMask: vi.fn(),
    stencilOp: vi.fn(),
    stencilFunc: vi.fn(),
    KEEP: 1,
    REPLACE: 2,
    ALWAYS: 3,
  };
  const drawVertices = vi.fn();
  writeLegacyScanlineStencil(
    { gl, drawVertices } as unknown as WebGLRenderContext,
    scene,
    scene.legacyScanlines ?? [],
  );
  expect(gl.stencilFunc).toHaveBeenCalledWith(gl.ALWAYS, 0, 1);
  expect(drawVertices).toHaveBeenCalled();
  actions.setShowLegacyScanlines(false);
  expect(
    buildEditorWorldScene({
      state: store.getState(),
      viewportSize: scene.viewport,
      viewportRect: scene.viewport.rect,
    }).legacyScanlines,
  ).toBeUndefined();
  actions.setShowLegacyScanlines(true);
  store.history.undo();
  expect(store.getState().polygons).toHaveLength(1);
  store.history.redo();
  expect(store.getState().polygons).toHaveLength(3);
  actions.setExperimentalPolygonTools(false);
  expect(store.getState().activeToolId).toBe("select");
  expect(store.getState().showLegacyScanlines).toBe(false);
});
