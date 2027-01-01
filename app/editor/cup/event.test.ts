import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { assembleLevel, canonicalCupAssembly, cupVariationNumber, canPassBetween, createPartitionEvent, findSnap, connectSnap, getCupVariation, type CupAssembly, type CupBlock, type CupEvent } from "./event";
import { getDefaultLevel, elmaLevelFromEditorState, editorLevelFromBuffer } from "~/editor/helpers/level-parser";
import { cupEvents, cupInternalLevels } from "./event-definitions";
import { findBoundary, moveBoundary, splitRectangle } from "./split-tool";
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

describe("Cup event partitions", () => {
  it("keeps Warm Up and promotes Spiral with its existing test split", () => {
    expect(cupEvents.map(({ id, title }) => ({ id, title }))).toEqual([
      { id: 1, title: "Warm Up" },
      { id: 2, title: "Spiral" },
    ]);
    const spiral = cupInternalLevels.find(({ id }) => id === 18)!;
    expect(cupEvents[1].assetName).toBe(spiral.assetName);
    expect(cupEvents[1].grid).toBe(spiral.grid);
    const level = getDefaultLevel();
    const internal = createPartitionEvent({ ...spiral, kind: "internal" }, level);
    const official = createPartitionEvent({ ...cupEvents[1], kind: "event" }, level);
    expect(official.blocks).toEqual(internal.blocks);
    expect(official.initialPositions).toEqual(internal.initialPositions);
    expect(cupInternalLevels.slice(0, 2).every(({ grid }) => grid === undefined)).toBe(true);
  });

  it.each(cupInternalLevels.slice(2))("can assemble event $id ($title) via playable centered seams", async (definition) => {
    const bytes = readFileSync(
      new URL(`../../../public/assets/lev/${definition.assetName}.lev`, import.meta.url),
    );
    const level = await editorLevelFromBuffer(Uint8Array.from(bytes).buffer);
    const e = createPartitionEvent(definition, level);
    const grid = definition.grid!;
    expect(e.blocks.length).toBeGreaterThanOrEqual(12);
    if (grid.cells) {
      expect(grid.cells).toHaveLength(grid.y.length + 1);
      expect(grid.cells.every((row) => row.length === grid.x.length + 1)).toBe(true);
      expect(e.blocks).toHaveLength(new Set(grid.cells.join("")).size);
    }
    // No overlaps or omitted cells: merged pieces still tile the footprint.
    const bounds = e.blocks.map(({ footprint }) => footprint);
    let totalArea = 0;
    for (const [i, a] of bounds.entries()) {
      totalArea += (a.max.x - a.min.x) * (a.max.y - a.min.y);
      for (const b of bounds.slice(i + 1)) {
        const width = Math.min(a.max.x, b.max.x) - Math.max(a.min.x, b.min.x);
        const height = Math.min(a.max.y, b.max.y) - Math.max(a.min.y, b.min.y);
        expect(width <= 1e-7 || height <= 1e-7).toBe(true);
      }
    }
    const width = Math.max(...bounds.map((b) => b.max.x)) - Math.min(...bounds.map((b) => b.min.x));
    const height = Math.max(...bounds.map((b) => b.max.y)) - Math.min(...bounds.map((b) => b.min.y));
    expect(totalArea).toBeCloseTo(width * height, 6);

    const original = { x: 0, y: 0 };
    let assembly: CupAssembly = {
      positions: e.blocks.map((_, index) =>
        index === 0 ? original : { x: 10000 + index * 1000, y: 10000 },
      ),
      connections: [],
    };
    const center = (port: CupBlock["ports"][number]) => ({
      x: (port.from.x + port.to.x) / 2,
      y: (port.from.y + port.to.y) / 2,
    });
    const placed = new Set([0]);
    for (const index of placed) {
      for (const [next, block] of e.blocks.entries()) {
        if (placed.has(next)) continue;
        const matches = e.blocks[index].ports.some((a) =>
          block.ports.some((b) => {
            const p = center(a), q = center(b);
            return canPassBetween(a, b) && Math.hypot(p.x - q.x, p.y - q.y) < 1e-6;
          }),
        );
        if (!matches) continue;
        assembly.positions[next] = original;
        const moving = new Set([next]);
        const snap = findSnap(e, assembly, moving, 0.00001);
        expect(snap).toBeDefined();
        assembly = connectSnap(e, assembly, moving, snap);
        placed.add(next);
      }
    }
    expect(placed.size).toBe(e.blocks.length);
    expect(getCupVariation(e, assembly)?.number).toBe("001");

    const assembled = assembleLevel(e, assembly);
    expect(assembled.apples).toHaveLength(level.apples.length);
    expect(assembled.killers).toHaveLength(level.killers.length);
    expect(assembled.flowers).toHaveLength(level.flowers.length);
    expect(assembled.pictures).toHaveLength(level.pictures.length);
    expect(assembled.start).toEqual(level.start);
  });
});


// One verified alternative for each redesigned event, encoded as the right
// and bottom neighbor of each block (base 36, 0 means no connection).
// These keep the partition tuning grounded in complete alternate assemblies.
const alternativeAssemblies: Record<number, string> = {
  3: "2b3i4d5e6f7g8h9caj0k00000000000000000000",
  4: "080f4d506070000e00b0c090agf0g0h0i0j0k000",
  5: "0o3e405060708090a0b00n2d0000g0h0i0j0k0l0m0n0o000",
  6: "2738495a6b0c0j0e0f0g0h0ik00k0l0m0n0o000000000000",
  7: "04070506080kae0a0m0c0h000jfd0i090g0l0n7b0000o000",
  8: "0d3740h0i0008e90a0b0c000eknlo05060j00000m0f0g0p0q000",
  9: "f90040607e5d800ca0b0g00000203000",
  10: "2d3j405h6i708l9ma0b0c00o00f0000000e0k0g000n00000",
  11: "20304c5a6e008090d000c000b0f0g000",
  12: "2a304c5e6d70800mb000c000g000h0f0i0j000l0m000",
  13: "26304k5b0070800000bgchd009f0g000i0j00000",
  14: "0a0d4g5h6i0j0b100c0e0k0m0ff0g0000000k0l0m000",
  15: "0030180d697a8b0c0e0f0000e000g000",
  16: "25364708090a0b0c0d0e0f0g0j0i0h0k00000000",
  17: "273849006f000b0cad0e000000fi0j70i000k000",
  18: "20304a5c6d0e809ha0bk0g000000l0m000j0k000h000",
  19: "263748590a000b0000000gdh000jgkhnimjl0o0000000000",
  20: "203049gah0700d9e00b0c0000if050600000",
  21: "28394a5k6c70000e000g00di00f000h000j0b000",
  22: "20304009cad0809e00006070e0f0g000",
  23: "2030400c8f0g6d9ea0b0cj0k000000f0j0h00000",
  24: "k03040506070809i00bl00d0e0f0g0h0i01020l0m000",
  25: "203040506j70009dj0k0ch0ie00lgmhn0o00b0l0000000p0q000",
  26: "253647080c0b0a090g0f0e0d0h0i0j0k00000000",
  27: "0f304a5060000e90bhc0a0d0e000g0i0j0h0k0l0m0n0o000",
  28: "045g0507000eg9hjaced000fb8000i000k000000",
  29: "203040607b0a8000a0b0c0d0em0ng0h0i0k0l0j0m00000",
  30: "2837495a6b0c000000000000",
  31: "c60f4050007bgha00j0008300i290ke0d0000000",
  32: "243000h0i07d8e0f0mb0c0d000000l5060j0k0l0m000",
  33: "063b4c0dg708090a0ebf0000000h0i000mj0k0l0m000",
  34: "253f470809000b0cad0e060g00000000",
  35: "203500506c0d0g0f0eb0c000e0f0g000",
  36: "25364708090m0e0b0c0000df0g0h000kil0ak0000000",
  37: "2708j00a0b0c0d9e0f0gch000j0kglhmin0o000000000000",
  38: "00060a1760090b9cadbe0f0g0h0i0j000k0l0m000000",
  39: "2d30405060708090a0b0c00j00fk00d0i0j00ul0m0n0o0p0q0r0s0t0u000",
  40: "253i470809000b0fac0d0e0g0h0600000000",
  41: "2730498a0f005ce000bd0g0000006000",
  42: "263708050b0a09bc000e00dg00fi0jhk0l0m0n0o00000000",
  43: "0508060a07098b9cad0e000g0f000000",
  44: "3615070c08094a0d0e0b000g0hfi0j0k0l0m0n0o00000000",
  45: "0430050608098a00acbd0e0f0g0h000j0kj00000",
  46: "2809405060700e0fagbhci0jm00l0m0n0o0pkqlr0s00000000000000",
  47: "060b4750000a8c9000bfcgdhei0j0l0k0m0000000000",
  48: "253040086970000cadbe000g00f00000",
  49: "2030506d4e7f8000a0b0c0e00000g000",
  50: "0l3o40006k00m0p0ad0echdi0jkg000800000nf7o0000090q000",
  51: "2b394a586c700000000i00dkenfmgl0oi0j0000000000000",
  52: "2c3h4e5f6g7d8i90a0b000000000000000j0k000",
  53: "203d4c5b6e708000a0d0000000f000",
  54: "0d37405060009ca080b00hfj0ig0e00000j0k0l0m000",
};

it.each(cupInternalLevels.slice(2))("has a non-original valid variation for event $id ($title)", async (definition) => {
  const bytes = readFileSync(
    new URL(`../../../public/assets/lev/${definition.assetName}.lev`, import.meta.url),
  );
  const level = await editorLevelFromBuffer(Uint8Array.from(bytes).buffer);
  const e = createPartitionEvent(definition, level);
  const encoded = alternativeAssemblies[e.id];
  expect(encoded).toHaveLength(e.blocks.length * 2);
  const connections: CupAssembly["connections"] = [];
  for (let index = 0; index < encoded.length; index++) {
    const target = parseInt(encoded[index], 36);
    if (!target) continue;
    const sourcePortIndex = index % 2 === 0 ? 1 : 2;
    connections.push({
      sourceIndex: Math.floor(index / 2),
      sourcePortIndex,
      targetIndex: target - 1,
      targetPortIndex: (sourcePortIndex + 2) % 4,
    });
  }
  const variation = getCupVariation(e, {
    positions: e.initialPositions,
    connections,
  });
  expect(variation).toBeDefined();
  expect(variation?.number).not.toBe("001");
});


describe("Cup testing partitions", () => {
  it("subdivides just the clicked rectangle and preserves the full footprint", () => {
    const original = [{ min: { x: 0, y: 0 }, max: { x: 12, y: 8 } }];
    const vertical = splitRectangle(original, { x: 4, y: 3 }, "x");
    const result = splitRectangle(vertical, { x: 7, y: 5 }, "y");
    expect(result).toEqual([
      { min: { x: 0, y: 0 }, max: { x: 4, y: 8 } },
      { min: { x: 4, y: 0 }, max: { x: 12, y: 5 } },
      { min: { x: 4, y: 5 }, max: { x: 12, y: 8 } },
    ]);
    expect(splitRectangle(result, { x: 4, y: 5 }, "x")).toBe(result);
    expect(original).toHaveLength(1);
  });

  it("splits evenly on either axis regardless of where the block is clicked", () => {
    const original = [{ min: { x: 0, y: 0 }, max: { x: 12, y: 8 } }];
    const columns = splitRectangle(original, { x: 1, y: 1 }, "x", 3);
    expect(columns).toEqual(splitRectangle(original, { x: 11, y: 7 }, "x", 3));
    expect(columns.map(({ min, max }) => [min.x, max.x])).toEqual([[0, 4], [4, 8], [8, 12]]);
    const grid = splitRectangle(columns, { x: 5, y: 7 }, "y", 4);
    expect(grid).toHaveLength(6);
    expect(grid.slice(1, 5).map(({ min, max }) => [min.y, max.y])).toEqual([[0, 2], [2, 4], [4, 6], [6, 8]]);
    expect(grid[0]).toBe(columns[0]);
    expect(grid[5]).toBe(columns[2]);
  });

  it("rejects the entire equal split if it would exceed partition constraints", () => {
    const original = Array.from({ length: 62 }, (_, i) => ({
      min: { x: i, y: 0 }, max: { x: i + 1, y: 1 },
    }));
    expect(splitRectangle(original, { x: 0.5, y: 0.5 }, "x", 4)).toBe(original);
    expect(splitRectangle(original, { x: 0.5, y: 0.5 }, "x", 3)).toHaveLength(64);
    const narrow = [{ min: { x: 0, y: 0 }, max: { x: 0.025, y: 1 } }];
    expect(splitRectangle(narrow, { x: 0.01, y: 0.5 }, "x", 3)).toBe(narrow);
  });

  it("moves a shared boundary at a T-junction without leaving any gaps", () => {
    const rectangles = [
      { min: { x: 0, y: 0 }, max: { x: 4, y: 8 } },
      { min: { x: 4, y: 0 }, max: { x: 12, y: 3 } },
      { min: { x: 4, y: 3 }, max: { x: 12, y: 8 } },
    ];
    const boundary = findBoundary(rectangles, { x: 4, y: 1 }, 0.1)!;
    const moved = moveBoundary(rectangles, boundary, 6);
    expect(moved.map(r => [r.min.x, r.max.x])).toEqual([[0, 6], [6, 12], [6, 12]]);
    expect(moveBoundary(rectangles, boundary, 100)[0].max.x).toBeCloseTo(11.99);
    expect(moveBoundary(rectangles, boundary, 4)).toBe(rectangles);
    expect(findBoundary(rectangles, { x: 12, y: 1 }, 0.1)).toBeUndefined();
  });

  it("allows independent boundary segments in a grid and keeps other blocks intact", () => {
    const original = [{ min: { x: 0, y: 0 }, max: { x: 12, y: 8 } }];
    const columns = splitRectangle(original, { x: 1, y: 1 }, "x", 2);
    const left = splitRectangle(columns, { x: 1, y: 1 }, "y", 2);
    const grid = splitRectangle(left, { x: 7, y: 1 }, "y", 2);
    const boundary = findBoundary(grid, { x: 6, y: 1 }, 0.1)!;
    const moved = moveBoundary(grid, boundary, 7);
    expect(moved[0].max.x).toBe(7);
    expect(moved[2].min.x).toBe(7);
    expect(moved[1]).toBe(grid[1]);
    expect(moved[3]).toBe(grid[3]);
    expect(findBoundary([{ min: { x: 0, y: 0 }, max: { x: 4, y: 8 } }, { min: { x: 4, y: 0 }, max: { x: 9, y: 3 } }], { x: 4, y: 1 }, 0.1)).toBeUndefined();
  });

  it("supports a current level and one initial block independently of event 1", () => {
    const level = getDefaultLevel();
    const e = createPartitionEvent({ id: 0, kind: "current", title: "Draft", grid: { x: [], y: [] } }, level);
    expect(e.blocks).toHaveLength(1);
    const rects = e.blocks.map(b => b.footprint);
    const { min, max } = rects[0];
    const divided = splitRectangle(rects, { x: (min.x + max.x) / 2, y: (min.y + max.y) / 2 }, "x");
    const test = createPartitionEvent({ id: 0, kind: "current", title: "Draft" }, level, null, divided);
    expect(test.blocks).toHaveLength(2);
    expect(test.experimental).toBe(true);
    expect(test.blocks.filter(block => block.content.start)).toHaveLength(1);
    expect(test.blocks.flatMap(block => block.content.flowers)).toHaveLength(level.flowers.length);
  });
});


