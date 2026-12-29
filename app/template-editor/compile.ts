import polygonClipping, { type MultiPolygon } from "polygon-clipping";
import { Gravity, type EditorLevel, type Polygon } from "~/editor/elma-types";
import {
  correctPolygonPrecision,
  correctPolygonWinding,
  isWorldPointInGroundRegion,
} from "~/editor/helpers/polygon-helpers";
import { validateLevelTopology } from "~/editor/helpers/level-topology";
import { loadTextFont, defaultTextFontId } from "~/editor/helpers/text-fonts";
import {
  createTextPolygons,
  defaultTextOptions,
  getTextLayoutBounds,
} from "~/editor/helpers/text-polygons";
import {
  connectedSection,
  add,
  endpoint,
  midpoint,
  normal,
  scale,
  conflicts,
  getBlock,
  instanceBounds,
  transformPoint,
  transformVector,
} from "./assembly";
import {
  matches,
  type BearTemplate,
  type BlockGeometry,
  type BlockInstance,
  type Composition,
  type Point,
} from "./document";

export function transformGeometry(
  geometry: BlockGeometry,
  instance: BlockInstance,
): BlockGeometry {
  const point = (p: Point) => transformPoint(p, instance);
  const directions = {
    [Gravity.Up]: { x: 0, y: -1 },
    [Gravity.Down]: { x: 0, y: 1 },
    [Gravity.Left]: { x: -1, y: 0 },
    [Gravity.Right]: { x: 1, y: 0 },
  };
  function gravity(value: Gravity): Gravity {
    if (value === Gravity.None) return value;
    const v = transformVector(directions[value], instance);
    return Math.abs(v.x) > Math.abs(v.y)
      ? v.x < 0
        ? Gravity.Left
        : Gravity.Right
      : v.y < 0
        ? Gravity.Up
        : Gravity.Down;
  }
  return {
    polygons: geometry.polygons.map((p) => ({
      ...p,
      vertices: p.vertices.map(point),
    })),
    apples: geometry.apples.map((a) => ({
      ...a,
      position: point(a.position),
      gravity: gravity(a.gravity),
    })),
    killers: geometry.killers.map(point),
    flowers: geometry.flowers.map(point),
    pictures: geometry.pictures.map((p) => ({
      ...p,
      position: point(p.position),
    })),
    start: geometry.start && point(geometry.start),
  };
}

// Elma uses alternating air/ground contours. XOR reconstructs each block's
// enclosed air (including nested islands). Union only connected air regions;
// never union individual ground rings, which would erase interior islands.
function airRegion(polygons: Polygon[]): MultiPolygon {
  const rings = polygons
    .filter((p) => !p.grass)
    .map((p) => [
      [...p.vertices.map(({ x, y }) => [x, y] as [number, number])],
    ]);
  return rings.length ? polygonClipping.xor(rings[0], ...rings.slice(1)) : [];
}
function contours(region: MultiPolygon): Polygon[] {
  return region.flatMap((p) =>
    p.map((r) => ({
      grass: false,
      vertices: r.slice(0, -1).map(([x, y]) => ({ x, y })),
    })),
  );
}
export async function compileLevel(
  template: BearTemplate,
  composition: Composition,
  temporary = false,
): Promise<EditorLevel> {
  if (!composition.instances.length) throw new Error("Add a block first.");
  const errors = conflicts(template, composition);
  if (errors.length) throw new Error(errors.join("\n"));
  const level: EditorLevel = {
    ...template.settings,
    levelName: template.name,
    polygons: [],
    apples: [],
    pictures: [],
    killers: [],
    flowers: [],
    start: { x: 0, y: 0 },
  };
  const regions = new Map<string, MultiPolygon>();
  const sourceContours = new Map<string, Polygon[]>();
  let start: Point | undefined;
  const textPolygons: Polygon[] = [];
  for (const instance of composition.instances) {
    const block = getBlock(template, instance);
    const values = { ...template.variables, ...instance.values };
    const geometry = transformGeometry(block.geometry, instance);
    const additions = block.conditional
      .filter((c) => matches(c.condition, values))
      .map((c) => transformGeometry(c.geometry, instance));
    const parts = [geometry, ...additions];
    const polygons = parts
      .flatMap((g) => g.polygons)
      .map(correctPolygonPrecision);
    const ground = polygons.filter((p) => !p.grass);
    const topology = validateLevelTopology({ polygons: ground });
    if (
      topology.intersectionScanIncomplete ||
      topology.issues.some((i) =>
        [
          "duplicate-vertex",
          "nearby-vertex",
          "polygon-intersection",
          "self-intersection",
        ].includes(i.type),
      )
    ) {
      throw new Error(`${block.name}: invalid polygon topology.`);
    }
    sourceContours.set(instance.id, ground);
    regions.set(instance.id, airRegion(polygons));
    level.polygons.push(...polygons.filter((p) => p.grass));
    for (const g of parts) {
      level.apples.push(...g.apples);
      level.killers.push(...g.killers);
      level.flowers.push(...g.flowers);
      level.pictures.push(...g.pictures);
      if (g.start) {
        if (start && !temporary)
          throw new Error("Composition has more than one start.");
        start ??= g.start;
      }
    }
    for (const t of block.text) {
      const text = t.variable ? (values[t.variable] ?? t.text) : t.text;
      if (!text.trim()) continue;
      const font = await loadTextFont(defaultTextFontId);
      const options = {
        ...defaultTextOptions,
        text,
        size: t.size,
        align: t.align,
        curveDetail: 2,
      };
      const bounds = getTextLayoutBounds(font, options);
      const fit = Math.min(
        1,
        t.width / Math.max(bounds.width, 0.001),
        t.height / Math.max(bounds.height, 0.001),
      );
      options.size *= fit;
      const offset =
        (t.width - bounds.width * fit) *
        (t.align === "center" ? 0.5 : t.align === "right" ? 1 : 0);
      // Text is legible after horizontal mirroring; its box still follows the block.
      const anchor = transformPoint(
        {
          x:
            t.position.x +
            offset +
            (instance.mirrored ? bounds.width * fit : 0),
          y: t.position.y,
        },
        instance,
      );
      const textInstance = { ...instance, position: anchor, mirrored: false };
      textPolygons.push(
        ...createTextPolygons(font, options).map((p) => ({
          ...p,
          vertices: p.vertices.map((v) => transformPoint(v, textInstance)),
        })),
      );
    }
  }
  // Ports mark a real opening: the inward side must be air, outward side
  // ground in the isolated block. Check before joining the capped contours.
  for (const link of composition.connections) {
    for (const ref of [link.from, link.to]) {
      const { instance, connection } = endpoint(template, composition, ref)!;
      const center = transformPoint(midpoint(connection.edge), instance);
      const outward = scale(
        transformVector(normal(connection), instance),
        0.01,
      );
      const ground = sourceContours.get(instance.id)!;
      if (
        isWorldPointInGroundRegion(add(center, scale(outward, -1)), ground) ||
        !isWorldPointInGroundRegion(add(center, outward), ground)
      ) {
        throw new Error(
          `${getBlock(template, instance).name}: connection must open onto the block boundary.`,
        );
      }
    }
  }
  const remaining = new Set(regions.keys());
  while (remaining.size) {
    const section = connectedSection(
      composition,
      remaining.values().next().value!,
    );
    const areas = [...section]
      .map((i) => regions.get(i)!)
      .filter((r) => r.length);
    for (const i of section) remaining.delete(i);
    if (areas.length)
      level.polygons.push(
        ...contours(polygonClipping.union(areas[0], ...areas.slice(1))),
      );
  }
  for (const link of composition.connections) {
    const { instance, connection } = endpoint(
      template,
      composition,
      link.from,
    )!;
    const seam = transformPoint(midpoint(connection.edge), instance);
    if (isWorldPointInGroundRegion(seam, level.polygons))
      throw new Error("Connected opening could not be joined.");
  }
  level.polygons.push(...textPolygons);
  level.polygons = level.polygons.map(correctPolygonPrecision);
  level.polygons = level.polygons.map((p) =>
    p.grass ? p : correctPolygonWinding(p, level.polygons),
  );
  const safePoints = (instance: BlockInstance) => {
    const b = instanceBounds(getBlock(template, instance), instance);
    const result: Point[] = [];
    for (let y = b.maxY - 1.5; y > b.minY + 1; y -= 1)
      for (let x = b.minX + 1.5; x < b.maxX - 1; x += 1) {
        const p = { x, y };
        if (!isWorldPointInGroundRegion(p, level.polygons)) result.push(p);
      }
    return result;
  };
  if (!start) {
    for (const p of safePoints(composition.instances[0])) {
      level.start = p;
      const check = validateLevelTopology(level);
      if (
        !check.issues.some(
          (i) =>
            ["start-head", "start-wheel"].includes(i.type) ||
            (i.type.startsWith("object-") && i.objects.includes(p)),
        )
      ) {
        start = p;
        break;
      }
    }
    if (!start)
      throw new Error("No valid start found. Add a start to the first block.");
  }
  level.start = start;
  if (!level.flowers.length) {
    const flower = safePoints(composition.instances.at(-1)!)
      .reverse()
      .find((p) => Math.hypot(p.x - start!.x, p.y - start!.y) > 2);
    if (!flower)
      throw new Error("No valid flower found. Add a flower to the last block.");
    level.flowers.push(flower);
  }
  const topology = validateLevelTopology(level);
  if (
    topology.intersectionScanIncomplete ||
    topology.checks.some((c) => c.status === "failed")
  ) {
    throw new Error(
      topology.issues
        .map((i) => i.message)
        .slice(0, 8)
        .join("\n") || "Topology validation incomplete.",
    );
  }
  return level;
}
