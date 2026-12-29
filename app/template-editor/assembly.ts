import { EOL_LEVEL_LIMITS } from "~/editor/helpers/level-limits";
import type { WorldRect } from "~/editor/render/world-geometry";
import {
  blockBounds,
  matches,
  type BearTemplate,
  type BlockInstance,
  type Composition,
  type Connection,
  type Endpoint,
  type Point,
  type TemplateBlock,
} from "./document";

const epsilon = 1e-5;
export const add = (a: Point, b: Point): Point => ({
  x: a.x + b.x,
  y: a.y + b.y,
});
export const sub = (a: Point, b: Point): Point => ({
  x: a.x - b.x,
  y: a.y - b.y,
});
export const scale = (a: Point, s: number): Point => ({
  x: a.x * s,
  y: a.y * s,
});
export const length = (a: Point) => Math.hypot(a.x, a.y);
export const midpoint = (edge: [Point, Point]) => scale(add(...edge), 0.5);
export function transformVector(
  point: Point,
  instance: Pick<BlockInstance, "rotation" | "mirrored">,
): Point {
  const x = point.x * (instance.mirrored ? -1 : 1);
  // Quarter turns are exact, including at joins; avoid trigonometric drift.
  switch (instance.rotation) {
    case 90:
      return { x: -point.y, y: x };
    case 180:
      return { x: -x, y: -point.y };
    case 270:
      return { x: point.y, y: -x };
    default:
      return { x, y: point.y };
  }
}
export function transformPoint(point: Point, instance: BlockInstance): Point {
  return add(instance.position, transformVector(point, instance));
}
export function normal(connection: Connection): Point {
  const d = sub(connection.edge[1], connection.edge[0]);
  return scale({ x: -d.y, y: d.x }, connection.outward / length(d));
}
export function compatible(
  template: BearTemplate,
  a: Connection,
  b: Connection,
) {
  const typeA = template.connectionTypes.find((t) => t.id === a.type);
  const typeB = template.connectionTypes.find((t) => t.id === b.type);
  const width = length(sub(...a.edge));
  return (
    !!typeA &&
    !!typeB &&
    (a.type === b.type ||
      (typeA.compatibleWith.includes(b.type) &&
        typeB.compatibleWith.includes(a.type))) &&
    !(a.direction === b.direction && a.direction !== "both") &&
    width > epsilon &&
    Math.abs(width - length(sub(...b.edge))) < epsilon
  );
}
export function allowed(block: TemplateBlock, instance: BlockInstance) {
  const hasArt = [
    block.geometry,
    ...block.conditional.map((c) => c.geometry),
  ].some((g) => g.pictures.length);
  return (
    block.rotations.includes(instance.rotation) &&
    (!instance.mirrored || block.allowMirror) &&
    (!hasArt || (!instance.mirrored && instance.rotation === 0))
  );
}
export function instanceBounds(
  block: TemplateBlock,
  instance: BlockInstance,
): WorldRect {
  const b = blockBounds(block);
  const corners = [
    { x: b.minX, y: b.minY },
    { x: b.maxX, y: b.minY },
    { x: b.maxX, y: b.maxY },
    { x: b.minX, y: b.maxY },
  ].map((p) => transformPoint(p, instance));
  return {
    minX: Math.min(...corners.map((p) => p.x)),
    minY: Math.min(...corners.map((p) => p.y)),
    maxX: Math.max(...corners.map((p) => p.x)),
    maxY: Math.max(...corners.map((p) => p.y)),
  };
}
export function overlap(a: WorldRect, b: WorldRect) {
  return (
    Math.min(a.maxX, b.maxX) - Math.max(a.minX, b.minX) > epsilon &&
    Math.min(a.maxY, b.maxY) - Math.max(a.minY, b.minY) > epsilon
  );
}
export function getBlock(template: BearTemplate, instance: BlockInstance) {
  const block = template.blocks.find((b) => b.id === instance.blockId);
  if (!block) throw new Error("Missing block definition.");
  return block;
}
export function endpoint(
  template: BearTemplate,
  composition: Composition,
  ref: Endpoint,
) {
  const instance = composition.instances.find((i) => i.id === ref.instanceId);
  const connection =
    instance &&
    getBlock(template, instance).connections.find(
      (c) => c.id === ref.connectionId,
    );
  return instance && connection ? { instance, connection } : undefined;
}
export function occupied(composition: Composition, ref: Endpoint) {
  return composition.connections.some((c) =>
    [c.from, c.to].some(
      (r) =>
        r.instanceId === ref.instanceId && r.connectionId === ref.connectionId,
    ),
  );
}
export function aligned(
  a: Connection,
  ai: BlockInstance,
  b: Connection,
  bi: BlockInstance,
) {
  return (
    length(
      add(transformVector(normal(a), ai), transformVector(normal(b), bi)),
    ) < epsilon &&
    length(
      sub(
        transformPoint(midpoint(a.edge), ai),
        transformPoint(midpoint(b.edge), bi),
      ),
    ) < epsilon
  );
}
export function attachPosition(
  a: Connection,
  ai: BlockInstance,
  b: Connection,
  bi: BlockInstance,
): Point | undefined {
  if (
    length(
      add(transformVector(normal(a), ai), transformVector(normal(b), bi)),
    ) >= epsilon
  )
    return;
  return sub(
    transformPoint(midpoint(a.edge), ai),
    transformVector(midpoint(b.edge), bi),
  );
}
export function connectedSection(composition: Composition, instanceId: string) {
  const ids = new Set([instanceId]);
  let changed = true;
  while (changed) {
    changed = false;
    for (const { from, to } of composition.connections) {
      if (ids.has(from.instanceId) === ids.has(to.instanceId)) continue;
      ids.add(from.instanceId);
      ids.add(to.instanceId);
      changed = true;
    }
  }
  return ids;
}
export function moveSection(
  composition: Composition,
  instanceId: string,
  delta: Point,
): Composition {
  const ids = connectedSection(composition, instanceId);
  return {
    ...composition,
    instances: composition.instances.map((i) =>
      ids.has(i.id) ? { ...i, position: add(i.position, delta) } : i,
    ),
  };
}
export function conflicts(
  template: BearTemplate,
  composition: Composition,
): string[] {
  const errors: string[] = [];
  const bounds = composition.instances.map((i) =>
    instanceBounds(getBlock(template, i), i),
  );
  composition.instances.forEach((i, index) => {
    const block = getBlock(template, i);
    if (!allowed(block, i))
      errors.push(`${block.name}: unsupported transformation.`);
    if (!matches(block.condition, { ...template.variables, ...i.values }))
      errors.push(`${block.name}: condition not met.`);
    for (let j = 0; j < index; j++)
      if (overlap(bounds[index], bounds[j]))
        errors.push(
          `${block.name} overlaps ${getBlock(template, composition.instances[j]).name}.`,
        );
  });
  if (
    bounds.length &&
    (Math.max(...bounds.map((b) => b.maxX)) -
      Math.min(...bounds.map((b) => b.minX)) >
      EOL_LEVEL_LIMITS.dimension ||
      Math.max(...bounds.map((b) => b.maxY)) -
        Math.min(...bounds.map((b) => b.minY)) >
        EOL_LEVEL_LIMITS.dimension)
  )
    errors.push("Composition exceeds level dimensions.");
  const used = new Set<string>();
  for (const { from, to } of composition.connections) {
    const a = endpoint(template, composition, from),
      b = endpoint(template, composition, to);
    if (
      !a ||
      !b ||
      from.instanceId === to.instanceId ||
      !compatible(template, a.connection, b.connection) ||
      !aligned(a.connection, a.instance, b.connection, b.instance)
    )
      errors.push("Invalid connection.");
    for (const r of [from, to]) {
      const key = JSON.stringify([r.instanceId, r.connectionId]);
      if (used.has(key)) errors.push("Connection already occupied.");
      used.add(key);
    }
  }
  return errors;
}
export function snapSection(
  template: BearTemplate,
  composition: Composition,
  instanceId: string,
  threshold: number,
): Composition {
  const section = connectedSection(composition, instanceId);
  let best: { distance: number; composition: Composition } | undefined;
  for (const moving of composition.instances.filter((i) => section.has(i.id)))
    for (const fixed of composition.instances.filter(
      (i) => !section.has(i.id),
    )) {
      for (const a of getBlock(template, fixed).connections)
        for (const b of getBlock(template, moving).connections) {
          const from = { instanceId: fixed.id, connectionId: a.id },
            to = { instanceId: moving.id, connectionId: b.id };
          if (
            occupied(composition, from) ||
            occupied(composition, to) ||
            !compatible(template, a, b)
          )
            continue;
          const position = attachPosition(a, fixed, b, moving);
          if (!position) continue;
          const delta = sub(position, moving.position),
            distance = length(delta);
          if (distance > threshold || (best && distance >= best.distance))
            continue;
          const candidate = moveSection(composition, instanceId, delta);
          candidate.connections = [
            ...composition.connections,
            a.direction === "input" || b.direction === "output"
              ? { from: to, to: from }
              : { from, to },
          ];
          if (!conflicts(template, candidate).length)
            best = { distance, composition: candidate };
        }
    }
  return best?.composition ?? composition;
}
