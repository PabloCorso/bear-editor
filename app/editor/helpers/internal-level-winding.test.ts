import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { internalLevels } from "../../levels/internal-levels";
import { createEditorStore } from "../editor-store";
import { levelToBlob } from "./download-level";
import {
  editorLevelFromBuffer,
  elmaLevelFromEditorState,
} from "./level-parser";

type Vertex = { x: number; y: number };

// Compare both files in POT14 coordinates so editor axis conventions cannot
// affect the result. Read the polygon section directly from the LEV bytes.
function readNonGrassRings(bytes: ArrayBuffer) {
  const view = new DataView(bytes);
  const polygonCount = Math.round(view.getFloat64(130, true) - 0.4643643);
  const rings: Vertex[][] = [];
  let offset = 138;

  for (let i = 0; i < polygonCount; i++) {
    const grass = view.getInt32(offset, true) !== 0;
    const vertexCount = view.getInt32(offset + 4, true);
    offset += 8;
    const vertices = Array.from({ length: vertexCount }, () => {
      const x = view.getFloat64(offset, true);
      const y = view.getFloat64(offset + 8, true);
      offset += 16;
      return { x, y };
    });
    if (!grass) rings.push(vertices);
  }

  return rings;
}

function sameDirectedRing(original: Vertex[], exported: Vertex[]) {
  return (
    original.length === exported.length &&
    exported.some((_, start) =>
      original.every(({ x, y }, i) => {
        const vertex = exported[(start + i) % exported.length];
        return vertex.x === x && vertex.y === y;
      }),
    )
  );
}

it("preserves non-grass geometry and winding in all 54 original Elma levels", async () => {
  expect(internalLevels).toHaveLength(54);
  const store = createEditorStore();
  const discrepancies: string[] = [];

  for (const { assetName, title } of internalLevels) {
    const filename = `${assetName}.lev`;
    const original = Uint8Array.from(
      readFileSync(
        new URL(`../../../public/assets/lev/${filename}`, import.meta.url),
      ),
    ).buffer;
    const level = await editorLevelFromBuffer(original);
    store.getState().actions.replaceDocument({
      level,
      origin: { kind: "builtin", label: title, canOverwrite: false },
    });
    const exported = await levelToBlob(
      elmaLevelFromEditorState(store.getState()),
    ).arrayBuffer();

    const expected = readNonGrassRings(original);
    const remaining = readNonGrassRings(exported);
    if (remaining.length !== expected.length) {
      discrepancies.push(
        `${filename}: expected ${expected.length} non-grass polygons, got ${remaining.length}`,
      );
    }

    // Polygon order and the first vertex can change. Traversal direction must
    // stay the same, and each exported ring can only match once.
    let unmatched = 0;
    for (const ring of expected) {
      const match = remaining.findIndex((other) =>
        sameDirectedRing(ring, other),
      );
      if (match >= 0) remaining.splice(match, 1);
      else unmatched++;
    }
    if (unmatched > 0) {
      discrepancies.push(
        `${filename}: ${unmatched} of ${expected.length} polygons changed geometry or winding`,
      );
    }
  }

  expect(discrepancies).toEqual([]);
});
