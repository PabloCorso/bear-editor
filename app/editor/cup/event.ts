import polygonClipping, {
  type MultiPolygon,
  type Polygon as ClipPolygon,
  type Ring,
} from "polygon-clipping";
import type { LgrAssets } from "~/components/lgr-assets";
import { ELMA_PIXEL_SCALE, GRASS_FILL_DEPTH } from "~/editor/constants";
import { WHEEL_RADIUS } from "~/editor/play-mode/engine/core/constants";
import { getKuskiSelectionCircles } from "~/editor/kuski-geometry";
import { getEditorGrassBounds } from "~/editor/render/grass-renderer";
import { getObjectBoundsRadius } from "~/editor/render/object-assets";
import { getPictureWorldDimensions } from "~/editor/render/picture-metrics";
import { getSimpleGrassFillQuads } from "~/editor/render/webgl-geometry";
import { getGrassEdgeIndices } from "~/editor/render/world-geometry";
import type { EditorLevel, Polygon, Position } from "~/editor/elma-types";
import { getClosestPointOnLineSegment } from "~/editor/helpers/coordinate-helpers";
import { getBuiltinLevel, getElmaOnlineLevel } from "~/editor/helpers/level-parser";
import { validateLevelTopology } from "~/editor/helpers/level-topology";
import { getPolygonBounds } from "~/editor/render/world-derived-data-cache";
import { cupEvents, cupInternalLevels, type CupDefinition, type CupSource } from "./event-definitions";
import { readCupCurrentLevel } from "./current-level";

export type CupPort = {
  from: Position;
  to: Position;
  side: "top" | "right" | "bottom" | "left";
  // Open intervals along the side, relative to its rectangular midpoint.
  passages: [number, number][];
  wallOpening?: { inner: number; extension: MultiPolygon };
};

export type CupBlock = {
  id: string;
  bounds: { min: Position; max: Position };
  footprint: CupBlock["bounds"];
  ports: CupPort[];
  terrain: MultiPolygon;
  grass: Polygon[];
  content: Pick<EditorLevel, "apples" | "killers" | "flowers" | "pictures"> & {
    start?: Position;
  };
};

export type CupEvent = {
  id: number;
  kind?: CupSource["kind"];
  experimental?: boolean;
  name: string;
  title: string;
  level: EditorLevel;
  blocks: CupBlock[];
  initialPositions: Position[];
};

export type CupConnection = {
  sourceIndex: number;
  sourcePortIndex: number;
  targetIndex: number;
  targetPortIndex: number;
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

const scale = (p: Position, amount: number): Position => ({
  x: p.x * amount,
  y: p.y * amount,
});
const length = (p: Position) => Math.hypot(p.x, p.y);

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
        c.targetPortIndex === other.targetPortIndex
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
  const footprint = event.blocks.findIndex((block, index) =>
    contains(block.footprint, index),
  );
  return footprint >= 0
    ? footprint
    : event.blocks.findIndex((block, index) => contains(block.bounds, index));
}

const oppositeSide = {
  top: "bottom",
  right: "left",
  bottom: "top",
  left: "right",
} as const;

function compatible(a: CupPort, b: CupPort) {
  return oppositeSide[a.side] === b.side;
}

// A geometric connection is not necessarily a passage. At the centered
// placement, there must be a shared opening wider than a wheel.
export function canPassBetween(a: CupPort, b: CupPort) {
  return (
    compatible(a, b) &&
    a.passages.some(([aMin, aMax]) =>
      b.passages.some(
        ([bMin, bMax]) =>
          Math.min(aMax, bMax) - Math.max(aMin, bMin) > 2 * WHEEL_RADIUS,
      ),
    )
  );
}

// Connections are undirected. Keep one canonical representation regardless
// of which block was dragged, including when loading older assemblies.
function canonicalConnection({
  sourceIndex,
  sourcePortIndex,
  targetIndex,
  targetPortIndex,
}: CupConnection): CupConnection {
  return sourceIndex < targetIndex
    ? { sourceIndex, sourcePortIndex, targetIndex, targetPortIndex }
    : {
        sourceIndex: targetIndex,
        sourcePortIndex: targetPortIndex,
        targetIndex: sourceIndex,
        targetPortIndex: sourcePortIndex,
      };
}

function compareConnections(a: CupConnection, b: CupConnection) {
  return (
    a.sourceIndex - b.sourceIndex ||
    a.sourcePortIndex - b.sourcePortIndex ||
    a.targetIndex - b.targetIndex ||
    a.targetPortIndex - b.targetPortIndex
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
    !compatible(source, target)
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
    const resolved = resolveConnection(event, canonicalConnection(c));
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
  return connections.sort(compareConnections);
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

// Every rectangular side has exactly one snap point: its midpoint.
// Terrain openings are only used for merging, never for block placement.
function centerOffset(
  a: CupPort,
  pa: Position,
  b: CupPort,
  pb: Position,
): Position {
  return subtract(
    add(midpoint(b.from, b.to), pb),
    add(midpoint(a.from, a.to), pa),
  );
}

function footprintsOverlap(
  a: CupBlock,
  pa: Position,
  b: CupBlock,
  pb: Position,
) {
  const amin = add(a.footprint.min, pa),
    amax = add(a.footprint.max, pa);
  const bmin = add(b.footprint.min, pb),
    bmax = add(b.footprint.max, pb);
  return (
    Math.min(amax.x, bmax.x) - Math.max(amin.x, bmin.x) > EPSILON &&
    Math.min(amax.y, bmax.y) - Math.max(amin.y, bmin.y) > EPSILON
  );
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
      if (!available.has(source) || !source.passages.length) continue;
      for (const [targetIndex, targetBlock] of event.blocks.entries()) {
        if (moving.has(targetIndex)) continue;
        for (const [targetPortIndex, target] of targetBlock.ports.entries()) {
          if (!available.has(target) || !canPassBetween(source, target))
            continue;
          const offset = centerOffset(
            source,
            positions[sourceIndex],
            target,
            positions[targetIndex],
          );
          const distance = length(offset);
          if (distance > radius) continue;
          const candidate = {
            offset,
            source,
            sourceIndex,
            sourcePortIndex,
            target,
            targetIndex,
            targetPortIndex,
            distance,
          };
          if (
            result &&
            (distance > result.distance + EPSILON ||
              (Math.abs(distance - result.distance) <= EPSILON &&
                compareConnections(
                  canonicalConnection(candidate),
                  canonicalConnection(result),
                ) >= 0))
          )
            continue;
          if (
            !validSnapTerrain(
              event,
              connectPair(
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
  return result;
}

export function connectSnap(
  event: CupEvent,
  assembly: CupAssembly,
  moving: ReadonlySet<number>,
  snap: ReturnType<typeof findSnap>,
): CupAssembly {
  if (!snap) return assembly;
  return attachCoincidentPorts(
    event,
    connectPair(assembly, moving, snap),
    moving,
  );
}

function connectPair(
  assembly: CupAssembly,
  moving: ReadonlySet<number>,
  snap: CupConnection & { offset: Position },
): CupAssembly {
  return {
    positions: assembly.positions.map((p, i) =>
      moving.has(i) ? add(p, snap.offset) : p,
    ),
    connections: [...assembly.connections, canonicalConnection(snap)].sort(
      compareConnections,
    ),
  };
}

function attachCoincidentPorts(
  event: CupEvent,
  assembly: CupAssembly,
  moving: ReadonlySet<number>,
): CupAssembly {
  const connections = getConnections(event, assembly);
  const occupied = occupiedPorts(connections);
  let placementGroup = connectedGroup(
    event,
    assembly,
    connections
      .filter(
        ({ source, target, sourceIndex, targetIndex }) =>
          moving.has(sourceIndex) !== moving.has(targetIndex) &&
          canPassBetween(source, target),
      )
      .flatMap(({ sourceIndex, targetIndex }) => [sourceIndex, targetIndex]),
    connections,
  );
  const candidates: ResolvedConnection[] = [];
  for (const [sourceIndex, block] of event.blocks.entries()) {
    if (!moving.has(sourceIndex)) continue;
    for (const [sourcePortIndex, source] of block.ports.entries()) {
      if (occupied.has(source)) continue;
      for (const [targetIndex, targetBlock] of event.blocks.entries()) {
        if (moving.has(targetIndex)) continue;
        const targetPortIndex = targetBlock.ports.findIndex((target) => {
          if (occupied.has(target) || !compatible(source, target)) return false;
          const pa = assembly.positions[sourceIndex],
            pb = assembly.positions[targetIndex];
          return length(centerOffset(source, pa, target, pb)) < EPSILON;
        });
        if (targetPortIndex < 0) continue;
        const candidate = canonicalConnection({
          sourceIndex,
          sourcePortIndex,
          targetIndex,
          targetPortIndex,
        });
        candidates.push(resolveConnection(event, candidate)!);
      }
    }
  }
  // A passage must initiate the placement. Coincident sides can then join
  // structurally, even without a passage (e.g. the other side of a grid cell).
  // Prefer passage matches if unrelated overlapping blocks compete for a side.
  candidates.sort(
    (a, b) =>
      Number(canPassBetween(b.source, b.target)) -
        Number(canPassBetween(a.source, a.target)) || compareConnections(a, b),
  );
  for (const { source, target, ...candidate } of candidates) {
    if (occupied.has(source) || occupied.has(target)) continue;
    if (
      !canPassBetween(source, target) &&
      !placementGroup.has(candidate.sourceIndex) &&
      !placementGroup.has(candidate.targetIndex)
    )
      continue;
    const next = {
      ...assembly,
      connections: [...assembly.connections, candidate].sort(
        compareConnections,
      ),
    };
    // A coincident third block must not invalidate the intended connection.
    if (!validSnapTerrain(event, next, candidate.sourceIndex)) continue;
    assembly = next;
    occupied.add(source);
    occupied.add(target);
    placementGroup = connectedGroup(event, assembly, [
      ...placementGroup,
      candidate.sourceIndex,
      candidate.targetIndex,
    ]);
  }
  return assembly;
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

function translatedTerrain(
  terrain: MultiPolygon,
  position: Position,
): MultiPolygon {
  return terrain.map((polygon) =>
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
  const openings = new Map<number, CupPort[]>();
  const addOpening = (index: number, port: CupPort) => {
    if (!port.wallOpening) return;
    const active = openings.get(index) ?? [];
    active.push(port);
    openings.set(index, active);
  };
  for (const { sourceIndex, targetIndex, source, target } of connections) {
    if (
      !group.has(sourceIndex) ||
      !group.has(targetIndex) ||
      !canPassBetween(source, target)
    )
      continue;
    addOpening(sourceIndex, source);
    addOpening(targetIndex, target);
  }
  const indices = [...group].sort((a, b) => a - b);
  const parts = indices.flatMap((index) => {
    const block = event.blocks[index];
    const active = openings.get(index);
    const position = assembly.positions[index];
    if (!active)
      return block.terrain.length
        ? [translatedTerrain(block.terrain, position)]
        : [];

    // Straighten only the thin strip at a connected natural wall. Leaving
    // the original slanted strip underneath can leave tiny touching slivers
    // in the union, which are invalid level topology.
    const bounds = {
      min: { ...block.footprint.min },
      max: { ...block.footprint.max },
    };
    for (const port of active) {
      const { inner } = port.wallOpening!;
      switch (port.side) {
        case "left":
          bounds.min.x = inner;
          break;
        case "right":
          bounds.max.x = inner;
          break;
        case "top":
          bounds.min.y = inner;
          break;
        case "bottom":
          bounds.max.y = inner;
          break;
      }
    }
    return [
      polygonClipping.intersection(block.terrain, rectangle(bounds)),
      ...active.map((port) => port.wallOpening!.extension),
    ]
      .filter((part) => part.length)
      .map((part) => translatedTerrain(part, position));
  });
  return parts.length <= 1 ? (parts[0] ?? []) : unionConnectedTerrain(parts);
}

function terrainPolygons(terrain: MultiPolygon): Polygon[] {
  return terrain.flatMap((polygon) =>
    polygon.map((ring) => ({
      grass: false,
      vertices: ring.slice(0, -1).map(([x, y]) => ({ x, y })),
    })),
  );
}

// Validate the prospective union, including overlaps between group members.
// Unrelated stationary overlaps are left for the existing topology overlay.
function validSnapTerrain(
  event: CupEvent,
  assembly: CupAssembly,
  sourceIndex: number,
) {
  try {
    const connections = getConnections(event, assembly);
    const group = connectedGroup(event, assembly, [sourceIndex], connections);
    for (const i of group) {
      for (const j of group) {
        if (
          i < j &&
          footprintsOverlap(
            event.blocks[i],
            assembly.positions[i],
            event.blocks[j],
            assembly.positions[j],
          )
        )
          return false;
      }
    }
    const polygons = terrainPolygons(
      mergedGroupTerrain(event, assembly, group, connections),
    );
    return !validateLevelTopology({ polygons }).issues.some(
      (issue) =>
        issue.type === "duplicate-vertex" ||
        issue.type === "nearby-vertex" ||
        issue.type === "polygon-intersection" ||
        issue.type === "self-intersection",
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


// Stable Cup identity (v1). The canvas offsets are not part of an official
// level. Rebuild offsets from sorted, undirected midpoint constraints, with
// block 1 fixed at its original coordinates.
export function canonicalCupAssembly(
  event: CupEvent,
  assembly: CupAssembly,
): CupAssembly | undefined {
  const connections = getConnections(event, assembly);
  const positions: Array<Position | undefined> = event.blocks.map(() => undefined);
  positions[0] = { x: 0, y: 0 };
  const queue = [0];
  for (const index of queue) {
    for (const c of connections) {
      if (c.sourceIndex !== index && c.targetIndex !== index) continue;
      const forward = c.sourceIndex === index;
      const other = forward ? c.targetIndex : c.sourceIndex;
      const from = forward ? c.source : c.target;
      const to = forward ? c.target : c.source;
      const offset = centerOffset(to, { x: 0, y: 0 }, from, positions[index]!);
      const previous = positions[other];
      if (previous) {
        if (length(subtract(previous, offset)) > EPSILON) return;
      } else {
        positions[other] = offset;
        queue.push(other);
      }
    }
  }
  if (positions.some((position) => !position)) return;
  const resolved = positions as Position[];
  for (let i = 0; i < event.blocks.length; i++) {
    for (let j = i + 1; j < event.blocks.length; j++) {
      if (footprintsOverlap(event.blocks[i], resolved[i], event.blocks[j], resolved[j]))
        return;
    }
  }
  // Include every coincident side, including non-passable structural joins.
  // The same placement must not depend on which side was snapped first.
  return { positions: resolved, connections: coincidentConnections(event, resolved) };
}

// The ordering of this universe is part of the competition format. Include
// impossible passages too: removing them would renumber existing variations.
function connectionUniverse(event: CupEvent): CupConnection[] {
  const result: CupConnection[] = [];
  for (let i = 0; i < event.blocks.length; i++) {
    for (let j = i + 1; j < event.blocks.length; j++) {
      for (const [a, source] of event.blocks[i].ports.entries()) {
        for (const [b, target] of event.blocks[j].ports.entries()) {
          if (compatible(source, target))
            result.push({ sourceIndex: i, sourcePortIndex: a, targetIndex: j, targetPortIndex: b });
        }
      }
    }
  }
  return result.sort(compareConnections);
}

function coincidentConnections(event: CupEvent, positions: Position[]): CupConnection[] {
  return connectionUniverse(event).filter((c) => {
    const { source, target } = resolveConnection(event, c)!;
    return length(centerOffset(source, positions[c.sourceIndex], target, positions[c.targetIndex])) < EPSILON;
  });
}

// Each rectangular block has one right and one bottom port. Those two
// ports uniquely describe every possible connection (the other end is left
// or top). Each digit is 0 for an unused port, or the other block's 1-based
// index. The radix reserves all theoretical combinations, including ones
// that cannot be assembled. No permutation enumeration or event-specific
// rules are needed.
export function cupVariationNumber(event: CupEvent, canonical: CupAssembly): bigint {
  const radix = event.blocks.length + 1;
  const digits = (connections: CupConnection[]) => {
    const result = event.blocks.flatMap(() => [0, 0]);
    for (const connection of connections) {
      const c = resolveConnection(event, connection);
      if (!c) continue;
      const forward = c.source.side === "right" || c.source.side === "bottom";
      const index = forward ? c.sourceIndex : c.targetIndex;
      const otherIndex = forward ? c.targetIndex : c.sourceIndex;
      const port = forward ? c.source : c.target;
      result[index * 2 + Number(port.side === "bottom")] = otherIndex + 1;
    }
    return result;
  };
  const original = digits(coincidentConnections(
    event, event.blocks.map(() => ({ x: 0, y: 0 })),
  ));
  // Rotate each digit by its original value, reserving #1 for the original
  // assembly while preserving a one-to-one mapping of connection signatures.
  return digits(canonical.connections).reduce(
    (rank, digit, index) =>
      rank * BigInt(radix) + BigInt((digit - original[index] + radix) % radix),
    0n,
  ) + 1n;
}

export function getCupVariation(event: CupEvent, assembly: CupAssembly) {
  const canonical = canonicalCupAssembly(event, assembly);
  if (!canonical) return;
  try {
    const level = assembleLevel(event, canonical);
    if (validateLevelTopology(level).checks.some((check) => check.status === "failed"))
      return;
    const number = cupVariationNumber(event, canonical).toString().padStart(3, "0");
    return { number, level: { ...level, levelName: `${event.kind && event.kind !== "event" ? event.name : `Event ${event.id}`} - #${number}` } };
  } catch {
    // Drafts with invalid geometry remain playable in the editor where possible.
    return;
  }
}

// Grass is an open strip; clip its path rather than treating it as solid terrain.
function clipGrassToCell(
  polygon: Polygon,
  cell: CupBlock["footprint"],
  includeRight: boolean,
  includeBottom: boolean,
): Polygon[] {
  return clipGrassSegments(polygon, (a, b) => {
    let from = 0;
    let to = 1;
    for (const axis of ["x", "y"] as const) {
      const delta = b[axis] - a[axis];
      if (!delta) {
        const includeMax = axis === "x" ? includeRight : includeBottom;
        if (
          a[axis] < cell.min[axis] ||
          a[axis] > cell.max[axis] ||
          (!includeMax && a[axis] === cell.max[axis])
        )
          return;
        continue;
      }
      const t1 = (cell.min[axis] - a[axis]) / delta;
      const t2 = (cell.max[axis] - a[axis]) / delta;
      from = Math.max(from, Math.min(t1, t2));
      to = Math.min(to, Math.max(t1, t2));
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

function rectangle(bounds: CupBlock["footprint"]): ClipPolygon {
  const { min, max } = bounds;
  return [
    [
      [min.x, min.y],
      [max.x, min.y],
      [max.x, max.y],
      [min.x, max.y],
    ],
  ];
}

// Find cut edges for natural-wall merging independently of rectangular ports.
function sideIntervals(terrain: MultiPolygon, axis: 0 | 1, coordinate: number) {
  const along = axis === 0 ? 1 : 0;
  const intervals: [number, number][] = [];
  for (const [outer] of terrain) {
    for (let i = 1; i < outer.length; i++) {
      const a = outer[i - 1],
        b = outer[i];
      if (
        Math.abs(a[axis] - coordinate) < EPSILON &&
        Math.abs(b[axis] - coordinate) < EPSILON &&
        Math.abs(a[along] - b[along]) > EPSILON
      ) {
        intervals.push([
          Math.min(a[along], b[along]),
          Math.max(a[along], b[along]),
        ]);
      }
    }
  }
  return intervals;
}

function terrainPort(
  terrain: MultiPolygon,
  footprint: CupBlock["footprint"],
  side: CupPort["side"],
  exterior: boolean,
): CupPort {
  const vertical = side === "left" || side === "right";
  const near = side === "left" || side === "top";
  const axis = vertical ? "x" : "y";
  const along = vertical ? "y" : "x";
  const axisIndex = vertical ? 0 : 1;
  const coordinate = footprint[near ? "min" : "max"][axis];
  const point = (normal: number, tangent: number): Position =>
    vertical ? { x: normal, y: tangent } : { x: tangent, y: normal };

  // Cuts through the level can create passages. Original top/bottom
  // boundaries remain closed; lateral end walls retain their opening behavior.
  let intervals =
    exterior && !vertical ? [] : sideIntervals(terrain, axisIndex, coordinate);
  let wallOpening: CupPort["wallOpening"];
  if (!intervals.length && exterior && vertical && terrain.length) {
    // Original end walls can be slightly slanted. Sample just inside the
    // rectangular boundary, as the earlier Warm Up cut did, and extend that
    // opening to the boundary only when a connection is made.
    const inset = Math.min(
      0.06,
      (footprint.max[axis] - footprint.min[axis]) / 4,
    );
    const inner = coordinate + (near ? inset : -inset);
    const bounds = {
      min: { ...footprint.min },
      max: { ...footprint.max },
    };
    bounds[near ? "min" : "max"][axis] = inner;
    const clipped = polygonClipping.intersection(terrain, rectangle(bounds));
    intervals = sideIntervals(clipped, axisIndex, inner);
    if (intervals.length) {
      wallOpening = {
        inner,
        extension: intervals.map(([lo, hi]) =>
          rectangle({
            min: point(Math.min(inner, coordinate), lo),
            max: point(Math.max(inner, coordinate), hi),
          }),
        ),
      };
    }
  }
  const center = (footprint.min[along] + footprint.max[along]) / 2;
  return {
    side,
    from: point(coordinate, footprint.min[along]),
    to: point(coordinate, footprint.max[along]),
    passages: intervals
      .filter(([lo, hi]) => hi - lo > 2 * WHEEL_RADIUS)
      .map(([lo, hi]) => [lo - center, hi - center]),
    ...(wallOpening ? { wallOpening } : {}),
  };
}

// Use a single partitioner for any existing level. Grid rows and columns
// can have different dimensions, but the sides always remain rectangular.
export function createPartitionEvent(
  definition: CupDefinition,
  level: EditorLevel,
  assets: LgrAssets | null = null,
  rectangles?: CupBlock["footprint"][],
): CupEvent {
  const { id, title, kind } = definition;
  const builtIn = kind === undefined || kind === "event" || kind === "internal";
  const layoutId = builtIn && !rectangles ? (definition.layoutId ?? id) : 3;
  const solid = level.polygons.filter((p) => !p.grass);
  const area: MultiPolygon = solid.length ? polygonClipping.xor(
    toRing(solid[0]),
    ...solid.slice(1).map(toRing),
  ) : [];
  const { min, max } = boundsFromPoints([
    ...level.polygons.flatMap((p) => p.vertices),
    ...level.apples.map((a) => a.position),
    ...level.killers,
    ...level.flowers,
    ...level.pictures.map((p) => p.position),
    level.start,
  ]);
  if (max.x - min.x < EPSILON) { min.x -= 0.5; max.x += 0.5; }
  if (max.y - min.y < EPSILON) { min.y -= 0.5; max.y += 0.5; }
  const width = max.x - min.x;
  const height = max.y - min.y;
  const ratio = width / height;
  const cuts = (min: number, max: number, count: number) =>
    Array.from({ length: count + 1 }, (_, i) => {
      if (i === 0) return min;
      if (i === count) return max;
      const offset = layoutId !== 1 && layoutId % 2 === 0 ? 0.15 : 0;
      return min + ((max - min) * (i + offset)) / count;
    });
  const gridCuts = (min: number, max: number, fractions: number[]) => [
    min,
    ...fractions.map((fraction) => min + (max - min) * fraction),
    max,
  ];
  const xs = definition.grid
    ? gridCuts(min.x, max.x, definition.grid.x)
    : cuts(min.x, max.x, layoutId === 1 ? 4 : ratio >= 2 ? 4 : ratio >= 1.2 ? 3 : 2);
  const ys = definition.grid
    ? gridCuts(min.y, max.y, definition.grid.y)
    : cuts(min.y, max.y, layoutId === 1 || ratio >= 2 ? 1 : ratio <= 0.6 ? 3 : 2);
  const columns = xs.length - 1;
  const rows = ys.length - 1;
  // A finer grid lets busy areas use small pieces while quiet areas share
  // a larger rectangle. Labels describe the partition, not connector types.
  const cells = new Map<
    string | number,
    { left: number; right: number; top: number; bottom: number }
  >();
  for (let row = 0; row < rows; row++) {
    for (let column = 0; column < columns; column++) {
      const label =
        definition.grid?.cells?.[row]?.[column] ?? row * columns + column;
      const cell = cells.get(label);
      if (cell) {
        cell.left = Math.min(cell.left, column);
        cell.right = Math.max(cell.right, column + 1);
        cell.top = Math.min(cell.top, row);
        cell.bottom = Math.max(cell.bottom, row + 1);
      } else {
        cells.set(label, {
          left: column,
          right: column + 1,
          top: row,
          bottom: row + 1,
        });
      }
    }
  }
  const footprints = rectangles ?? [...cells.values()].map(
    ({ left, right, top, bottom }) => ({
      min: { x: xs[left], y: ys[top] },
      max: { x: xs[right], y: ys[bottom] },
    }),
  );
  const count = footprints.length;
  const owner = (p: Position) =>
    footprints.findIndex(
      ({ min: lo, max: hi }) =>
        p.x >= lo.x &&
        p.y >= lo.y &&
        (p.x < hi.x || (hi.x === max.x && p.x === hi.x)) &&
        (p.y < hi.y || (hi.y === max.y && p.y === hi.y)),
    );
  const blocks = footprints.map((footprint, index): CupBlock => {
    const top = footprint.min.y === min.y;
    const right = footprint.max.x === max.x;
    const bottom = footprint.max.y === max.y;
    const left = footprint.min.x === min.x;
    const terrain = area.length ? polygonClipping.intersection(area, rectangle(footprint)) : [];
    const ports = [
      terrainPort(terrain, footprint, "top", top),
      terrainPort(terrain, footprint, "right", right),
      terrainPort(terrain, footprint, "bottom", bottom),
      terrainPort(terrain, footprint, "left", left),
    ];
    const belongs = (p: Position) => owner(p) === index;
    const content = {
      apples: level.apples.filter((a) => belongs(a.position)),
      killers: level.killers.filter(belongs),
      flowers: level.flowers.filter(belongs),
      pictures: level.pictures.filter((p) => belongs(p.position)),
      start: belongs(level.start) ? level.start : undefined,
    };
    const grass = level.polygons
      .filter((p) => p.grass)
      .flatMap((p) => clipGrassToCell(p, footprint, right, bottom));
    return {
      id: String(index + 1),
      footprint,
      bounds: getVisualBlockBounds(footprint, grass, content, assets),
      ports,
      terrain,
      grass,
      content,
    };
  });
  // Deterministic scramble: no new level data and no random resets.
  const order =
    layoutId === 1 ? [1, 3, 2, 0] : Array.from({ length: count }, (_, i) => i);
  if (layoutId !== 1) {
    let seed = (definition.layoutId ?? id) || 3;
    for (let i = count - 1; i > 0; i--) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      const j = seed % (i + 1);
      [order[i], order[j]] = [order[j], order[i]];
    }
    if (order.every((index, i) => index === i)) order.reverse();
  }
  const initialPositions: Position[] = [];
  if (layoutId <= 2) {
    const slotWidth =
      Math.max(...blocks.map(({ bounds: { min, max } }) => max.x - min.x)) + 3;
    const slotHeight =
      Math.max(...blocks.map(({ bounds: { min, max } }) => max.y - min.y)) + 3;
    order.forEach((index, slot) => {
      const { min } = blocks[index].bounds;
      initialPositions[index] = {
        x: (slot % columns) * slotWidth - min.x,
        y: Math.floor(slot / columns) * slotHeight - min.y,
      };
    });
  } else {
    // Pack the shuffled pieces by their actual visual dimensions rather
    // than reserving a maximum-sized cell for every piece.
    const gap = 3;
    const sizes = blocks.map(({ bounds: { min, max } }) => ({
      width: max.x - min.x,
      height: max.y - min.y,
    }));
    const rowWidth = Math.max(
      ...sizes.map(({ width }) => width),
      Math.sqrt(
        sizes.reduce(
          (sum, { width, height }) => sum + (width + gap) * (height + gap),
          0,
        ),
      ) * 1.5,
    );
    let x = 0,
      y = 0,
      rowHeight = 0;
    for (const index of order) {
      const { width, height } = sizes[index];
      if (x && x + width > rowWidth) {
        x = 0;
        y += rowHeight + gap;
        rowHeight = 0;
      }
      const { min } = blocks[index].bounds;
      initialPositions[index] = { x: x - min.x, y: y - min.y };
      x += width + gap;
      rowHeight = Math.max(rowHeight, height);
    }
  }
  return {
    id,
    title,
    kind,
    experimental: Boolean(rectangles) || !builtIn,
    name: kind && kind !== "event" ? title : `Bear Cup ${String(id).padStart(2, "0")}`,
    level,
    blocks,
    initialPositions,
  };
}

export async function loadCupEvent(source: CupSource, assets?: LgrAssets) {
  const { kind, id } = source;
  const definition = (kind === "event" ? cupEvents : cupInternalLevels).find((event) => event.id === id);
  const load = kind === "current" ? Promise.resolve(readCupCurrentLevel())
    : kind === "online" ? getElmaOnlineLevel(id)
    : definition ? getBuiltinLevel(`${definition.assetName}.lev`)
    : Promise.reject(new Error("Unknown Cup level"));
  const [level] = await Promise.all([load, assets?.load().catch(() => undefined)]);
  if (!level) throw new Error("No current level to test.");
  return createPartitionEvent(
    kind === "event" || kind === "internal"
      ? { ...definition!, kind }
      : { id, kind, title: level.levelName || (kind === "online" ? `Level ${id}` : "Current level"), grid: { x: [], y: [] } },
    level,
    assets?.isReady() ? assets : null,
  );
}

// Older layouts may use terrain-opening midpoints instead of rectangular sides.
// Events 3+ have new cut locations and block indices, so old placements
// cannot be migrated by index even if the number of blocks happens to match.
const storageKey = (event: CupEvent) => {
  // Event 2 is now Spiral, not the former Flat Track event.
  const version = event.kind === "event" && event.id === 2 ? 10 : event.id <= 2 ? 6 : 9;
  return `bear-cup-${event.kind === "internal" ? "internal" : "event"}-${event.id}-v${version}`;
};
export function loadAssembly(event: CupEvent): CupAssembly {
  if (event.experimental) return initialAssembly(event);
  try {
    const saved = JSON.parse(
      localStorage.getItem(storageKey(event)) ??
        (event.kind !== "internal" && event.id === 1
          ? localStorage.getItem(`bear-cup-event-${event.id}-v5`) ??
            localStorage.getItem(`bear-cup-event-${event.id}-v4`) ??
            localStorage.getItem(`bear-cup-event-${event.id}-v3`)
          : null) ??
        "null",
    ) as CupAssembly | null;
    if (
      saved &&
      Array.isArray(saved.positions) &&
      saved.positions.length === event.blocks.length &&
      saved.positions.every(
        (p) => p && Number.isFinite(p.x) && Number.isFinite(p.y),
      ) &&
      Array.isArray(saved.connections)
    ) {
      const connections = getConnections(event, {
        positions: saved.positions,
        connections: saved.connections.filter(
          (c) => c && typeof c === "object",
        ),
      })
        .filter(
          (c) =>
            length(
              centerOffset(
                c.source,
                saved.positions[c.sourceIndex],
                c.target,
                saved.positions[c.targetIndex],
              ),
            ) < EPSILON,
        )
        .map(({ source: _source, target: _target, ...c }) => c);
      const assembly = { positions: saved.positions, connections };
      // Keep old block placements, but detach connections that no longer
      // describe a valid union after changing their opening geometry.
      if (localStorage.getItem(storageKey(event)) === null) {
        const resolved = getConnections(event, assembly);
        const passageGroup = connectedGroup(
          event,
          assembly,
          resolved
            .filter(({ source, target }) => canPassBetween(source, target))
            .flatMap(({ sourceIndex, targetIndex }) => [
              sourceIndex,
              targetIndex,
            ]),
          resolved,
        );
        assembly.connections = connections.filter(({ sourceIndex }) =>
          passageGroup.has(sourceIndex),
        );
        assembly.connections = assembly.connections.filter((connection) =>
          validSnapTerrain(event, assembly, connection.sourceIndex),
        );
      }
      return assembly;
    }
  } catch {
    /* Storage may be unavailable. */
  }
  return initialAssembly(event);
}

export function saveAssembly(event: CupEvent, assembly: CupAssembly) {
  if (event.experimental) return true;
  try {
    localStorage.setItem(storageKey(event), JSON.stringify(assembly));
    return true;
  } catch {
    return false;
  }
}
