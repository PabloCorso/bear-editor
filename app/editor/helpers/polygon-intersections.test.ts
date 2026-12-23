import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { createEditorStore } from "../editor-store";
import { levelToBlob } from "./download-level";
import {
  editorLevelFromBuffer,
  elmaLevelFromEditorState,
} from "./level-parser";
import { validateLevelTopology } from "./level-topology";

it.each([
  ["ipoint", false],
  ["iself", false],
  ["itee", true],
  ["ioverlap", true],
  ["icross", true],
  ["inear", false],
] as const)(
  "%s preserves edges and reproduces Bear’s current LEV flag",
  async (name, flagged) => {
    const bytes = Uint8Array.from(
      readFileSync(
        new URL(
          `./fixtures/polygon-intersections/${name}.lev`,
          import.meta.url,
        ),
      ),
    ).buffer;
    const original = await editorLevelFromBuffer(bytes);

    const topology = validateLevelTopology(original);
    expect(
      topology.checks
        .filter((check) => check.status === "failed")
        .map((check) => check.id),
    ).toEqual(flagged ? ["polygon-intersection"] : []);

    const store = createEditorStore();
    const save = async (level: typeof original) => {
      store.getState().actions.replaceDocument({
        level,
        origin: { kind: "builtin", label: name, canOverwrite: false },
      });
      return levelToBlob(
        elmaLevelFromEditorState(store.getState()),
      ).arrayBuffer();
    };
    const exported = await save(original);
    const header = new DataView(exported);
    expect(
      header.getFloat64(11, true) + header.getFloat64(27, true) > 20000,
    ).toBe(flagged);

    const roundTrip = await editorLevelFromBuffer(exported);
    if (name !== "icross") {
      expect(roundTrip.polygons).toEqual(original.polygons);
      const savedAgain = await editorLevelFromBuffer(await save(roundTrip));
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
