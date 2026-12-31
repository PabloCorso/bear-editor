import polygonClipping, {
  type MultiPolygon,
  type Polygon as ClipPolygon,
  type Ring,
} from "polygon-clipping";
import type { LgrAssets } from "~/components/lgr-assets";
import { ELMA_PIXEL_SCALE, GRASS_FILL_DEPTH } from "~/editor/constants";
import { getKuskiSelectionCircles } from "~/editor/kuski-geometry";
import { getEditorGrassBounds } from "~/editor/render/grass-renderer";
import { getObjectBoundsRadius } from "~/editor/render/object-assets";
import { getPictureWorldDimensions } from "~/editor/render/picture-metrics";
import { getSimpleGrassFillQuads } from "~/editor/render/webgl-geometry";
import { getGrassEdgeIndices } from "~/editor/render/world-geometry";
import type { EditorLevel, Polygon, Position } from "~/editor/elma-types";
import { getClosestPointOnLineSegment } from "~/editor/helpers/coordinate-helpers";
import { getBuiltinLevel } from "~/editor/helpers/level-parser";
import { validateLevelTopology } from "~/editor/helpers/level-topology";
import { getPolygonBounds } from "~/editor/render/world-derived-data-cache";
import { getInternalLevelAssetName } from "~/levels/internal-levels";
import { partitionEvents } from "./event-definitions";

export type CupPort = {
  from: Position;
  to: Position;
  type?: string;
};

export type CupBlock = {
  id: string;
  bounds: { min: Position; max: Position };
  terrainBounds: { min: Position; max: Position };
  footprint?: Position[];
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

export type CupAlignment = "start" | "center" | "end";
export type CupConnection = {
  sourceIndex: number;
  sourcePortIndex: number;
  targetIndex: number;
  targetPortIndex: number;
  alignment: CupAlignment;
};
export type CupAssembly = {
  positions: Position[];
  connections: CupConnection[];
};
export function initialAssembly(event: CupEvent): CupAssembly {
  return { positions: event.initialPositions, connections: [] };
}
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

const dot = (a: Position, b: Position) => a.x * b.x + a.y * b.y;
const cross = (a: Position, b: Position) => a.x * b.y - a.y * b.x;
const insideFootprint = (cell: Position[], point: Position) =>
  cell.every(
    (a, i) =>
      cross(subtract(cell[(i + 1) % cell.length], a), subtract(point, a)) >=
      -EPSILON,
  );
const scale = (p: Position, amount: number): Position => ({
  x: p.x * amount,
  y: p.y * amount,
});
const length = (p: Position) => Math.hypot(p.x, p.y);
const unit = (p: Position) => scale(p, 1 / length(p));
const outward = (port: CupPort) => {
  const d = unit(subtract(port.to, port.from));
  return { x: d.y, y: -d.x };
};
const alignments = ["center", "start", "end"] as const;

export function equalAssembly(a: CupAssembly, b: CupAssembly) {
  return (
    a.positions.length === b.positions.length &&
    a.positions.every(
      (p, i) => p.x === b.positions[i].x && p.y === b.positions[i].y,
    ) &&
    a.connections.length === b.connections.length &&
    a.connections.every((c, i) => {
      const other = b.connections[i];
      return (
        c.sourceIndex === other.sourceIndex &&
        c.sourcePortIndex === other.sourcePortIndex &&
        c.targetIndex === other.targetIndex &&
        c.targetPortIndex === other.targetPortIndex &&
        c.alignment === other.alignment
      );
    })
  );
}

export function hitBlock(
  event: CupEvent,
  positions: Position[],
  point: Position,
) {
  const contains = (bounds: CupBlock["bounds"], index: number) => {
    const local = subtract(point, positions[index]);
    return (
      local.x >= bounds.min.x &&
      local.x <= bounds.max.x &&
      local.y >= bounds.min.y &&
      local.y <= bounds.max.y
    );
  };
  // Artwork may extend over a neighbour. Prefer its terrain before checking
  // the larger visual bounds so an overhang cannot steal the whole block.
  const terrain = event.blocks.findIndex((block, index) =>
    block.footprint
      ? insideFootprint(block.footprint, subtract(point, positions[index]))
      : contains(block.terrainBounds, index),
  );
  return terrain >= 0
    ? terrain
    : event.blocks.findIndex(
        (block, index) =>
          (!block.footprint || !contains(block.terrainBounds, index)) &&
          contains(block.bounds, index),
      );
}

// Directed edges follow the boundary winding (interior on the left). Types
// restrict compatibility only when specified; the edges must face one another.
export function compatible(a: CupPort, b: CupPort) {
  const va = subtract(a.to, a.from),
    vb = subtract(b.to, b.from);
  return (
    a.type === b.type &&
    length(va) > EPSILON &&
    length(vb) > EPSILON &&
    dot(unit(va), unit(vb)) <= EPSILON
  );
}

type ResolvedConnection = CupConnection & { source: CupPort; target: CupPort };
function resolveConnection(
  event: CupEvent,
  c: CupConnection,
): ResolvedConnection | undefined {
  if (
    ![c.sourceIndex, c.targetIndex, c.sourcePortIndex, c.targetPortIndex].every(
      Number.isInteger,
    )
  )
    return;
  const source = event.blocks[c.sourceIndex]?.ports[c.sourcePortIndex];
  const target = event.blocks[c.targetIndex]?.ports[c.targetPortIndex];
  if (
    !source ||
    !target ||
    c.sourceIndex === c.targetIndex ||
    !compatible(source, target) ||
    !alignments.includes(c.alignment)
  )
    return;
  return { ...c, source, target };
}

export function getConnections(
  event: CupEvent,
  assembly: CupAssembly,
  indices?: ReadonlySet<number>,
) {
  const connections: ResolvedConnection[] = [];
  const occupied = new Set<CupPort>();
  for (const c of assembly.connections) {
    if (indices && (!indices.has(c.sourceIndex) || !indices.has(c.targetIndex)))
      continue;
    const resolved = resolveConnection(event, c);
    if (
      !resolved ||
      occupied.has(resolved.source) ||
      occupied.has(resolved.target)
    )
      continue;
    connections.push(resolved);
    occupied.add(resolved.source);
    occupied.add(resolved.target);
  }
  return connections;
}

function occupiedPorts(connections: ResolvedConnection[]) {
  return new Set(connections.flatMap(({ source, target }) => [source, target]));
}

// Keep connections within each side of a drag; only cross-boundary links
// detach. In particular, a stationary connector cannot be consumed twice.
export function detachedAssembly(
  assembly: CupAssembly,
  moving: ReadonlySet<number>,
): CupAssembly {
  return {
    ...assembly,
    connections: assembly.connections.filter(
      (c) => moving.has(c.sourceIndex) === moving.has(c.targetIndex),
    ),
  };
}

export function availablePorts(
  event: CupEvent,
  assembly: CupAssembly,
  moving: ReadonlySet<number>,
) {
  const occupied = occupiedPorts(
    getConnections(event, detachedAssembly(assembly, moving)),
  );
  return new Set(
    event.blocks.flatMap((block) =>
      block.ports.filter((port) => !occupied.has(port)),
    ),
  );
}

// Pair reversed endpoints. Center alignment of angled edges needs a small
// outward separation so the two edges do not cross at their midpoints.
function alignmentOffset(
  a: CupPort,
  pa: Position,
  b: CupPort,
  pb: Position,
  alignment: CupAlignment,
): Position | undefined {
  const a0 = add(a.from, pa),
    a1 = add(a.to, pa);
  const b0 = add(b.from, pb),
    b1 = add(b.to, pb);
  if (alignment === "start") return subtract(b1, a0);
  if (alignment === "end") return subtract(b0, a1);
  const offset = subtract(midpoint(b0, b1), midpoint(a0, a1));
  const na = outward(a),
    nb = outward(b);
  const facing = -dot(na, nb);
  const moved = add(a0, offset);
  const gapA = Math.max(
    0,
    -Math.min(dot(subtract(b0, moved), na), dot(subtract(b1, moved), na)),
  );
  const gapB = Math.max(
    0,
    -Math.min(
      dot(subtract(moved, b0), nb),
      dot(subtract(add(a1, offset), b0), nb),
    ),
  );
  if (gapB > EPSILON && facing <= EPSILON) return;
  return add(
    offset,
    scale(na, -Math.max(gapA, gapB > EPSILON ? gapB / facing : 0)),
  );
}

// A connector patch follows both directed boundary edges and joins their
// opposite endpoints. Reject crossing edges/patches instead of creating a
// self-intersecting ring. Collinear overlapping edges need no extra terrain.
function joiningTerrain(
  a: CupPort,
  pa: Position,
  b: CupPort,
  pb: Position,
): MultiPolygon | undefined {
  const a0 = add(a.from, pa),
    a1 = add(a.to, pa);
  const b0 = add(b.from, pb),
    b1 = add(b.to, pb);
  const na = outward(a),
    nb = outward(b);
  if (
    [b0, b1].some((p) => dot(subtract(p, a0), na) < -EPSILON) ||
    [a0, a1].some((p) => dot(subtract(p, b0), nb) < -EPSILON)
  )
    return;
  if ([b0, b1].every((p) => Math.abs(dot(subtract(p, a0), na)) < EPSILON)) {
    const d = unit(subtract(a1, a0));
    const [lo, hi] = [dot(subtract(b0, a0), d), dot(subtract(b1, a0), d)].sort(
      (x, y) => x - y,
    );
    return Math.min(length(subtract(a1, a0)), hi) - Math.max(0, lo) > EPSILON
      ? []
      : undefined;
  }
  const points = [a0, a1, b0, b1].filter(
    (p, i, all) => i === 0 || length(subtract(p, all[i - 1])) >= EPSILON,
  );
  if (
    points.length > 1 &&
    length(subtract(points[0], points.at(-1)!)) < EPSILON
  )
    points.pop();
  const area =
    Math.abs(
      points.reduce((sum, p, i) => {
        const v = subtract(p, a0),
          q = subtract(points[(i + 1) % points.length], a0);
        return sum + v.x * q.y - v.y * q.x;
      }, 0),
    ) / 2;
  if (area < EPSILON * EPSILON) return;
  if (points.length < 3) return;
  // The facing half-plane checks above guarantee a simple seam polygon.
  return [[points.map(({ x, y }) => [x, y])]];
}

export function findSnap(
  event: CupEvent,
  assembly: CupAssembly,
  moving: ReadonlySet<number>,
  radius: number,
) {
  const { positions } = assembly;
  let result:
    | (ResolvedConnection & { offset: Position; distance: number })
    | undefined;
  const available = availablePorts(event, assembly, moving);
  for (const sourceIndex of moving) {
    for (const [sourcePortIndex, source] of event.blocks[
      sourceIndex
    ].ports.entries()) {
      if (!available.has(source)) continue;
      for (const [targetIndex, targetBlock] of event.blocks.entries()) {
        if (moving.has(targetIndex)) continue;
        for (const [targetPortIndex, target] of targetBlock.ports.entries()) {
          if (!available.has(target) || !compatible(source, target)) continue;
          for (const alignment of alignments) {
            const offset = alignmentOffset(
              source,
              positions[sourceIndex],
              target,
              positions[targetIndex],
              alignment,
            );
            if (!offset) continue;
            const distance = length(offset);
            if (
              distance > radius ||
              (result && distance >= result.distance - EPSILON)
            )
              continue;
            if (
              !joiningTerrain(
                source,
                add(positions[sourceIndex], offset),
                target,
                positions[targetIndex],
              )
            )
              continue;
            const candidate = {
              offset,
              source,
              sourceIndex,
              sourcePortIndex,
              target,
              targetIndex,
              targetPortIndex,
              distance,
              alignment,
            };
            if (
              !validSnapTerrain(
                event,
                connectSnap(
                  event,
                  detachedAssembly(assembly, moving),
                  moving,
                  candidate,
                ),
                sourceIndex,
              )
            )
              continue;
            result = candidate;
          }
        }
      }
    }
  }
  return result;
}

export function connectSnap(
  event: CupEvent,
  assembly: CupAssembly,
  moving: ReadonlySet<number>,
  snap: ReturnType<typeof findSnap>,
): CupAssembly {
  if (!snap) return assembly;
  const {
    sourceIndex,
    sourcePortIndex,
    targetIndex,
    targetPortIndex,
    alignment,
  } = snap;
  const next = {
    positions: assembly.positions.map((p, i) =>
      moving.has(i) ? add(p, snap.offset) : p,
    ),
    connections: [
      ...assembly.connections,
      { sourceIndex, sourcePortIndex, targetIndex, targetPortIndex, alignment },
    ],
  };
  // A cut can produce several exactly coincident edges. Attach additional
  // full-edge matches between the two sides of this drag, never mere contacts.
  return attachCoincidentPorts(event, next, moving);
}

function attachCoincidentPorts(
  event: CupEvent,
  assembly: CupAssembly,
  moving?: ReadonlySet<number>,
  migrate = false,
): CupAssembly {
  const occupied = occupiedPorts(getConnections(event, assembly));
  const connections = [...assembly.connections];
  for (const [sourceIndex, block] of event.blocks.entries()) {
    if (moving && !moving.has(sourceIndex)) continue;
    for (const [sourcePortIndex, source] of block.ports.entries()) {
      if (occupied.has(source)) continue;
      for (const [targetIndex, targetBlock] of event.blocks.entries()) {
        if (sourceIndex === targetIndex || (moving && moving.has(targetIndex)))
          continue;
        const found = targetBlock.ports.findIndex((target) => {
          if (occupied.has(target) || !compatible(source, target)) return false;
          const pa = assembly.positions[sourceIndex],
            pb = assembly.positions[targetIndex];
          return migrate
            ? length(
                subtract(
                  add(midpoint(source.from, source.to), pa),
                  add(midpoint(target.from, target.to), pb),
                ),
              ) < EPSILON
            : length(subtract(add(source.from, pa), add(target.to, pb))) <
                EPSILON &&
                length(subtract(add(source.to, pa), add(target.from, pb))) <
                  EPSILON;
        });
        if (found < 0) continue;
        connections.push({
          sourceIndex,
          sourcePortIndex,
          targetIndex,
          targetPortIndex: found,
          alignment: "center",
        });
        occupied.add(source);
        occupied.add(targetBlock.ports[found]);
        break;
      }
    }
  }
  return { ...assembly, connections };
}

export function connectedGroup(
  event: CupEvent,
  assembly: CupAssembly,
  seeds: Iterable<number>,
  connections = getConnections(event, assembly),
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

export function connectedPorts(event: CupEvent, assembly: CupAssembly) {
  return occupiedPorts(getConnections(event, assembly));
}

// Clipping a sloped edge can introduce a vertex that is numerically, rather
// than exactly, collinear after reunion. Drop only redundant points that lie
// on the segment between their neighbours; keep corners and short edges.
function removeRedundantVertices(ring: Ring): Ring {
  const vertices = ring.slice(0, -1);
  for (let index = 0; vertices.length > 3 && index < vertices.length; index++) {
    const [x, y] = vertices[index];
    const [ax, ay] = vertices[(index + vertices.length - 1) % vertices.length];
    const [bx, by] = vertices[(index + 1) % vertices.length];
    const closest = getClosestPointOnLineSegment(
      { x, y },
      { x: ax, y: ay },
      { x: bx, y: by },
    );
    if (Math.hypot(x - closest.x, y - closest.y) < EPSILON) {
      vertices.splice(index, 1);
      index = Math.max(-1, index - 2);
    }
  }
  return [...vertices, vertices[0]];
}

// Polygon clipping expects exact shared edges. A snap calculated from translated
// midpoints can leave coordinates a few floating-point units apart. Coalesce
// nearly equal coordinates within a connected group before taking its union.
// Do not round or weld unrelated blocks: their intersections are intentional
// topology findings until the player separates or connects them.
function unionConnectedTerrain(parts: MultiPolygon[]): MultiPolygon {
  const points = parts.flat(3);
  const canonicalize = (axis: 0 | 1) => {
    const values = [...new Set(points.map((point) => point[axis]))].sort(
      (a, b) => a - b,
    );
    const coordinates = new Map<number, number>();
    let anchor = -Infinity;
    for (const value of values) {
      if (value - anchor >= EPSILON) anchor = value;
      coordinates.set(value, anchor);
    }
    return coordinates;
  };
  const xs = canonicalize(0);
  const ys = canonicalize(1);
  const aligned = parts.map(
    (part): MultiPolygon =>
      part.map((polygon) =>
        polygon.map((ring) => ring.map(([x, y]) => [xs.get(x)!, ys.get(y)!])),
      ),
  );
  return polygonClipping
    .union(aligned[0], ...aligned.slice(1))
    .map((polygon) => polygon.map(removeRedundantVertices));
}

function translatedTerrain(block: CupBlock, position: Position): MultiPolygon {
  return block.terrain.map((polygon) =>
    polygon.map((ring) =>
      ring.map(([x, y]) => [x + position.x, y + position.y]),
    ),
  );
}

function mergedGroupTerrain(
  event: CupEvent,
  assembly: CupAssembly,
  group: ReadonlySet<number>,
  connections: ResolvedConnection[],
): MultiPolygon {
  const { positions } = assembly;
  const parts = [...group].map((index) =>
    translatedTerrain(event.blocks[index], positions[index]),
  );
  for (const { sourceIndex, targetIndex, source, target } of connections) {
    if (!group.has(sourceIndex) || !group.has(targetIndex)) continue;
    const patch = joiningTerrain(
      source,
      positions[sourceIndex],
      target,
      positions[targetIndex],
    );
    if (patch?.length) parts.push(patch);
  }
  return parts.length === 1 ? parts[0] : unionConnectedTerrain(parts);
}

function terrainPolygons(terrain: MultiPolygon): Polygon[] {
  return terrain.flatMap((polygon) =>
    polygon.map((ring) => ({
      grass: false,
      vertices: ring.slice(0, -1).map(([x, y]) => ({ x, y })),
    })),
  );
}

// Check the prospective joined component only. Unrelated overlaps remain
// visible via the existing topology markers and do not prevent snapping.
function validSnapTerrain(
  event: CupEvent,
  assembly: CupAssembly,
  sourceIndex: number,
) {
  try {
    const connections = getConnections(event, assembly);
    const group = connectedGroup(event, assembly, [sourceIndex], connections);
    const polygons = terrainPolygons(
      mergedGroupTerrain(event, assembly, group, connections),
    );
    return (
      polygons.length > 0 &&
      !validateLevelTopology({ polygons }).issues.some(
        (issue) =>
          issue.type === "duplicate-vertex" ||
          issue.type === "nearby-vertex" ||
          issue.type === "polygon-intersection" ||
          issue.type === "self-intersection",
      )
    );
  } catch {
    return false;
  }
}

export function assembleLevel(
  event: CupEvent,
  assembly: CupAssembly,
): EditorLevel {
  const { positions } = assembly;
  // Only connected blocks are joined; preserve unrelated overlapping outlines.
  const connections = getConnections(event, assembly);
  const visited = new Set<number>();
  const merged: MultiPolygon = [];
  for (const index of event.blocks.keys()) {
    if (visited.has(index)) continue;
    const group = connectedGroup(event, assembly, [index], connections);
    for (const member of group) visited.add(member);
    merged.push(...mergedGroupTerrain(event, assembly, group, connections));
  }
  const level: EditorLevel = {
    ...event.level,
    levelName: event.name,
    top10: undefined,
    polygons: terrainPolygons(merged),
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
  return clipGrassSegments(polygon, (a, b) => {
    const dx = b.x - a.x;
    if (!dx) return a.x >= left && a.x <= right ? [0, 1] : undefined;
    const t1 = (left - a.x) / dx,
      t2 = (right - a.x) / dx;
    return [Math.max(0, Math.min(t1, t2)), Math.min(1, Math.max(t1, t2))];
  });
}

function clipGrassToCell(polygon: Polygon, cell: Position[]): Polygon[] {
  return clipGrassSegments(polygon, (a, b) => {
    let from = 0,
      to = 1;
    for (let i = 0; i < cell.length; i++) {
      const p = cell[i],
        edge = subtract(cell[(i + 1) % cell.length], p);
      const start = cross(edge, subtract(a, p));
      const slope = cross(edge, subtract(b, a));
      if (Math.abs(slope) < EPSILON) {
        if (start < -EPSILON) return;
      } else if (slope > 0) from = Math.max(from, -start / slope);
      else to = Math.min(to, -start / slope);
    }
    return [from, to];
  });
}

function clipGrassSegments(
  polygon: Polygon,
  clip: (a: Position, b: Position) => [number, number] | undefined,
): Polygon[] {
  const paths: Position[][] = [];
  for (let i = 1; i < polygon.vertices.length; i++) {
    const a = polygon.vertices[i - 1],
      b = polygon.vertices[i];
    const interval = clip(a, b);
    if (!interval) continue;
    const [from, to] = interval;
    if (to <= from) continue;
    const at = (t: number) => add(a, scale(subtract(b, a), t));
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

function boundsFromPoints(points: Position[]): CupBlock["bounds"] {
  const { minX, minY, maxX, maxY } = getPolygonBounds(points);
  return { min: { x: minX, y: minY }, max: { x: maxX, y: maxY } };
}

function getVisualBlockBounds(
  terrainBounds: CupBlock["bounds"],
  grass: Polygon[],
  content: CupBlock["content"],
  assets: LgrAssets | null,
): CupBlock["bounds"] {
  const points = [terrainBounds.min, terrainBounds.max];
  const includeCircle = ({ x, y }: Position, radius: number) => {
    points.push(
      { x: x - radius, y: y - radius },
      { x: x + radius, y: y + radius },
    );
  };
  for (const polygon of grass) {
    points.push(...polygon.vertices);
    const bounds = assets && getEditorGrassBounds(polygon.vertices, assets);
    if (bounds) {
      // Grass is rasterized on a world pixel grid. Allow a pixel for rounding
      // when this block is translated, not for arbitrary block padding.
      points.push(
        {
          x: bounds.minX - ELMA_PIXEL_SCALE,
          y: bounds.minY - ELMA_PIXEL_SCALE,
        },
        {
          x: bounds.maxX + ELMA_PIXEL_SCALE,
          y: bounds.maxY + ELMA_PIXEL_SCALE,
        },
      );
    } else {
      points.push(
        ...getSimpleGrassFillQuads({
          vertices: polygon.vertices,
          grassEdgeIndices: getGrassEdgeIndices(polygon.vertices),
          zoom: 1,
          depth: GRASS_FILL_DEPTH,
        }).flat(),
      );
    }
  }
  for (const point of [
    ...content.apples.map((apple) => apple.position),
    ...content.killers,
    ...content.flowers,
  ]) {
    includeCircle(point, getObjectBoundsRadius());
  }
  if (content.start) {
    for (const circle of getKuskiSelectionCircles({ start: content.start }))
      includeCircle(circle, circle.radius);
  }
  for (const picture of content.pictures) {
    points.push(picture.position);
    const size = getPictureWorldDimensions(picture, assets);
    if (size)
      points.push({
        x: picture.position.x + size.width,
        y: picture.position.y + size.height,
      });
  }
  return boundsFromPoints(points);
}

export function createWarmUpEvent(
  level: EditorLevel,
  assets: LgrAssets | null = null,
): CupEvent {
  const solid = level.polygons.filter((p) => !p.grass);
  const area = polygonClipping.xor(
    toRing(solid[0]),
    ...solid.slice(1).map(toRing),
  );
  const {
    minX: left,
    maxX: right,
    minY,
    maxY,
  } = getPolygonBounds(solid.flatMap((polygon) => polygon.vertices));
  const count = 4,
    width = (right - left) / count;
  const blocks = Array.from({ length: count }, (_, index): CupBlock => {
    // Give the slanted end walls the same vertical mating edges as the
    // interior cuts. Keep interior cut positions unchanged.
    const endInset = Math.min(0.06, width / 4);
    const x1 = index === 0 ? left + endInset : left + width * index,
      x2 = index === count - 1 ? right - endInset : left + width * (index + 1);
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
    for (const x of [x1, x2]) {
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
                from: { x, y: ay },
                to: { x, y: by },
              });
          }
        }
      }
    }
    const terrainBounds = boundsFromPoints(
      terrain.flatMap(([outer]) => outer.map(([x, y]) => ({ x, y }))),
    );
    const grass = level.polygons
      .filter((p) => p.grass)
      .flatMap((p) =>
        clipGrass(
          p,
          index === 0 ? -Infinity : x1,
          index === count - 1 ? Infinity : x2,
        ),
      );
    const content = {
      apples: level.apples.filter((a) => belongs(a.position)),
      killers: level.killers.filter(belongs),
      flowers: level.flowers.filter(belongs),
      pictures: level.pictures.filter((p) => belongs(p.position)),
      start: belongs(level.start) ? level.start : undefined,
    };
    return {
      id: String(index + 1),
      bounds: getVisualBlockBounds(terrainBounds, grass, content, assets),
      terrainBounds,
      ports,
      terrain,
      grass,
      content,
    };
  });
  // Arrange the scrambled blocks horizontally with a gap between each.
  const order = [2, 4, 3, 1];
  const initialPositions: Position[] = [];
  let nextX = left;
  for (const id of order) {
    const { min, max } = blocks[id - 1].bounds;
    initialPositions[id - 1] = { x: nextX - min.x, y: 0 };
    nextX += max.x - min.x + 3;
  }
  return {
    id: 1,
    name: "Bear Cup 01",
    title: "Warm Up",
    level,
    blocks,
    initialPositions,
  };
}

// Cells are convex, counter-clockwise partition footprints. Their edges define
// virtual cuts through sky, independently of the original terrain contours.
export function createPartitionEvent(
  definition: (typeof partitionEvents)[number],
  assets: LgrAssets | null = null,
): CupEvent {
  const { id, title, level, cells, order, columns } = definition;
  const solid = level.polygons.filter((p) => !p.grass);
  const area = polygonClipping.xor(
    toRing(solid[0]),
    ...solid.slice(1).map(toRing),
  );
  const vertices = cells.flat();
  const owner = (point: Position) =>
    cells.findIndex((cell) => insideFootprint(cell, point));
  const blocks = cells.map((cell, index): CupBlock => {
    const terrain = polygonClipping.intersection(area, [
      cell.map(({ x, y }): [number, number] => [x, y]),
    ]);
    const terrainBounds = boundsFromPoints(cell);
    const ports: CupPort[] = [];
    // Split shared edges at other cells' corners, including T-junctions.
    for (let i = 0; i < cell.length; i++) {
      const a = cell[i],
        b = cell[(i + 1) % cell.length];
      const direction = subtract(b, a);
      const t = (p: Position) =>
        dot(subtract(p, a), direction) / dot(direction, direction);
      const onLine = (p: Position) =>
        Math.abs(cross(direction, subtract(p, a))) < EPSILON;
      const cuts = [
        0,
        1,
        ...vertices
          .filter(onLine)
          .map(t)
          .filter((v) => v > EPSILON && v < 1 - EPSILON),
      ].sort((x, y) => x - y);
      for (let j = 1; j < cuts.length; j++) {
        if (cuts[j] - cuts[j - 1] < EPSILON) continue;
        for (const [outer] of terrain) {
          for (let k = 1; k < outer.length; k++) {
            const p = { x: outer[k - 1][0], y: outer[k - 1][1] };
            const q = { x: outer[k][0], y: outer[k][1] };
            if (!onLine(p) || !onLine(q)) continue;
            const from = Math.max(cuts[j - 1], Math.min(t(p), t(q)));
            const to = Math.min(cuts[j], Math.max(t(p), t(q)));
            if (to - from > EPSILON)
              ports.push({
                from: add(a, scale(direction, from)),
                to: add(a, scale(direction, to)),
              });
          }
        }
      }
    }
    const belongs = (p: Position) => owner(p) === index;
    const content = {
      apples: level.apples.filter((a) => belongs(a.position)),
      killers: level.killers.filter(belongs),
      flowers: level.flowers.filter(belongs),
      pictures: level.pictures.filter((p) => belongs(p.position)),
      start: belongs(level.start) ? level.start : undefined,
    };
    // Grass remains an open strip, not part of the terrain union.
    const grass = level.polygons
      .filter((p) => p.grass)
      .flatMap((p) => clipGrassToCell(p, cell));
    return {
      id: String(index + 1),
      footprint: cell,
      terrainBounds,
      bounds: getVisualBlockBounds(terrainBounds, grass, content, assets),
      ports,
      terrain,
      grass,
      content,
    };
  });
  const width =
    Math.max(...blocks.map(({ bounds: { min, max } }) => max.x - min.x)) + 3;
  const height =
    Math.max(...blocks.map(({ bounds: { min, max } }) => max.y - min.y)) + 3;
  const initialPositions: Position[] = [];
  order.forEach((index, slot) => {
    const { min } = blocks[index].bounds;
    initialPositions[index] = {
      x: (slot % columns) * width - min.x,
      y: Math.floor(slot / columns) * height - min.y,
    };
  });
  return {
    id,
    title,
    name: `Bear Cup ${String(id).padStart(2, "0")}`,
    level,
    blocks,
    initialPositions,
  };
}

export async function loadCupEvent(id: number, assets?: LgrAssets) {
  if (id === 1) {
    const [level] = await Promise.all([
      getBuiltinLevel(`${getInternalLevelAssetName(1)}.lev`),
      assets?.load().catch(() => undefined),
    ]);
    return createWarmUpEvent(level, assets?.isReady() ? assets : null);
  }
  const definition = partitionEvents.find((event) => event.id === id);
  if (!definition) throw new Error("Unknown Cup event");
  await assets?.load().catch(() => undefined);
  return createPartitionEvent(definition, assets?.isReady() ? assets : null);
}

const storageKey = (event: CupEvent) => `bear-cup-event-${event.id}-v2`;
export function loadAssembly(event: CupEvent): CupAssembly {
  const validPositions = (positions: unknown): positions is Position[] =>
    Array.isArray(positions) &&
    positions.length === event.blocks.length &&
    positions.every((p) => p && Number.isFinite(p.x) && Number.isFinite(p.y));
  try {
    const saved = JSON.parse(
      localStorage.getItem(storageKey(event)) ?? "null",
    ) as CupAssembly | null;
    if (
      saved &&
      validPositions(saved.positions) &&
      Array.isArray(saved.connections)
    ) {
      const connections = getConnections(event, {
        positions: saved.positions,
        connections: saved.connections.filter(
          (c) => c && typeof c === "object",
        ),
      })
        .filter((c) => {
          const offset = alignmentOffset(
            c.source,
            saved.positions[c.sourceIndex],
            c.target,
            saved.positions[c.targetIndex],
            c.alignment,
          );
          return (
            offset &&
            length(offset) < EPSILON &&
            joiningTerrain(
              c.source,
              saved.positions[c.sourceIndex],
              c.target,
              saved.positions[c.targetIndex],
            )
          );
        })
        .map(({ source: _source, target: _target, ...c }) => c);
      return { positions: saved.positions, connections };
    }
    const legacy = JSON.parse(
      localStorage.getItem(`bear-cup-event-${event.id}-v1`) ?? "null",
    );
    if (validPositions(legacy))
      return attachCoincidentPorts(
        event,
        { positions: legacy, connections: [] },
        undefined,
        true,
      );
  } catch {
    /* Storage may be unavailable. */
  }
  return initialAssembly(event);
}

export function saveAssembly(event: CupEvent, assembly: CupAssembly) {
  try {
    localStorage.setItem(storageKey(event), JSON.stringify(assembly));
    return true;
  } catch {
    return false;
  }
}
