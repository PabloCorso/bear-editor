import polygonClipping, {
  type MultiPolygon,
  type Polygon as ClipPolygon,
} from "polygon-clipping";
import type { EditorLevel, Polygon, Position } from "~/editor/elma-types";
import { getBuiltinLevel } from "~/editor/helpers/level-parser";
import { getInternalLevelAssetName } from "~/levels/internal-levels";

export type CupPort = {
  from: Position;
  to: Position;
  direction: "input" | "output";
  connection: string;
};

export type CupBlock = {
  id: string;
  bounds: { min: Position; max: Position };
  ports: CupPort[];
  terrain: MultiPolygon;
  grass: Polygon[];
  content: Pick<EditorLevel, "apples" | "killers" | "flowers" | "pictures"> & {
    start?: Position;
  };
};

export type CupEvent = {
  id: number;
  name: string;
  title: string;
  level: EditorLevel;
  blocks: CupBlock[];
  initialPositions: Position[];
};

export type CupAssembly = Position[];
export const add = (a: Position, b: Position): Position => ({
  x: a.x + b.x,
  y: a.y + b.y,
});
const subtract = (a: Position, b: Position): Position => ({
  x: a.x - b.x,
  y: a.y - b.y,
});
const midpoint = (a: Position, b: Position): Position => ({
  x: (a.x + b.x) / 2,
  y: (a.y + b.y) / 2,
});
const toRing = (polygon: Polygon): ClipPolygon => [
  polygon.vertices.map(({ x, y }) => [x, y]),
];
const EPSILON = 1e-7;

function portsMeet(a: CupPort, posA: Position, b: CupPort, posB: Position) {
  if (!compatible(a, b)) return false;
  const delta = subtract(
    add(midpoint(a.from, a.to), posA),
    add(midpoint(b.from, b.to), posB),
  );
  return Math.hypot(delta.x, delta.y) < EPSILON;
}

export function equalAssembly(a: CupAssembly, b: CupAssembly) {
  return a.length === b.length && a.every((p, i) => p.x === b[i].x && p.y === b[i].y);
}

export function getBlockBounds(
  event: CupEvent,
  positions: CupAssembly,
  index: number,
) {
  const { min, max } = event.blocks[index].bounds;
  return { min: add(min, positions[index]), max: add(max, positions[index]) };
}

// Report overlaps without restricting placement. The block bounds are a
// conservative first pass; terrain union and play validation are independent.
export function getBlockOverlaps(event: CupEvent, positions: CupAssembly) {
  const bounds = event.blocks.map((_, i) => getBlockBounds(event, positions, i));
  const overlaps: CupBlock["bounds"][] = [];
  for (const [i, a] of bounds.entries()) {
    for (const b of bounds.slice(i + 1)) {
      const min = {
        x: Math.max(a.min.x, b.min.x),
        y: Math.max(a.min.y, b.min.y),
      };
      const max = {
        x: Math.min(a.max.x, b.max.x),
        y: Math.min(a.max.y, b.max.y),
      };
      if (max.x - min.x > EPSILON && max.y - min.y > EPSILON)
        overlaps.push({ min, max });
    }
  }
  return overlaps;
}

export function hitBlock(
  event: CupEvent,
  positions: CupAssembly,
  point: Position,
) {
  return event.blocks.findIndex((block, index) => {
    const local = subtract(point, positions[index]);
    return (
      local.x >= block.bounds.min.x &&
      local.x <= block.bounds.max.x &&
      local.y >= block.bounds.min.y &&
      local.y <= block.bounds.max.y
    );
  });
}

export function compatible(a: CupPort, b: CupPort) {
  return a.direction !== b.direction && a.connection === b.connection;
}

type Connection = {
  sourceIndex: number;
  source: CupPort;
  targetIndex: number;
  target: CupPort;
};

// Each connector can belong to at most one connection. Resolve from the
// assembly so saved positions, history and selection use the same rules.
export function getConnections(
  event: CupEvent,
  positions: CupAssembly,
  indices?: ReadonlySet<number>,
) {
  const connections: Connection[] = [];
  const occupied = new Set<CupPort>();
  for (const [sourceIndex, block] of event.blocks.entries()) {
    if (indices && !indices.has(sourceIndex)) continue;
    for (const source of block.ports) {
      if (source.direction !== "output" || occupied.has(source)) continue;
      for (const [targetIndex, targetBlock] of event.blocks.entries()) {
        if (
          sourceIndex === targetIndex ||
          (indices && !indices.has(targetIndex))
        )
          continue;
        const target = targetBlock.ports.find(
          (port) =>
            !occupied.has(port) &&
            portsMeet(
              source,
              positions[sourceIndex],
              port,
              positions[targetIndex],
            ),
        );
        if (!target) continue;
        connections.push({ sourceIndex, source, targetIndex, target });
        occupied.add(source);
        occupied.add(target);
        break;
      }
    }
  }
  return connections;
}

function occupiedPorts(connections: Connection[]) {
  return new Set(connections.flatMap(({ source, target }) => [source, target]));
}

// Internal connections travel with the group; external connections may be
// detached by dragging, but stationary connectors cannot accept a second block.
export function availablePorts(
  event: CupEvent,
  positions: CupAssembly,
  moving: ReadonlySet<number>,
) {
  const stationary = new Set(
    event.blocks.flatMap((_, index) => (moving.has(index) ? [] : [index])),
  );
  const occupied = occupiedPorts([
    ...getConnections(event, positions, moving),
    ...getConnections(event, positions, stationary),
  ]);
  return new Set(
    event.blocks.flatMap((block) =>
      block.ports.filter((port) => !occupied.has(port)),
    ),
  );
}

export function findSnap(
  event: CupEvent,
  positions: CupAssembly,
  moving: ReadonlySet<number>,
  radius: number,
) {
  let result:
    | {
        offset: Position;
        source: CupPort;
        sourceIndex: number;
        target: CupPort;
        targetIndex: number;
        distance: number;
      }
    | undefined;
  const available = availablePorts(event, positions, moving);
  for (const sourceIndex of moving) {
    for (const source of event.blocks[sourceIndex].ports) {
      if (!available.has(source)) continue;
      for (const [targetIndex, targetBlock] of event.blocks.entries()) {
        if (moving.has(targetIndex)) continue;
        for (const target of targetBlock.ports) {
          if (!available.has(target) || !compatible(source, target)) continue;
          const offset = subtract(
            add(midpoint(target.from, target.to), positions[targetIndex]),
            add(midpoint(source.from, source.to), positions[sourceIndex]),
          );
          const distance = Math.hypot(offset.x, offset.y);
          if (distance > radius || (result && distance >= result.distance))
            continue;
          result = { offset, source, sourceIndex, target, targetIndex, distance };
        }
      }
    }
  }
  return result;
}

export function connectedGroup(
  event: CupEvent,
  positions: CupAssembly,
  seeds: Iterable<number>,
  connections = getConnections(event, positions),
) {
  const connected = new Set(seeds);
  for (const index of connected) {
    for (const { sourceIndex, targetIndex } of connections) {
      if (sourceIndex === index) connected.add(targetIndex);
      if (targetIndex === index) connected.add(sourceIndex);
    }
  }
  return connected;
}

export function connectedPorts(event: CupEvent, positions: CupAssembly) {
  return occupiedPorts(getConnections(event, positions));
}

export function assembleLevel(
  event: CupEvent,
  positions: CupAssembly,
): EditorLevel {
  const terrain = event.blocks.map(
    (block, index): MultiPolygon =>
      block.terrain.map((polygon) =>
        polygon.map((ring) =>
          ring.map(([x, y]) => [
            x + positions[index].x,
            y + positions[index].y,
          ]),
        ),
      ),
  );
  // Only connected blocks are joined. If unrelated blocks overlap, preserve
  // their separate outlines instead of silently turning them into a connection.
  const connections = getConnections(event, positions);
  const visited = new Set<number>();
  const merged: MultiPolygon = [];
  for (const index of terrain.keys()) {
    if (visited.has(index)) continue;
    const group = connectedGroup(event, positions, [index], connections);
    for (const member of group) visited.add(member);
    const parts = [...group].map((member) => terrain[member]);
    const joined =
      parts.length === 1
        ? parts[0]
        : polygonClipping.union(parts[0], ...parts.slice(1));
    merged.push(...joined);
  }
  const level: EditorLevel = {
    ...event.level,
    levelName: event.name,
    top10: undefined,
    polygons: merged.flatMap((polygon) =>
      polygon.map((ring) => ({
        grass: false,
        vertices: ring.slice(0, -1).map(([x, y]) => ({ x, y })),
      })),
    ),
    apples: [],
    killers: [],
    flowers: [],
    pictures: [],
  };
  event.blocks.forEach((block, index) => {
    const move = (point: Position) => add(point, positions[index]);
    level.polygons.push(
      ...block.grass.map((polygon) => ({
        ...polygon,
        vertices: polygon.vertices.map(move),
      })),
    );
    level.apples.push(
      ...block.content.apples.map((apple) => ({
        ...apple,
        position: move(apple.position),
      })),
    );
    level.killers.push(...block.content.killers.map(move));
    level.flowers.push(...block.content.flowers.map(move));
    level.pictures.push(
      ...block.content.pictures.map((picture) => ({
        ...picture,
        position: move(picture.position),
      })),
    );
    if (block.content.start) level.start = move(block.content.start);
  });
  return level;
}

// Grass is an open strip; clip its path rather than treating it as solid terrain.
function clipGrass(polygon: Polygon, left: number, right: number): Polygon[] {
  const paths: Position[][] = [];
  for (let i = 1; i < polygon.vertices.length; i++) {
    const a = polygon.vertices[i - 1],
      b = polygon.vertices[i];
    const dx = b.x - a.x;
    const t1 = dx ? (left - a.x) / dx : 0;
    const t2 = dx ? (right - a.x) / dx : 1;
    if (!dx && (a.x < left || a.x > right)) continue;
    const from = Math.max(0, Math.min(t1, t2)),
      to = Math.min(1, Math.max(t1, t2));
    if (to <= from) continue;
    const at = (t: number) => ({ x: a.x + dx * t, y: a.y + (b.y - a.y) * t });
    const start = at(from),
      end = at(to);
    const path = paths.at(-1);
    if (
      path &&
      Math.hypot(path.at(-1)!.x - start.x, path.at(-1)!.y - start.y) < EPSILON
    )
      path.push(end);
    else paths.push([start, end]);
  }
  return paths.map((vertices) => ({
    grass: true,
    vertices:
      vertices.length === 2
        ? [vertices[0], midpoint(vertices[0], vertices[1]), vertices[1]]
        : vertices,
  }));
}

export function createWarmUpEvent(level: EditorLevel): CupEvent {
  const solid = level.polygons.filter((p) => !p.grass);
  const area = polygonClipping.xor(
    toRing(solid[0]),
    ...solid.slice(1).map(toRing),
  );
  const vertices = solid.flatMap((p) => p.vertices);
  // Inset the original slanted outer walls slightly to give every block a
  // vertical mating edge, including the two end blocks.
  const left = Math.min(...vertices.map((p) => p.x)) + 0.06;
  const right = Math.max(...vertices.map((p) => p.x)) - 0.06;
  const minY = Math.min(...vertices.map((p) => p.y)) - 0.5;
  const maxY =
    Math.max(...level.polygons.flatMap((p) => p.vertices.map((v) => v.y))) +
    0.5;
  const count = 4,
    width = (right - left) / count;
  const blocks = Array.from({ length: count }, (_, index): CupBlock => {
    const x1 = left + width * index,
      x2 = index === count - 1 ? right : left + width * (index + 1);
    const terrain = polygonClipping.intersection(area, [
      [
        [x1, minY],
        [x2, minY],
        [x2, maxY],
        [x1, maxY],
      ],
    ]);
    const belongs = (p: Position) =>
      (index === 0 || p.x >= x1) && (index === count - 1 || p.x < x2);
    const ports: CupPort[] = [];
    for (const [x, direction] of [
      [x1, "input"],
      [x2, "output"],
    ] as const) {
      for (const polygon of terrain) {
        for (const ring of polygon) {
          for (let i = 1; i < ring.length; i++) {
            const [ax, ay] = ring[i - 1],
              [bx, by] = ring[i];
            if (
              Math.abs(ax - x) < EPSILON &&
              Math.abs(bx - x) < EPSILON &&
              Math.abs(ay - by) > EPSILON
            )
              ports.push({
                from: { x, y: Math.min(ay, by) },
                to: { x, y: Math.max(ay, by) },
                direction,
                connection: "track",
              });
          }
        }
      }
    }
    return {
      id: String(index + 1),
      bounds: { min: { x: x1, y: minY }, max: { x: x2, y: maxY } },
      ports,
      terrain,
      grass: level.polygons
        .filter((p) => p.grass)
        .flatMap((p) => clipGrass(p, x1, x2)),
      content: {
        apples: level.apples.filter((a) => belongs(a.position)),
        killers: level.killers.filter(belongs),
        flowers: level.flowers.filter(belongs),
        pictures: level.pictures.filter((p) => belongs(p.position)),
        start: belongs(level.start) ? level.start : undefined,
      },
    };
  });
  // Compact, scrambled two-by-two starting layout.
  const slots = [2, 0, 3, 1];
  const height = maxY - minY;
  const initialPositions = blocks.map((block, index) => ({
    x: left + (slots[index] % 2) * (width + 3) - block.bounds.min.x,
    y: Math.floor(slots[index] / 2) * (height + 3),
  }));
  return {
    id: 1,
    name: "Bear Cup 01",
    title: "Warm Up",
    level,
    blocks,
    initialPositions,
  };
}

export async function loadCupEvent(id: number) {
  if (id !== 1) throw new Error("Unknown Cup event");
  return createWarmUpEvent(
    await getBuiltinLevel(`${getInternalLevelAssetName(1)}.lev`),
  );
}

const storageKey = (event: CupEvent) => `bear-cup-event-${event.id}-v1`;
export function loadAssembly(event: CupEvent): CupAssembly {
  try {
    const positions = JSON.parse(
      localStorage.getItem(storageKey(event)) ?? "null",
    ) as CupAssembly | null;
    if (
      Array.isArray(positions) &&
      positions.length === event.blocks.length &&
      positions.every((p) => p && Number.isFinite(p.x) && Number.isFinite(p.y))
    )
      return positions;
  } catch {
    /* Storage may be unavailable. */
  }
  return event.initialPositions;
}

export function saveAssembly(event: CupEvent, positions: CupAssembly) {
  try {
    localStorage.setItem(storageKey(event), JSON.stringify(positions));
    return true;
  } catch {
    return false;
  }
}
