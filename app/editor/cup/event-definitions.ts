import {
  Gravity,
  Texture,
  type EditorLevel,
  type Position,
} from "~/editor/elma-types";

const points = (...coords: number[]): Position[] =>
  Array.from({ length: coords.length / 2 }, (_, i) => ({
    x: coords[i * 2],
    y: coords[i * 2 + 1],
  }));

const rect = (left: number, top: number, right: number, bottom: number) =>
  points(left, top, right, top, right, bottom, left, bottom);

function grid(width: number, height: number, columns: number, rows: number) {
  return Array.from({ length: columns * rows }, (_, i) => {
    const x = i % columns,
      y = Math.floor(i / columns);
    return rect(
      (x * width) / columns,
      (y * height) / rows,
      ((x + 1) * width) / columns,
      ((y + 1) * height) / rows,
    );
  });
}

type PartitionDefinition = {
  id: number;
  title: string;
  level: EditorLevel;
  cells: Position[][];
  order: number[];
  columns: number;
};

function level(
  title: string,
  width: number,
  height: number,
  islands: Position[][],
  apples: Position[],
): EditorLevel {
  return {
    levelName: title,
    lgr: "default",
    ground: Texture.Ground,
    sky: Texture.Sky,
    polygons: [rect(0, 0, width, height), ...islands].map((vertices) => ({
      vertices,
      grass: false,
    })),
    apples: apples.map((position) => ({
      position,
      animation: 1,
      gravity: Gravity.None,
    })),
    killers: [],
    flowers: [{ x: width - 3, y: height - 2 }],
    start: { x: 3, y: height - 2 },
    pictures: [],
  };
}

export const partitionEvents: PartitionDefinition[] = [
  {
    id: 2,
    title: "Quadrants",
    level: level(
      "Quadrants",
      32,
      24,
      [points(5, 16, 10, 13, 19, 13, 22, 16), rect(24, 6, 29, 8)],
      points(8, 12, 25, 5),
    ),
    cells: grid(32, 24, 2, 2),
    order: [2, 0, 3, 1],
    columns: 2,
  },
  {
    id: 3,
    title: "Diagonals",
    level: level(
      "Diagonals",
      32,
      24,
      [points(5, 20, 10, 17, 14, 20), points(19, 6, 24, 4, 27, 7)],
      points(10, 16, 24, 3),
    ),
    cells: [
      points(0, 0, 32, 0, 16, 12),
      points(32, 0, 32, 24, 16, 12),
      points(32, 24, 0, 24, 16, 12),
      points(0, 24, 0, 0, 16, 12),
    ],
    order: [1, 3, 0, 2],
    columns: 2,
  },
  {
    id: 4,
    title: "Islands",
    level: level(
      "Islands",
      36,
      27,
      [
        points(15, 15, 18, 12, 22, 14, 20, 16),
        rect(3, 7, 9, 8),
        points(26, 22, 30, 19, 33, 22),
      ],
      points(18, 11, 6, 6, 30, 18),
    ),
    cells: grid(36, 27, 3, 3),
    order: [8, 4, 1, 5, 0, 6, 2, 7, 3],
    columns: 3,
  },
  {
    id: 5,
    title: "Junctions",
    level: level(
      "Junctions",
      32,
      24,
      [points(4, 18, 9, 15, 13, 18), rect(20, 8, 26, 10)],
      points(9, 14, 23, 7),
    ),
    cells: [
      rect(0, 0, 16, 24),
      rect(16, 0, 24, 12),
      rect(24, 0, 32, 12),
      points(16, 12, 32, 12, 16, 24),
      points(32, 12, 32, 24, 16, 24),
    ],
    order: [3, 1, 4, 0, 2],
    columns: 3,
  },
];

export const cupEvents = [
  { id: 1, title: "Warm Up" },
  ...partitionEvents.map(({ id, title }) => ({ id, title })),
];
