import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { createEditorStore } from "../editor-store";
import type { EditorLevel } from "../elma-types";
import { levelToBlob } from "./download-level";
import {
  editorLevelFromBuffer,
  elmaLevelFromEditorState,
} from "./level-parser";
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
