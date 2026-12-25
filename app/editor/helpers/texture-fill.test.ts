import { describe, expect, it } from "vitest";
import { Clip, type Polygon } from "~/editor/elma-types";
import {
  areaContains,
  buildFillPenalty,
  hasIsolatedFillBoundary,
  resolveFillRegion,
} from "./smart-fill";
import {
  allowsFillSpill,
  nextFillSpill,
  normalizeFillSpill,
  toggleFillSpill,
  type FillSpill,
} from "./fill-spill";
import {
  createFillMask,
  generateTextureFill,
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
  const xs = cuts(
    cores.flatMap((r) => [r.minX, r.maxX]),
    width,
  );
  const ys = cuts(
    cores.flatMap((r) => [r.minY, r.maxY]),
    height,
  );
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
  it("uses fewer masks for a wide corridor deterministically", () => {
    const polygon = rectangle(0, 0, 30, 1.5);
    const fill = generateTextureFill(polygon, masks, []);
    expect(fill.error).toBeUndefined();
    expect(fill.placements).toHaveLength(5);
    expect(fill.placements.every((p) => p.mask === "wide")).toBe(true);
    expectRectangleCovered(fill.placements, 30, 1.5);
    expect(generateTextureFill(polygon, masks, [])).toEqual(fill);
  });

  it("keeps the large-mask lattice for tall corridors", () => {
    const fill = generateTextureFill(rectangle(0, 0, 1.5, 30), masks, []);
    expect(fill.error).toBeUndefined();
    expect(fill.placements).toHaveLength(5);
    expect(fill.placements.every((p) => p.mask === "big")).toBe(true);
    expectRectangleCovered(fill.placements, 1.5, 30);
  });

  it("removes a redundant placement while preserving opaque core coverage", () => {
    const fill = generateTextureFill(rectangle(0, 0, 7, 7), masks, []);
    expect(fill.error).toBeUndefined();
    expect(fill.placements).toHaveLength(3);
    expectRectangleCovered(fill.placements, 7, 7);
  });

  it.each([
    { width: 4, height: 8, count: 80 },
    { width: 3, height: 8, count: 40 },
    { width: 4, height: 10, count: 96 },
  ])(
    "preserves the silhouette conversion count ($width × $height)",
    ({ width, height, count }) => {
      const fill = generateTextureFill(rectangle(0, 0, width, height), masks);
      expect(fill.error).toBeUndefined();
      expect(fill.placements).toHaveLength(count);
      expectRectangleCovered(fill.placements, width, height);
    },
  );

  it.each([
    { width: 8, height: 8, count: 28, small: 20 },
    { width: 8, height: 4, count: 23, small: 17 },
  ])(
    "prefers larger masks along a $width × $height artificial diagonal",
    ({ width, height, count, small }) => {
      const rounded = (
        name: string,
        width: number,
        height: number,
        radius: number,
      ) => {
        const pixels = new Uint8ClampedArray(width * height * 4);
        for (let y = 0; y < height; y++) {
          for (let x = 0; x < width; x++) {
            const dx = Math.max(0, radius - x, x - (width - 1 - radius));
            const dy = Math.max(0, radius - y, y - (height - 1 - radius));
            if (dx * dx + dy * dy <= radius * radius)
              pixels[(y * width + x) * 4 + 3] = 255;
          }
        }
        return createFillMask(name, { width, height, pixels })!;
      };
      const roundedMasks = [
        rounded("big", 200, 306, 12),
        rounded("wide", 339, 113, 12),
        rounded("small", 48, 48, 5),
      ];
      const polygon: Polygon = {
        grass: false,
        vertices: [
          { x: 0, y: 0 },
          { x: width, y: 0 },
          { x: width, y: height },
        ],
      };
      // Same-clip terrain across the artificial closing edge is visible.
      const penalty = [
        [
          [
            { x: 0, y: 0 },
            { x: width, y: height },
            { x: 0, y: height },
          ],
        ],
      ];
      const fill = generateTextureFill(polygon, roundedMasks, penalty);
      expect(fill.error).toBeUndefined();
      expect(fill.placements).toHaveLength(count);
      expect(fill.placements.filter((p) => p.mask === "small")).toHaveLength(
        small,
      );
      const opaque = fill.placements.flatMap(({ mask, position }) => {
        const m = roundedMasks.find((item) => item.mask === mask)!;
        return (m.opaque ?? [m.core]).map((r) => ({
          minX: r.minX + position.x,
          minY: r.minY + position.y,
          maxX: r.maxX + position.x,
          maxY: r.maxY + position.y,
        }));
      });
      // Check the target at pixel centers, including the diagonal itself.
      for (let x = 0.5; x < width * 48; x++) {
        for (let y = 0.5; y <= (x * height) / width; y++) {
          if (
            !opaque.some(
              (r) =>
                x / 48 >= r.minX - 1e-10 &&
                x / 48 <= r.maxX + 1e-10 &&
                y / 48 >= r.minY - 1e-10 &&
                y / 48 <= r.maxY + 1e-10,
            )
          )
            throw new Error(`Uncovered diagonal fill at ${x}, ${y}`);
        }
      }
    },
  );

  it("consolidates aligned tiny masks along the default three-vertex selection", () => {
    const polygon = rectangle(-24, -8, 48, 10);
    const target: Polygon = {
      grass: false,
      vertices: polygon.vertices.slice(0, 3),
    };
    const penalty = [
      [[polygon.vertices[0], polygon.vertices[2], polygon.vertices[3]]],
    ];
    // The bundled LGR's smallest mask is 10 × 10 pixels, not 48 × 48.
    const actualSizes = [
      opaqueMask("big", 200, 306),
      opaqueMask("wide", 339, 113),
      opaqueMask("small", 10, 10),
    ];
    const strict = generateTextureFill(target, actualSizes, penalty);
    const refined = generateTextureFill(
      target,
      actualSizes,
      penalty,
      undefined,
      true,
    );
    expect(strict.error).toBeUndefined();
    expect(refined.error).toBeUndefined();
    expect(refined.placements.length).toBeLessThan(
      strict.placements.length * 0.3,
    );
    const smallCount = refined.placements.filter(
      (p) => p.mask === "small",
    ).length;
    expect(smallCount).toBe(0);
    // The same setting is not used when a real neighboring polygon is
    // within reach, or for whole-polygon and toolbar fills.
    expect(hasIsolatedFillBoundary(target, [polygon], 8)).toBe(true);
    expect(
      hasIsolatedFillBoundary(target, [polygon, rectangle(40, 0, 4, 4)], 8),
    ).toBe(true);
    expect(
      hasIsolatedFillBoundary(target, [polygon, rectangle(26, 0, 4, 4)], 8),
    ).toBe(false);
  });

  it("does not count partially transparent pixels as guaranteed opaque coverage", () => {
    const width = 8;
    const height = 8;
    const pixels = new Uint8ClampedArray(width * height * 4).fill(128);
    for (let y = 1; y < 7; y++)
      for (let x = 1; x < 7; x++) pixels[(y * width + x) * 4 + 3] = 255;
    const mask = createFillMask("translucent-edge", { width, height, pixels })!;
    expect(mask.visible).toBeUndefined(); // Entire sprite has visible pixels.
    expect(mask.opaque).toEqual([
      {
        minX: 2 / 48,
        minY: 2 / 48,
        maxX: 6 / 48,
        maxY: 6 / 48,
      },
    ]);
  });

  it("does not introduce visible spill into protected neighboring terrain", () => {
    const polygon = rectangle(0, 0, 13.8, 2);
    const neighbor = rectangle(0, 2.05, 13.8, 4);
    const fill = generateTextureFill(polygon, masks, [[neighbor.vertices]]);
    expect(fill.error).toBeUndefined();
    expect(fill.placements).toHaveLength(2);
    expectRectangleCovered(fill.placements, 13.8, 2);
    for (const {
      mask: name,
      position: { x, y },
    } of fill.placements) {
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

describe("fill spill policies", () => {
  const modes = ["none", "inside", "outside", "both"] as const;
  it("defaults to no spill and cycles all four independent combinations", () => {
    expect(normalizeFillSpill(undefined)).toBe("none");
    expect(normalizeFillSpill("invalid")).toBe("none");
    for (const [i, mode] of modes.entries()) {
      expect(normalizeFillSpill(mode)).toBe(mode);
      expect(nextFillSpill(mode)).toBe(modes[(i + 1) % modes.length]);
      for (const side of ["inside", "outside"] as const) {
        const updated = toggleFillSpill(mode, side);
        expect(allowsFillSpill(updated, side)).toBe(
          !allowsFillSpill(mode, side),
        );
        const other = side === "inside" ? "outside" : "inside";
        expect(allowsFillSpill(updated, other)).toBe(
          allowsFillSpill(mode, other),
        );
        expect(toggleFillSpill(updated, side)).toBe(mode);
      }
    }
  });

  it.each([Clip.Sky, Clip.Ground])(
    "protects only the requested visible regions (clip %s)",
    (clip) => {
      const target = rectangle(0, 0, 13, 8);
      const nested = rectangle(2, 1.5, 9, 5);
      const pocket = rectangle(2.2, 1.7, 8.6, 4.6);
      const neighbor = rectangle(13.12, 0, 6, 8);
      const polygons =
        clip === Clip.Sky
          ? [target, nested, pocket, neighbor]
          : [rectangle(-1, -1, 22, 11), target, nested, pocket, neighbor];
      const region = resolveFillRegion({ x: 0.2, y: 0.2 }, polygons)!;
      expect(region.clip).toBe(clip);
      const innerPoint = { x: 5, y: 4 };
      const outerPoint = { x: 14, y: 4 };
      const hiddenPoint = { x: 2.1, y: 4 };
      const targetPoint = { x: 0.2, y: 0.2 };
      const strict = buildFillPenalty(target, polygons, clip, 8, region.area);
      expect(strict).toEqual(
        buildFillPenalty(target, polygons, clip, 8, region.area, "none"),
      );
      for (const mode of modes) {
        const penalty = buildFillPenalty(
          target,
          polygons,
          clip,
          8,
          region.area,
          mode,
        );
        expect(areaContains(penalty, innerPoint)).toBe(
          !allowsFillSpill(mode, "inside"),
        );
        expect(areaContains(penalty, outerPoint)).toBe(
          !allowsFillSpill(mode, "outside"),
        );
        expect(areaContains(penalty, hiddenPoint)).toBe(false);
        expect(areaContains(penalty, targetPoint)).toBe(false);
      }
    },
  );

  it("permits masks over enclosed pockets without expanding the coverage target", () => {
    const target = rectangle(0, 0, 13, 8);
    const polygons = [
      target,
      rectangle(2, 1.5, 9, 5),
      rectangle(2.2, 1.7, 8.6, 4.6),
    ];
    const region = resolveFillRegion({ x: 0.2, y: 0.2 }, polygons)!;
    function fill(mode: FillSpill) {
      const penalty = buildFillPenalty(
        target,
        polygons,
        region.clip,
        8,
        region.area,
        mode,
      );
      return generateTextureFill(target, masks, penalty, region.area);
    }
    const strict = fill("none");
    const permissive = fill("inside");
    expect(strict.error).toBeUndefined();
    expect(permissive.error).toBeUndefined();
    expect(permissive.placements.length).toBeLessThan(strict.placements.length);
    expect(areaContains(region.area, { x: 5, y: 4 })).toBe(false);
    for (let x = 0.05; x < 13; x += 0.1) {
      for (let y = 0.05; y < 8; y += 0.1) {
        if (!areaContains(region.area, { x, y })) continue;
        const covered = permissive.placements.some(({ mask, position }) => {
          const { core } = masks.find((item) => item.mask === mask)!;
          return (
            x >= position.x + core.minX &&
            x <= position.x + core.maxX &&
            y >= position.y + core.minY &&
            y <= position.y + core.maxY
          );
        });
        if (!covered) throw new Error(`Uncovered target at ${x}, ${y}`);
      }
    }
  });
});
