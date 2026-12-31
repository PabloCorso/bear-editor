import { describe, expect, it } from "vitest";
import { assembleLevel, canonicalCupAssembly, cupVariationNumber, type CupAssembly, type CupBlock, type CupEvent } from "./event";
import { getDefaultLevel, elmaLevelFromEditorState } from "~/editor/helpers/level-parser";
import { levelToBlob } from "~/editor/helpers/download-level";

function block(index: number, x: number, y: number): CupBlock {
  const min = { x, y };
  const max = { x: x + 10, y: y + 10 };
  return {
    id: String(index + 1),
    bounds: { min, max }, footprint: { min, max },
    terrain: [[[[x, y], [x + 10, y], [x + 10, y + 10], [x, y + 10], [x, y]]]], grass: [],
    ports: [
      { side: "top", from: min, to: { x: max.x, y }, passages: [] },
      { side: "right", from: { x: max.x, y }, to: max, passages: [[-4, 4]] },
      { side: "bottom", from: { x, y: max.y }, to: max, passages: [] },
      { side: "left", from: min, to: { x, y: max.y }, passages: [[-4, 4]] },
    ],
    content: { apples: [], killers: [], flowers: [], pictures: [] },
  };
}
function event(grid = false): CupEvent {
  return {
    id: grid ? 2 : 1, title: "Test", name: "Test",
    blocks: Array.from({ length: 4 }, (_, i) => block(i, (grid ? i % 2 : i) * 10, grid ? Math.floor(i / 2) * 10 : 0)),
    level: getDefaultLevel(), initialPositions: Array.from({ length: 4 }, () => ({ x: 0, y: 0 })),
  };
}
function row(order: number[]): CupAssembly {
  return {
    positions: order.map(() => ({ x: 100, y: 200 })),
    connections: order.slice(1).map((targetIndex, i) => ({
      sourceIndex: order[i], sourcePortIndex: 1, targetIndex, targetPortIndex: 3,
    })),
  };
}
function permutations(values: number[]): number[][] {
  return values.length ? values.flatMap((x) =>
    permutations(values.filter((v) => x !== v)).map((tail) => [x, ...tail]),
  ) : [[]];
}

describe("Cup variation identity", () => {
  it("assigns distinct stable numbers to all 24 row permutations", () => {
    const numbers = permutations([0, 1, 2, 3]).map((order) => {
      const e = event();
      const canonical = canonicalCupAssembly(e, row(order))!;
      expect(canonical).toBeDefined();
      return cupVariationNumber(e, canonical);
    });
    expect(new Set(numbers).size).toBe(24);
    expect(numbers[0]).toBe(1n);
    const e = { ...event(), id: 99 };
    expect(permutations([0, 1, 2, 3]).map((order) =>
      cupVariationNumber(e, canonicalCupAssembly(e, row(order))!),
    )).toEqual(numbers);
  });

  it("ignores drag positions, link order and source/target direction", () => {
    const e = event();
    const a = row([1, 3, 2, 0]);
    const b: CupAssembly = {
      positions: a.positions.map((p) => ({ x: p.x - 1000, y: p.y + 250 })),
      connections: [...a.connections].reverse().map((c) => ({
        sourceIndex: c.targetIndex, sourcePortIndex: c.targetPortIndex,
        targetIndex: c.sourceIndex, targetPortIndex: c.sourcePortIndex,
      })),
    };
    expect(canonicalCupAssembly(e, a)).toEqual(canonicalCupAssembly(e, b));
    expect(cupVariationNumber(e, canonicalCupAssembly(e, a)!)).toBe(
      cupVariationNumber(e, canonicalCupAssembly(e, b)!),
    );
  });

  it("infers coincident grid sides and reserves variation one for the original", () => {
    const e = event(true);
    const a: CupAssembly = {
      positions: e.initialPositions,
      connections: [
        { sourceIndex: 0, sourcePortIndex: 1, targetIndex: 1, targetPortIndex: 3 },
        { sourceIndex: 0, sourcePortIndex: 2, targetIndex: 2, targetPortIndex: 0 },
        { sourceIndex: 2, sourcePortIndex: 1, targetIndex: 3, targetPortIndex: 3 },
      ],
    };
    const canonical = canonicalCupAssembly(e, a)!;
    expect(canonical.connections).toHaveLength(4);
    expect(cupVariationNumber(e, canonical)).toBe(1n);
    expect(cupVariationNumber({ ...e, id: 1 }, canonical)).toBe(1n);
    const rearranged = canonicalCupAssembly(e, {
      ...a,
      connections: [
        { sourceIndex: 1, sourcePortIndex: 1, targetIndex: 0, targetPortIndex: 3 },
        { sourceIndex: 1, sourcePortIndex: 2, targetIndex: 2, targetPortIndex: 0 },
        { sourceIndex: 0, sourcePortIndex: 2, targetIndex: 3, targetPortIndex: 0 },
        { sourceIndex: 2, sourcePortIndex: 1, targetIndex: 3, targetPortIndex: 3 },
      ],
    })!;
    expect(rearranged).toBeDefined();
    expect(cupVariationNumber(e, rearranged)).not.toBe(1n);
    expect(canonicalCupAssembly(e, {
      ...a,
      connections: [...a.connections, { sourceIndex: 1, sourcePortIndex: 2, targetIndex: 3, targetPortIndex: 0 }],
    })).toEqual(canonical);
    expect(canonicalCupAssembly(e, { ...a, connections: [] })).toBeUndefined();
  });

  it("exports identical bytes and link for repeat Cup downloads", async () => {
    const e = event();
    const assembly = row([1, 3, 2, 0]);
    const translated = {
      ...assembly,
      positions: assembly.positions.map((p) => ({ x: p.x + 250, y: p.y - 200 })),
      connections: [...assembly.connections].reverse(),
    };
    const a = elmaLevelFromEditorState(assembleLevel(e, canonicalCupAssembly(e, assembly)!));
    const b = elmaLevelFromEditorState(assembleLevel(e, canonicalCupAssembly(e, translated)!));
    const options = { deterministic: true };
    const first = await levelToBlob(a, options).arrayBuffer();
    const second = await levelToBlob(b, options).arrayBuffer();
    const repeat = await levelToBlob(a, options).arrayBuffer();
    expect(a.link).toBe(b.link);
    expect(new Uint8Array(first)).toEqual(new Uint8Array(second));
    expect(new Uint8Array(first)).toEqual(new Uint8Array(repeat));
  });
});
