import { readFileSync } from "node:fs";
import { decodeLgrSpritePixels } from "./pcx-loader";
import { describe, expect, it } from "vitest";
import { Clip, ElmaLGR, type Polygon } from "~/editor/elma-types";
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
  compactGrassFill,
  createFillMask,
  generateTextureFill,
  polygonArea,
  hasNoProtectedSpill,
  measureProtectedSpill,
  type FillPlacement,
} from "./texture-fill";

import { resolveArtworkGrass, generateArtworkGrass } from "./artwork-grass";

import {
  adjustAutoGrassOptions,
  defaultAutoGrassOptions,
  generateAutoGrassPolygons,
} from "./auto-grass";
import { getSimpleGrassFillQuads } from "~/editor/render/webgl-geometry";
import { composeGrassTexture } from "~/editor/render/grass-renderer";
import type { LgrAssets } from "~/components/lgr-assets";
import { getGrassEdgeIndices } from "~/editor/render/world-geometry";
import {
  isPointInPolygon,
  isWorldPointInGroundRegion,
} from "./polygon-helpers";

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
  it("measures clipped areas for concave rings, sloped edges and holes", () => {
    const concave = [
      { x: 0, y: 0 },
      { x: 6, y: 0 },
      { x: 6, y: 6 },
      { x: 4, y: 6 },
      { x: 4, y: 2 },
      { x: 2, y: 2 },
      { x: 2, y: 6 },
      { x: 0, y: 6 },
    ];
    const triangle = [
      { x: 0, y: 0 },
      { x: 6, y: 3 },
      { x: 0, y: 6 },
    ];
    const hole = [
      { x: 3, y: 1 },
      { x: 5, y: 3 },
      { x: 3, y: 5 },
      { x: 1, y: 3 },
    ];
    const cases = [
      { rings: [concave], x: 1, y: 3, width: 4, height: 2, expected: 4 },
      { rings: [triangle], x: 2, y: 1, width: 2, height: 4, expected: 6 },
      {
        rings: [rectangle(0, 0, 6, 6).vertices, hole],
        x: 0,
        y: 0,
        width: 3,
        height: 3,
        expected: 7,
      },
      {
        rings: [rectangle(0, 0, 6, 6).vertices, hole],
        x: 2,
        y: 2,
        width: 2,
        height: 2,
        expected: 0,
      },
    ];
    for (const { rings, x, y, width, height, expected } of cases) {
      const mask = {
        mask: "solid",
        width,
        height,
        core: { minX: 0, minY: 0, maxX: width, maxY: height },
      };
      for (const offset of [0, 10000, -10000]) {
        const translated = rings.map((ring) =>
          ring.map((v) => ({ x: v.x + offset, y: v.y - offset })),
        );
        for (const reverse of [false, true]) {
          const penalty = [
            translated.map((ring) => (reverse ? [...ring].reverse() : ring)),
          ];
          expect(
            measureProtectedSpill(
              [{ mask: "solid", position: { x: x + offset, y: y - offset } }],
              [mask],
              penalty,
            ),
          ).toBeCloseTo(expected, 9);
        }
      }
    }
  });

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

describe("artwork grass prototype", () => {
  it("uses the shared AutoGrass height and end inset independently", () => {
    const sky = rectangle(0, 0, 12, 4);
    const baseline = resolveArtworkGrass(sky, [sky])!;
    const taller = resolveArtworkGrass(sky, [sky], {
      ...defaultAutoGrassOptions,
      depth: 1,
    })!;
    const inset = resolveArtworkGrass(sky, [sky], {
      ...defaultAutoGrassOptions,
      endInset: 1,
    })!;
    expect(areaContains(baseline.area, { x: 6, y: 4.5 })).toBe(false);
    // Tall artwork must remain connected to the floor, not float below it.
    expect(areaContains(taller.area, { x: 6, y: 4.03 })).toBe(true);
    expect(areaContains(taller.area, { x: 6, y: 4.5 })).toBe(true);
    expect(areaContains(taller.area, { x: 6, y: 5.1 })).toBe(false);
    expect(areaContains(baseline.area, { x: 0.5, y: 4.1 })).toBe(true);
    expect(areaContains(inset.area, { x: 0.5, y: 4.1 })).toBe(false);
    expect(areaContains(inset.area, { x: 6, y: 4.1 })).toBe(true);
    expect(
      resolveArtworkGrass(sky, [sky], {
        ...defaultAutoGrassOptions,
        endInset: 7,
      }),
    ).toBeNull();
    expect(
      adjustAutoGrassOptions(defaultAutoGrassOptions, "depth", -999),
    ).toEqual({ depth: 1 / 48 });
    expect(
      adjustAutoGrassOptions(defaultAutoGrassOptions, "endInset", -999),
    ).toEqual({ endInset: 0 });
    expect(
      adjustAutoGrassOptions(defaultAutoGrassOptions, "endInset", 999),
    ).toEqual({ endInset: 200 / 48 });
  });

  it("matches the native simple grass geometry on flats, slopes and joined corners", () => {
    const sky: Polygon = {
      grass: false,
      vertices: [
        { x: 0, y: 0 },
        { x: 12, y: 0 },
        { x: 12, y: 4 },
        { x: 8, y: 6 },
        { x: 5, y: 5 },
        { x: 0, y: 5 },
      ],
    };
    const island = rectangle(5, 2, 1, 1);
    const polygons = [sky, island];
    for (const target of polygons) {
      const native = generateAutoGrassPolygons({
        polygons,
        sourcePolygons: [target],
      });
      const quads = native.flatMap((p) =>
        getSimpleGrassFillQuads({
          vertices: p.vertices,
          grassEdgeIndices: getGrassEdgeIndices(p.vertices),
          zoom: 48,
          depth: 16 / 48,
        }),
      );
      const region = resolveArtworkGrass(target, polygons)!;
      expect(region).not.toBeNull();
      for (let x = 0.013; x < 12; x += 0.07)
        for (let y = 0.031; y < 7; y += 0.07) {
          const pt = { x, y };
          const expected =
            isWorldPointInGroundRegion(pt, polygons) &&
            quads.some((quad) => isPointInPolygon(pt, [...quad]));
          expect(areaContains(region.area, pt)).toBe(expected);
        }
    }
  });

  it("uses two wide masks for a 600px flat floor, with no protected spill", () => {
    const sky = rectangle(0, 0, 600 / 48, 4);
    const region = resolveArtworkGrass(sky, [sky])!;
    expect(region).not.toBeNull();
    expect(areaContains(region.area, { x: 3, y: 4 + 8 / 48 })).toBe(true);
    expect(areaContains(region.area, { x: 3, y: -8 / 48 })).toBe(false);
    expect(areaContains(region.area, { x: -8 / 48, y: 2 })).toBe(false);
    const result = generateArtworkGrass(sky, [sky], masks, region);
    expect(result.error).toBeUndefined();
    expect(result.placements).toHaveLength(2);
    expect(result.placements.every((p) => p.mask === "wide")).toBe(true);
    const penalty = buildFillPenalty(
      sky,
      [sky],
      Clip.Ground,
      8,
      region.allowance,
    );
    expect(hasNoProtectedSpill(result.placements, masks, penalty)).toBe(true);
  });

  it("compacts staggered interior masks but keeps the narrow lower edge", () => {
    const px = 1 / 48;
    const small = opaqueMask("small", 10, 10);
    const wide = opaqueMask("wide", 40, 20);
    const tall = opaqueMask("tall", 20, 40);
    const masks = [small, wide, tall];
    // Two staggered rows above a narrow lower step. A large mask may reach
    // into clipped-away sky, but must not extend below the grass band.
    const area = [
      [rectangle(0, 0, 32 * px, 16 * px).vertices],
      [rectangle(32 * px, 8 * px, 8 * px, 16 * px).vertices],
    ];
    const penalty = [
      [rectangle(0, 16 * px, 32 * px, 40 * px).vertices],
      [rectangle(32 * px, 24 * px, 80 * px, 40 * px).vertices],
    ];
    const placements = [
      ...[0, 8, 16, 24].map((x) => ({
        mask: "small",
        position: { x: x * px, y: -px },
      })),
      ...[0, 8, 16, 24].map((x) => ({
        mask: "small",
        position: { x: x * px, y: 7 * px },
      })),
      { mask: "small", position: { x: 31 * px, y: 15 * px } },
    ];
    const result = compactGrassFill({ placements }, masks, area, penalty);
    expect(result.placements.length).toBeLessThan(placements.length);
    expect(result.placements.some((p) => p.mask !== "small")).toBe(true);
    expect(result.placements).toContainEqual(placements[placements.length - 1]);
    expect(
      measureProtectedSpill(result.placements, masks, penalty),
    ).toBeLessThanOrEqual(
      measureProtectedSpill(placements, masks, penalty) + 1e-9,
    );
    expect(compactGrassFill({ placements }, masks, area, penalty)).toEqual(
      result,
    );
  });

  it("uses the island top, not its underside, independent of winding", () => {
    const sky = rectangle(-10, -10, 20, 20);
    const island = rectangle(-3, -1, 6, 3);
    const polygons = [sky, island];
    const band = resolveArtworkGrass(island, polygons)!;
    expect(areaContains(band.area, { x: 0, y: -1 + 8 / 48 })).toBe(true);
    expect(areaContains(band.area, { x: 0, y: 2 + 8 / 48 })).toBe(false);
    const reversed = { ...island, vertices: [...island.vertices].reverse() };
    const other = resolveArtworkGrass(reversed, [sky, reversed])!;
    expect(areaContains(other.area, { x: 0, y: -1 + 8 / 48 })).toBe(true);
    expect(areaContains(other.area, { x: 0, y: 2 - 8 / 48 })).toBe(false);
  });

  it("joins flat and sloped floors, excludes walls and ceilings", () => {
    const sky: Polygon = {
      grass: false,
      vertices: [
        { x: 0, y: 0 },
        { x: 12, y: 0 },
        { x: 12, y: 4 },
        { x: 6, y: 5 },
        { x: 0, y: 5 },
      ],
    };
    const region = resolveArtworkGrass(sky, [sky])!;
    expect(areaContains(region.area, { x: 3, y: 5 + 8 / 48 })).toBe(true);
    expect(areaContains(region.area, { x: 9, y: 4.5 + 8 / 48 })).toBe(true);
    expect(areaContains(region.area, { x: 6, y: 5 + 8 / 48 })).toBe(true);
    expect(areaContains(region.area, { x: 6, y: -8 / 48 })).toBe(false);
    expect(areaContains(region.area, { x: 12 + 8 / 48, y: 2 })).toBe(false);
    const result = generateArtworkGrass(sky, [sky], masks, region);
    expect(result.error).toBeUndefined();
    expect(result.placements.length).toBeGreaterThan(0);
    expect(generateArtworkGrass(sky, [sky], masks, region)).toEqual(result);
  });

  it("clips the band to thin ground, including a nested sky pocket", () => {
    const sky = rectangle(-10, -10, 20, 20);
    const island = rectangle(-4, 0, 8, 0.2);
    const pocket = rectangle(-1, 0.08, 2, 0.08);
    const region = resolveArtworkGrass(island, [sky, island, pocket])!;
    expect(areaContains(region.area, { x: 2, y: 0.1 })).toBe(true);
    expect(areaContains(region.area, { x: 0, y: 0.12 })).toBe(false);
    expect(areaContains(region.area, { x: 2, y: 0.25 })).toBe(false);
  });

  it("does not grass a ceiling or steep walls", () => {
    const sky: Polygon = {
      grass: false,
      vertices: [
        { x: 0, y: 0 },
        { x: 2, y: 0 },
        { x: 1, y: 4 },
      ],
    };
    expect(resolveArtworkGrass(sky, [sky])).toBeNull();
  });

  it("supports ordinary fixed-size color pictures", () => {
    const sky = rectangle(0, 0, 3, 4);
    const region = resolveArtworkGrass(sky, [sky])!;
    const sprite = {
      mask: "color",
      width: 2.7,
      height: 1,
      core: { minX: 0, minY: 0, maxX: 2.7, maxY: 1 },
    };
    const result = generateArtworkGrass(sky, [sky], [sprite], region);
    expect(result.placements).toHaveLength(1);
    expect(result.placements[0].mask).toBe("color");
    expect(result.placements[0].position.y).toBeCloseTo(4 + 17 / 48 - 1, 2);
  });
  it("rejects a large color sprite that would paint the roof", () => {
    const sky = rectangle(0, 0, 3, 2);
    const region = resolveArtworkGrass(sky, [sky])!;
    const sprite = {
      mask: "oversize",
      width: 10,
      height: 10,
      core: { minX: 0, minY: 0, maxX: 10, maxY: 10 },
    };
    const result = generateArtworkGrass(sky, [sky], [sprite], region);
    expect(result.placements).toEqual([]);
    expect(result.error).toBeUndefined();
  });
});

describe("artwork grass with Default.lgr", () => {
  function loadMasks() {
    const lgr = ElmaLGR.from(readFileSync("app/assets/lgr/Default.lgr"));
    return lgr.pictureData.flatMap((picture) => {
      const name = picture.name.toLowerCase().replace(/\.pcx$/, "");
      if (!["maskbig", "maskhor", "masklitt", "masktop"].includes(name))
        return [];
      const declaration = lgr.pictureList.find(
        (item) => item.name.toLowerCase().replace(/\.pcx$/, "") === name,
      );
      const mask = createFillMask(
        name,
        decodeLgrSpritePixels(picture, declaration),
      );
      return mask ? [mask] : [];
    });
  }

  it("keeps complete grass fills on large rounded boundaries", () => {
    const realMasks = loadMasks();
    for (const [width, height, count, maxPictures, maxTiny] of [
      [50, 30, 96, 681, 390],
      [100, 60, 160, 1300, 695],
    ]) {
      const floor: Polygon = {
        grass: false,
        vertices: Array.from({ length: count }, (_, i) => ({
          x: (width / 2) * Math.cos((i * Math.PI * 2) / count),
          y: (height / 2) * Math.sin((i * Math.PI * 2) / count),
        })),
      };
      const region = resolveArtworkGrass(floor, [floor])!;
      const result = generateArtworkGrass(floor, [floor], realMasks, region);
      expect(result.error).toBeUndefined();
      expect(result.placements.length).toBeGreaterThan(0);
      // Before grass compaction: 1,053 and 2,145 pictures, respectively.
      expect(result.placements.length).toBeLessThanOrEqual(maxPictures);
      expect(
        result.placements.filter((p) => p.mask === "masklitt").length,
      ).toBeLessThanOrEqual(maxTiny);
      for (const [outer] of region.area) {
        for (const { x, y } of outer) {
          expect(
            result.placements.some(({ mask, position }) => {
              const { core, coreInset = 0 } = realMasks.find(
                (m) => m.mask === mask,
              )!;
              return (
                x >= position.x + core.minX - coreInset - 1e-8 &&
                x <= position.x + core.maxX + coreInset + 1e-8 &&
                y >= position.y + core.minY - coreInset - 1e-8 &&
                y <= position.y + core.maxY + coreInset + 1e-8
              );
            }),
          ).toBe(true);
        }
      }
    }
  }, 20000);

  it("fills custom heights and end insets with real masks on a slope", () => {
    const floor: Polygon = {
      grass: false,
      vertices: [
        { x: 0, y: 0 },
        { x: 6, y: 0 },
        { x: 6, y: 7 },
        { x: 0, y: 6 },
      ],
    };
    const realMasks = loadMasks();
    for (const [height, endInset] of [
      [12, 0],
      [24, 24],
      [48, 32],
    ]) {
      const region = resolveArtworkGrass(floor, [floor], {
        depth: height / 48,
        endInset: endInset / 48,
      })!;
      expect(region).not.toBeNull();
      const result = generateArtworkGrass(floor, [floor], realMasks, region);
      expect(
        result.error,
        `height ${height}, inset ${endInset}`,
      ).toBeUndefined();
      expect(result.placements.length).toBeGreaterThan(0);
      expect(areaContains(region.area, { x: 3, y: 6.51 })).toBe(true);
    }
  });

  it("covers real sloped floors in both directions, including long diagonal bands", () => {
    const realMasks = loadMasks();
    for (const [width, rise, maxPictures] of [
      [4, 0.5, 101],
      [4, 1, 117],
      [4, 2, 81],
      [4, 4, 103],
      [4, 6, 144],
      [12, -6, 258],
      [24, 12, 449],
    ]) {
      const floor: Polygon = {
        grass: false,
        vertices: [
          { x: 0, y: 0 },
          { x: width, y: 0 },
          { x: width, y: 10 + rise },
          { x: 0, y: 10 },
        ],
      };
      const region = resolveArtworkGrass(floor, [floor])!;
      expect(region, `region ${width}/${rise}`).not.toBeNull();
      const result = generateArtworkGrass(floor, [floor], realMasks, region);
      expect(result.error, `slope ${width}/${rise}`).toBeUndefined();
      expect(result.placements.length).toBeGreaterThan(0);
      expect(result.placements.length).toBeLessThanOrEqual(maxPictures);
      const areaSize = region.area.reduce(
        (sum, [outer, ...holes]) =>
          sum +
          polygonArea(outer) -
          holes.reduce((sum, ring) => sum + polygonArea(ring), 0),
        0,
      );
      const penalty = buildFillPenalty(
        floor,
        [floor],
        Clip.Ground,
        8,
        region.allowance,
      );
      expect(
        measureProtectedSpill(result.placements, realMasks, penalty),
      ).toBeLessThan(areaSize * 0.3);
      // Sample the actual native target, not an approximate vertical strip.
      const byName = new Map(realMasks.map((mask) => [mask.mask, mask]));
      for (let x = 0.013; x < width; x += 0.073) {
        const surface = 10 + (rise * x) / width;
        for (let y = surface - 0.1; y < surface + 1.1; y += 0.041) {
          if (!areaContains(region.area, { x, y })) continue;
          expect(
            result.placements.some(({ mask, position }) => {
              const { core, coreInset = 0 } = byName.get(mask)!;
              return (
                x >= position.x + core.minX - coreInset &&
                x <= position.x + core.maxX + coreInset &&
                y >= position.y + core.minY - coreInset &&
                y <= position.y + core.maxY + coreInset
              );
            }),
            `coverage ${width}/${rise} at ${x},${y}`,
          ).toBe(true);
        }
      }
    }
  }, 20000);

  it("uses real standard masks on flat and mixed floors", () => {
    const realMasks = loadMasks();
    const sky = rectangle(0, 0, 600 / 48, 8);
    const region = resolveArtworkGrass(sky, [sky])!;
    const result = generateArtworkGrass(sky, [sky], realMasks, region);
    expect(result.error).toBeUndefined();
    expect(result.placements.map((p) => p.mask)).toEqual([
      "maskhor",
      "maskhor",
    ]);
    expect(
      hasNoProtectedSpill(
        result.placements,
        realMasks,
        buildFillPenalty(sky, [sky], Clip.Ground, 8, region.allowance),
      ),
    ).toBe(true);
    const slope: Polygon = {
      grass: false,
      vertices: [
        { x: 0, y: 0 },
        { x: 12.5, y: 0 },
        { x: 12.5, y: 8 },
        { x: 6, y: 9 },
        { x: 0, y: 9 },
      ],
    };
    const slopedRegion = resolveArtworkGrass(slope, [slope])!;
    const sloped = generateArtworkGrass(
      slope,
      [slope],
      realMasks,
      slopedRegion,
    );
    expect(sloped.error).toBeUndefined();
    const sp = buildFillPenalty(
      slope,
      [slope],
      Clip.Ground,
      8,
      slopedRegion.allowance,
    );
    const spill = measureProtectedSpill(sloped.placements, realMasks, sp);
    expect(spill).toBeLessThan(0.12);
    expect(sloped.placements.length).toBeGreaterThan(0);
    expect(sloped.placements.length).toBeLessThanOrEqual(176);
    for (let x = 0.2; x < 12.3; x += 1 / 6) {
      const y = x < 6 ? 9 : 9 - (x - 6) / 6.5;
      for (const depth of [4, 8, 12]) {
        expect(
          sloped.placements.some(({ mask, position }) => {
            const m = realMasks.find((item) => item.mask === mask)!;
            const inset = m.coreInset ?? 0;
            return (
              x >= position.x + m.core.minX - inset - 1e-8 &&
              x <= position.x + m.core.maxX + inset + 1e-8 &&
              y + depth / 48 >= position.y + m.core.minY - inset - 1e-8 &&
              y + depth / 48 <= position.y + m.core.maxY + inset + 1e-8
            );
          }),
        ).toBe(true);
      }
    }
  });
});

it("rejects oversized grass compositions before allocating a canvas or heightmap", () => {
  const assets = new Proxy(
    {},
    {
      get() {
        throw new Error("Oversized grass should never load sprites");
      },
    },
  ) as LgrAssets;
  expect(
    composeGrassTexture({
      lgrAssets: assets,
      vertices: rectangle(0, 0, 1000000, 10).vertices,
    }),
  ).toBeNull();
});
