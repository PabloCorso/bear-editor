import { describe, expect, it } from "vitest";
import type { Polygon } from "~/editor/elma-types";
import {
  createFillMask,
  generateTextureFill,
  type FillAnchor,
  type FillPlacement,
} from "./texture-fill";

function rectangle(
  x: number,
  y: number,
  width: number,
  height: number,
): Polygon {
  return {
    grass: false,
    vertices: [
      { x, y },
      { x: x + width, y },
      { x: x + width, y: y + height },
      { x, y: y + height },
    ],
  };
}

function opaqueMask(name: string, width: number, height: number) {
  return createFillMask(name, {
    width,
    height,
    pixels: new Uint8ClampedArray(width * height * 4).fill(255),
  })!;
}

// Synthetic masks with different aspect ratios; no asset loading is needed.
const masks = [
  opaqueMask("big", 200, 306),
  opaqueMask("wide", 339, 113),
  opaqueMask("small", 48, 48),
];

function expectRectangleCovered(
  placements: FillPlacement[],
  width: number,
  height: number,
) {
  const cores = placements.map(({ mask, position: { x, y } }) => {
    const { core } = masks.find((item) => item.mask === mask)!;
    return {
      minX: x + core.minX,
      maxX: x + core.maxX,
      minY: y + core.minY,
      maxY: y + core.maxY,
    };
  });
  // The rectangle edges partition the target into cells with constant
  // coverage. Checking every cell is stronger than a fixed sampling grid.
  const cuts = (values: number[], limit: number) =>
    [...new Set([0, limit, ...values.filter((v) => v > 0 && v < limit)])].sort(
      (a, b) => a - b,
    );
  const xs = cuts(cores.flatMap((r) => [r.minX, r.maxX]), width);
  const ys = cuts(cores.flatMap((r) => [r.minY, r.maxY]), height);
  for (let i = 1; i < xs.length; i++) {
    for (let j = 1; j < ys.length; j++) {
      const x = (xs[i - 1] + xs[i]) / 2;
      const y = (ys[j - 1] + ys[j]) / 2;
      expect(
        cores.some(
          (r) =>
            x >= r.minX - 1e-10 &&
            x <= r.maxX + 1e-10 &&
            y >= r.minY - 1e-10 &&
            y <= r.maxY + 1e-10,
        ),
      ).toBe(true);
    }
  }
}

describe("fill placement optimization", () => {
  const anchors: FillAnchor[] = [
    "center",
    "top-left",
    "top-right",
    "bottom-left",
    "bottom-right",
  ];
  it.each(anchors)("uses fewer masks for a wide corridor (%s)", (anchor) => {
    const polygon = rectangle(0, 0, 30, 1.5);
    const fill = generateTextureFill(polygon, masks, [], undefined, anchor);
    expect(fill.error).toBeUndefined();
    expect(fill.placements).toHaveLength(5);
    expect(fill.placements.every((p) => p.mask === "wide")).toBe(true);
    expectRectangleCovered(fill.placements, 30, 1.5);
    expect(generateTextureFill(polygon, masks, [], undefined, anchor)).toEqual(
      fill,
    );
  });

  it("keeps the large-mask lattice for tall corridors", () => {
    const fill = generateTextureFill(rectangle(0, 0, 1.5, 30), masks, []);
    expect(fill.error).toBeUndefined();
    expect(fill.placements).toHaveLength(5);
    expect(fill.placements.every((p) => p.mask === "big")).toBe(true);
    expectRectangleCovered(fill.placements, 1.5, 30);
  });

  it("removes a redundant placement while preserving opaque core coverage", () => {
    const fill = generateTextureFill(
      rectangle(0, 0, 7, 7),
      masks,
      [],
      undefined,
      "bottom-right",
    );
    expect(fill.error).toBeUndefined();
    expect(fill.placements).toHaveLength(3);
    expectRectangleCovered(fill.placements, 7, 7);
  });

  it("does not introduce visible spill into protected neighboring terrain", () => {
    const polygon = rectangle(0, 0, 13.8, 2);
    const neighbor = rectangle(0, 2.05, 13.8, 4);
    const fill = generateTextureFill(polygon, masks, [[neighbor.vertices]]);
    expect(fill.error).toBeUndefined();
    expect(fill.placements).toHaveLength(2);
    expectRectangleCovered(fill.placements, 13.8, 2);
    for (const { mask: name, position: { x, y } } of fill.placements) {
      const mask = masks.find((m) => m.mask === name)!;
      const overlapWidth = Math.max(
        0,
        Math.min(x + mask.width, 13.8) - Math.max(x, 0),
      );
      const overlapHeight = Math.max(
        0,
        Math.min(y + mask.height, 6.05) - Math.max(y, 2.05),
      );
      expect(overlapWidth * overlapHeight).toBeLessThan(1e-10);
    }
  });
});
