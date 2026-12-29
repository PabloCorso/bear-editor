import type { BearTemplate } from "./document";
import { endpoint } from "./assembly";

// Keep JSON parsing at the document boundary. A malformed import must not enter
// the editor or replace the open template.
type JsonObject = Record<string, unknown>;
const object = (v: unknown): v is JsonObject =>
  !!v && typeof v === "object" && !Array.isArray(v);
const string = (v: unknown): v is string => typeof v === "string";
const number = (v: unknown): v is number =>
  typeof v === "number" && Number.isFinite(v);
const point = (v: unknown) => object(v) && number(v.x) && number(v.y);
const array = (v: unknown, check: (v: unknown) => boolean) =>
  Array.isArray(v) && v.every(check);
const values = (v: unknown) => object(v) && Object.values(v).every(string);
const condition = (v: unknown) =>
  object(v) && string(v.variable) && string(v.equals);
const polygon = (v: unknown) =>
  object(v) &&
  typeof v.grass === "boolean" &&
  Array.isArray(v.vertices) &&
  v.vertices.length >= 3 &&
  v.vertices.every(point);
const geometry = (v: unknown) =>
  object(v) &&
  array(v.polygons, polygon) &&
  array(
    v.apples,
    (a) =>
      object(a) &&
      point(a.position) &&
      number(a.animation) &&
      Number.isInteger(a.animation) &&
      a.animation >= 1 &&
      a.animation <= 9 &&
      number(a.gravity) &&
      Number.isInteger(a.gravity) &&
      a.gravity >= 0 &&
      a.gravity <= 4,
  ) &&
  array(v.killers, point) &&
  array(v.flowers, point) &&
  array(
    v.pictures,
    (p) =>
      object(p) &&
      point(p.position) &&
      string(p.name) &&
      string(p.texture) &&
      string(p.mask) &&
      number(p.distance) &&
      number(p.clip) &&
      [0, 1, 2].includes(p.clip),
  ) &&
  (v.start === undefined || point(v.start));
const rect = (v: unknown) =>
  object(v) &&
  number(v.minX) &&
  number(v.maxX) &&
  number(v.minY) &&
  number(v.maxY) &&
  v.maxX > v.minX &&
  v.maxY > v.minY;
const connection = (v: unknown) =>
  object(v) &&
  string(v.id) &&
  string(v.type) &&
  ["input", "output", "both"].includes(String(v.direction)) &&
  Array.isArray(v.edge) &&
  v.edge.length === 2 &&
  v.edge.every(point) &&
  [1, -1].includes(Number(v.outward)) &&
  typeof v.outward === "number";
const text = (v: unknown) =>
  object(v) &&
  string(v.id) &&
  point(v.position) &&
  number(v.width) &&
  v.width > 0 &&
  number(v.height) &&
  v.height > 0 &&
  number(v.size) &&
  v.size > 0 &&
  string(v.text) &&
  (v.variable === undefined || string(v.variable)) &&
  ["left", "right", "center"].includes(String(v.align));
const block = (v: unknown) =>
  object(v) &&
  string(v.id) &&
  string(v.name) &&
  point(v.position) &&
  geometry(v.geometry) &&
  (v.boundary === undefined || rect(v.boundary)) &&
  array(v.connections, connection) &&
  array(v.text, text) &&
  array(
    v.conditional,
    (c) =>
      object(c) &&
      string(c.id) &&
      condition(c.condition) &&
      geometry(c.geometry),
  ) &&
  (v.condition === undefined || condition(v.condition)) &&
  typeof v.allowMirror === "boolean" &&
  array(v.rotations, (r) => number(r) && [0, 90, 180, 270].includes(r)) &&
  (v.rotations as unknown[]).length > 0;
const instance = (v: unknown) =>
  object(v) &&
  string(v.id) &&
  string(v.blockId) &&
  point(v.position) &&
  number(v.rotation) &&
  typeof v.mirrored === "boolean" &&
  values(v.values);
const ref = (v: unknown) =>
  object(v) && string(v.instanceId) && string(v.connectionId);
const unique = (items: { id: string }[]) =>
  new Set(items.map((i) => i.id)).size === items.length;
export function parseTemplate(source: string): BearTemplate {
  const v: unknown = JSON.parse(source);
  if (
    !object(v) ||
    v.version !== 1 ||
    !string(v.name) ||
    !object(v.settings) ||
    !string(v.settings.lgr) ||
    !string(v.settings.ground) ||
    !string(v.settings.sky) ||
    !array(v.blocks, block) ||
    !array(
      v.connectionTypes,
      (t) =>
        object(t) &&
        string(t.id) &&
        string(t.name) &&
        array(t.compatibleWith, string),
    ) ||
    !values(v.variables) ||
    !object(v.composition) ||
    !array(v.composition.instances, instance) ||
    !array(
      v.composition.connections,
      (c) => object(c) && ref(c.from) && ref(c.to),
    ) ||
    !object(v.generator) ||
    !number(v.generator.seed) ||
    !array(
      v.generator.steps,
      (s) => object(s) && array(s.blockIds, string) && values(s.values),
    )
  )
    throw new Error("Invalid or unsupported Bear Template.");
  const d = v as unknown as BearTemplate;
  const types = new Set(d.connectionTypes.map((t) => t.id));
  const blocks = new Set(d.blocks.map((b) => b.id));
  if (
    !unique(d.blocks) ||
    !unique(d.connectionTypes) ||
    !unique(d.composition.instances) ||
    d.blocks.some(
      (b) =>
        !unique(b.connections) ||
        !unique(b.text) ||
        !unique(b.conditional) ||
        b.connections.some(
          (c) =>
            !types.has(c.type) ||
            (c.edge[0].x === c.edge[1].x && c.edge[0].y === c.edge[1].y),
        ),
    ) ||
    d.connectionTypes.some((t) =>
      t.compatibleWith.some((id) => !types.has(id)),
    ) ||
    d.composition.instances.some(
      (i) => !blocks.has(i.blockId) || ![0, 90, 180, 270].includes(i.rotation),
    ) ||
    d.composition.connections.some(
      (c) =>
        !endpoint(d, d.composition, c.from) ||
        !endpoint(d, d.composition, c.to),
    ) ||
    d.generator.steps.some((s) => s.blockIds.some((id) => !blocks.has(id)))
  )
    throw new Error("Invalid template references or transformations.");
  return d;
}
export async function openTemplate(file: File) {
  if (
    !file.name.toLowerCase().endsWith(".bear") ||
    file.size > 20 * 1024 * 1024
  )
    throw new Error("Choose a .bear file up to 20 MB.");
  return parseTemplate(await file.text());
}
export function downloadTemplate(template: BearTemplate) {
  const url = URL.createObjectURL(
    new Blob([JSON.stringify(template, null, 2)], { type: "application/json" }),
  );
  const a = document.createElement("a");
  a.href = url;
  a.download = `${template.name.replace(/[\\/:*?"<>|]/g, "_") || "template"}.bear`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
