import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { assembleLevel, canonicalCupAssembly, cupVariationNumber, canPassBetween, createPartitionEvent, findSnap, connectSnap, getCupVariation, type CupAssembly, type CupBlock, type CupEvent } from "./event";
import { getDefaultLevel, elmaLevelFromEditorState, editorLevelFromBuffer } from "~/editor/helpers/level-parser";
import { cupEvents } from "./event-definitions";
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
  it("keeps the first two events on their original splits", () => {
    expect(cupEvents.slice(0, 2).every(({ grid }) => grid === undefined)).toBe(true);
  });

  it.each(cupEvents.slice(2))("can assemble event $id ($title) via playable centered seams", async (definition) => {
    const bytes = readFileSync(
      new URL(`../../../public/assets/lev/${definition.assetName}.lev`, import.meta.url),
    );
    const level = await editorLevelFromBuffer(Uint8Array.from(bytes).buffer);
    const e = createPartitionEvent(definition, level);
    const grid = definition.grid!;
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
  3: "60052736900800a00000",
  4: "0aa50020063700906000",
  5: "3c00abc80720006050009000",
  6: "a0c970b06c00809040200000",
  7: "5000050900cb902cb030a000",
  8: "063d4908ac0a0b650007007000",
  9: "0070172030408000",
  10: "07a0498068005000b0300090",
  11: "3060478500700000",
  12: "9b381a008040a000600000",
  13: "593a0710209000600000",
  14: "30b050180009c00080207040",
  15: "3508840700100000",
  16: "0900402700a506607000",
  17: "905a00a0607000402030",
  18: "070600a5b80a5000309000",
  19: "a2cbd08000b50409307c004000",
  20: "203057000070406080",
  21: "0045160a007000903080",
  22: "0407057618000000",
  23: "06056080380a20000090",
  24: "080a2c09005060c6b0008000",
  25: "d0c88600000930ab5040000060",
  26: "3a000407a09020501000",
  27: "3945700007088a0000b0c000",
  28: "7840000a800020906030",
  29: "b0300650287b0c90a060c000",
  30: "263405500000",
  31: "7005a027960800003000",
  32: "5a0805000940a607b00000",
  33: "0640080aa07090b0806000",
  34: "6036450880502100",
  35: "2405065708708000",
  36: "b0580030007080a0409020",
  37: "25ab400700080a0900600050",
  38: "30605b284090007000b000",
  39: "40088a7d0000005baf6e000030c0e0",
  40: "078500500609203000",
  41: "3406002700856000",
  42: "a0070b05760a0090b030c000",
  43: "3450000586700000",
  44: "c6649030ba00050b00100000",
  45: "04a8050a0b000900b63000",
  46: "0baed020001040e07050c0008060",
  47: "a47007950b280000600000",
  48: "0204160847258000",
  49: "2630470000508000",
  50: "0880000ba93a5cc0d00d609000",
  51: "90340005860c500b20c00000",
  52: "20308608009000a07050",
  53: "0037461000506070",
  54: "04060870a78a090b000000",
};

it.each(cupEvents.slice(2))("has a non-original valid variation for event $id ($title)", async (definition) => {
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
