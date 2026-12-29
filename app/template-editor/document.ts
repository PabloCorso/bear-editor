import type { EditorLevel, Position } from "~/editor/elma-types";
import { calculateBoundingBox } from "~/editor/helpers/level-helpers";
import type { WorldRect } from "~/editor/render/world-geometry";

export type Point = Position;
export type BlockGeometry = Pick<
  EditorLevel,
  "polygons" | "apples" | "killers" | "flowers" | "pictures"
> & { start?: Point };
export type Condition = { variable: string; equals: string };
export type Connection = {
  id: string;
  type: string;
  direction: "input" | "output" | "both";
  edge: [Point, Point];
  /** Unit outward normal is derived from the perpendicular to the directed edge. */
  outward: 1 | -1;
};
export type ConnectionType = {
  id: string;
  name: string;
  compatibleWith: string[];
};
export type TextPlaceholder = {
  id: string;
  position: Point;
  width: number;
  height: number;
  text: string;
  variable?: string;
  size: number;
  align: "left" | "center" | "right";
};
export type ConditionalGeometry = {
  id: string;
  condition: Condition;
  geometry: BlockGeometry;
};
export type TemplateBlock = {
  id: string;
  name: string;
  position: Point;
  geometry: BlockGeometry;
  boundary?: WorldRect;
  connections: Connection[];
  text: TextPlaceholder[];
  conditional: ConditionalGeometry[];
  condition?: Condition;
  allowMirror: boolean;
  rotations: number[];
};
export type BlockInstance = {
  id: string;
  blockId: string;
  position: Point;
  rotation: number;
  mirrored: boolean;
  values: Record<string, string>;
};
export type Endpoint = { instanceId: string; connectionId: string };
export type BlockConnection = { from: Endpoint; to: Endpoint };
export type Composition = {
  instances: BlockInstance[];
  connections: BlockConnection[];
};
export type GeneratorStep = {
  blockIds: string[];
  values: Record<string, string>;
};
export type GeneratorConfiguration = { seed: number; steps: GeneratorStep[] };
export type BearTemplate = {
  version: 1;
  name: string;
  settings: Pick<EditorLevel, "lgr" | "ground" | "sky">;
  blocks: TemplateBlock[];
  connectionTypes: ConnectionType[];
  variables: Record<string, string>;
  composition: Composition;
  generator: GeneratorConfiguration;
};

export const id = () => crypto.randomUUID();
export const emptyGeometry = (): BlockGeometry => ({
  polygons: [],
  apples: [],
  killers: [],
  flowers: [],
  pictures: [],
});
export const emptyComposition = (): Composition => ({
  instances: [],
  connections: [],
});
export const newTemplate = (): BearTemplate => ({
  version: 1,
  name: "Untitled template",
  settings: { lgr: "default", ground: "ground", sky: "sky" },
  blocks: [],
  connectionTypes: [{ id: "passage", name: "Passage", compatibleWith: [] }],
  variables: {},
  composition: emptyComposition(),
  generator: { seed: 1, steps: [] },
});
export function newBlock(
  name: string,
  position: Point,
  geometry = emptyGeometry(),
): TemplateBlock {
  return {
    id: id(),
    name,
    position,
    geometry,
    connections: [],
    text: [],
    conditional: [],
    allowMirror: true,
    rotations: [0],
  };
}
export function blockBounds(block: TemplateBlock): WorldRect {
  if (block.boundary) return block.boundary;
  const points = [
    ...block.connections.flatMap((c) => c.edge),
    ...block.text.flatMap((t) => [
      t.position,
      { x: t.position.x + t.width, y: t.position.y + t.height },
    ]),
    ...block.geometry.pictures.map((p) => p.position),
    ...block.conditional.flatMap((c) => [
      ...c.geometry.polygons.flatMap((p) => p.vertices),
      ...c.geometry.apples.map((a) => a.position),
      ...c.geometry.killers,
      ...c.geometry.flowers,
      ...c.geometry.pictures.map((p) => p.position),
      ...(c.geometry.start ? [c.geometry.start] : []),
    ]),
  ];
  const bounds = calculateBoundingBox({
    ...block.geometry,
    killers: [...block.geometry.killers, ...points],
  });
  if (!Number.isFinite(bounds.minX))
    return { minX: 0, minY: 0, maxX: 12, maxY: 8 };
  return {
    minX: bounds.minX,
    minY: bounds.minY,
    maxX: Math.max(bounds.maxX, bounds.minX + 1),
    maxY: Math.max(bounds.maxY, bounds.minY + 1),
  };
}
export function blockFromLevel(
  level: EditorLevel,
  position: Point,
  includeStart = true,
): TemplateBlock {
  const { polygons, apples, killers, flowers, pictures, start } =
    structuredClone(level);
  const block = newBlock(level.levelName || "Block", position, {
    polygons,
    apples,
    killers,
    flowers,
    pictures,
    start: includeStart ? start : undefined,
  });
  // Definitions use their own local origin, independent of the authoring layout.
  const bounds = blockBounds(block);
  const local = (p: Point) => ({ x: p.x - bounds.minX, y: p.y - bounds.minY });
  block.geometry = {
    polygons: polygons.map((p) => ({ ...p, vertices: p.vertices.map(local) })),
    apples: apples.map((a) => ({ ...a, position: local(a.position) })),
    killers: killers.map(local),
    flowers: flowers.map(local),
    pictures: pictures.map((p) => ({ ...p, position: local(p.position) })),
    start: includeStart ? local(start) : undefined,
  };
  return block;
}
export function instanceFor(
  block: TemplateBlock,
  position: Point,
): BlockInstance {
  return {
    id: id(),
    blockId: block.id,
    position,
    rotation: block.rotations[0] ?? 0,
    mirrored: false,
    values: {},
  };
}
export function blockLevel(
  template: BearTemplate,
  block: TemplateBlock,
): EditorLevel {
  const b = blockBounds(block);
  return {
    levelName: block.name,
    ...template.settings,
    ...structuredClone(block.geometry),
    start: block.geometry.start ?? { x: b.minX + 2, y: b.maxY - 2 },
  };
}
export function matches(
  condition: Condition | undefined,
  values: Record<string, string>,
) {
  return !condition || values[condition.variable] === condition.equals;
}
