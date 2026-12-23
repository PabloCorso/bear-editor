import { Texture, type EditorLevel } from "./elma-types";
import type { WorldRect } from "./render/world-geometry";
import type { WorldPoint } from "./render/world-scene";

// Geometry and vertex order from docs/investigations/scanline-fixtures/seam.lev.
export const scanlineDemoLevel: EditorLevel = {
  levelName: "Scanline seam",
  lgr: "default",
  ground: Texture.Ground,
  sky: Texture.Sky,
  polygons: [
    {
      grass: false,
      vertices: [
        { x: 0.0017, y: -6 },
        { x: 16, y: -6 },
        { x: 16, y: 0 },
        { x: 0.0017, y: 0 },
      ],
    },
    {
      grass: false,
      vertices: [
        { x: 0.0021, y: -0.05 },
        { x: 0.0021, y: -5 },
        { x: 0.0019, y: -5 },
        { x: 0.0019, y: -0.05 },
      ],
    },
  ],
  apples: [],
  flowers: [{ x: 8.5, y: -0.55 }],
  killers: [],
  start: { x: 3, y: -0.8 },
  pictures: [],
};

// Sky spans measured in EOL 1.4 at 48 pixels per world unit, in LEV coordinates.
const demoSky: readonly WorldRect[] = [
  { minX: 0.5 / 48, maxX: 768.5 / 48, minY: -288.5 / 48, maxY: -240.5 / 48 },
  { minX: 0.5 / 48, maxX: 768.5 / 48, minY: -2.5 / 48, maxY: -0.5 / 48 },
];

export function getScanlineDemoSky(
  polygons: readonly {
    vertices: readonly WorldPoint[];
    grass?: boolean;
    isGrass?: boolean;
    opacity?: number;
  }[],
): readonly WorldRect[] | undefined {
  if (polygons.length !== scanlineDemoLevel.polygons.length) return;
  const matches = scanlineDemoLevel.polygons.every(({ vertices }, index) => {
    const polygon = polygons[index];
    return (
      !polygon.grass &&
      !polygon.isGrass &&
      (polygon.opacity ?? 1) === 1 &&
      polygon.vertices.length === vertices.length &&
      vertices.every(
        ({ x, y }, vertex) =>
          polygon.vertices[vertex].x === x && polygon.vertices[vertex].y === y,
      )
    );
  });
  if (matches) return demoSky;
}
