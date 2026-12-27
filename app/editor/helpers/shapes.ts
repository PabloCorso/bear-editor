import { placementAnchors, type PlacementAnchor } from "./placement-anchor";
import type { Apple, Picture, Polygon, Position } from "~/editor/elma-types";

export type BuiltinShape = "ellipse" | "rectangle" | "star" | "arrow";
export type ShapeContent = {
  polygons: Polygon[];
  apples: Apple[];
  killers: Position[];
  flowers: Position[];
  pictures: Picture[];
};
export type CustomShape = ShapeContent & { id: string; name: string };
export const builtinShapes: { id: BuiltinShape; name: string }[] = [
  { id: "ellipse", name: "Ellipse" },
  { id: "rectangle", name: "Rectangle" },
  { id: "star", name: "Star" },
  { id: "arrow", name: "Arrow" },
];
export type ShapeAnchors = Partial<Record<string, PlacementAnchor>>;

export function getShapeAnchor(
  anchors: ShapeAnchors,
  shapeId: string,
): PlacementAnchor {
  return (
    (Object.hasOwn(anchors, shapeId) ? anchors[shapeId] : undefined) ??
    (shapeId !== "ellipse" &&
    builtinShapes.some((shape) => shape.id === shapeId)
      ? "top-left"
      : "center")
  );
}

export function loadShapeAnchors(
  value: unknown,
  customShapes: CustomShape[],
): ShapeAnchors {
  if (!value || typeof value !== "object") return {};
  const ids = new Set(
    [...builtinShapes, ...customShapes].map((shape) => shape.id),
  );
  return Object.fromEntries(
    Object.entries(value).filter(
      ([id, anchor]) =>
        ids.has(id) && placementAnchors.some((entry) => entry.value === anchor),
    ),
  );
}

export const DEFAULT_SHAPE_SIZE = 4;
export const DEFAULT_ELLIPSE_VERTICES = 10;
export const DEFAULT_STAR_POINTS = 5;
export const DEFAULT_STAR_INNER_RADIUS = 50;
export const DEFAULT_ARROW_ASPECT_RATIO = 2;
export const MAX_SHAPE_POINTS = 200;

export function shapeBounds(polygons: Polygon[]) {
  let minX = Infinity,
    minY = Infinity,
    maxX = -Infinity,
    maxY = -Infinity;
  for (const polygon of polygons)
    for (const { x, y } of polygon.vertices) {
      minX = Math.min(minX, x);
      minY = Math.min(minY, y);
      maxX = Math.max(maxX, x);
      maxY = Math.max(maxY, y);
    }
  return { minX, minY, width: maxX - minX, height: maxY - minY };
}

export function shapeContentBounds(content: ShapeContent) {
  let minX = Infinity,
    minY = Infinity,
    maxX = -Infinity,
    maxY = -Infinity;
  const include = ({ x, y }: Position) => {
    minX = Math.min(minX, x);
    minY = Math.min(minY, y);
    maxX = Math.max(maxX, x);
    maxY = Math.max(maxY, y);
  };
  for (const polygon of content.polygons)
    for (const vertex of polygon.vertices) include(vertex);
  for (const apple of content.apples) include(apple.position);
  for (const killer of content.killers) include(killer);
  for (const flower of content.flowers) include(flower);
  for (const picture of content.pictures) include(picture.position);
  return { minX, minY, width: maxX - minX, height: maxY - minY };
}

const MIN_SHAPE_SIZE = 1e-8;

export function isResizableShape(item: ShapeContent) {
  const { width, height } = shapeContentBounds(item);
  return width > MIN_SHAPE_SIZE || height > MIN_SHAPE_SIZE;
}

export function normalizeShape(polygons: Polygon[]): Polygon[] | null {
  if (
    !polygons.length ||
    polygons.some(
      (p) =>
        p.vertices.length < 3 ||
        p.vertices.some((v) => !Number.isFinite(v.x) || !Number.isFinite(v.y)),
    )
  )
    return null;
  const { minX, minY, width, height } = shapeBounds(polygons);
  if (width <= MIN_SHAPE_SIZE || height <= MIN_SHAPE_SIZE) return null;
  // Translate only: keep the original proportions, winding and relative layout.
  return polygons.map((p) => ({
    grass: p.grass,
    vertices: p.vertices.map((v) => ({ x: v.x - minX, y: v.y - minY })),
  }));
}

export function normalizeShapeContent(
  content: ShapeContent,
): ShapeContent | null {
  const bounds = shapeContentBounds(content);
  if (!Number.isFinite(bounds.minX) || !Number.isFinite(bounds.minY))
    return null;
  return transformShapeContent(content, ({ x, y }) => ({
    x: x - bounds.minX,
    y: y - bounds.minY,
  }));
}

export function transformShapeContent(
  content: ShapeContent,
  transform: (position: Position) => Position,
): ShapeContent {
  return {
    polygons: content.polygons.map((polygon) => ({
      grass: polygon.grass,
      vertices: polygon.vertices.map(transform),
    })),
    apples: content.apples.map((apple) => ({
      ...apple,
      position: transform(apple.position),
    })),
    killers: content.killers.map(transform),
    flowers: content.flowers.map(transform),
    pictures: content.pictures.map((picture) => ({
      ...picture,
      position: transform(picture.position),
    })),
  };
}

function isStoredPosition(value: unknown): value is Position {
  return Boolean(
    value &&
    typeof (value as Position).x === "number" &&
    Number.isFinite((value as Position).x) &&
    typeof (value as Position).y === "number" &&
    Number.isFinite((value as Position).y),
  );
}

export function loadCustomShapes(value: unknown): CustomShape[] {
  if (!Array.isArray(value)) return [];
  const ids = new Set<string>();
  return value.flatMap((item) => {
    if (
      !item ||
      typeof item.id !== "string" ||
      builtinShapes.some((s) => s.id === item.id) ||
      ids.has(item.id) ||
      typeof item.name !== "string" ||
      !Array.isArray(item.polygons)
    )
      return [];
    if (
      item.polygons.some(
        (p: Polygon) =>
          !p ||
          typeof p.grass !== "boolean" ||
          !Array.isArray(p.vertices) ||
          p.vertices.some(
            (v) => !v || typeof v.x !== "number" || typeof v.y !== "number",
          ),
      )
    )
      return [];
    const apples = Array.isArray(item.apples) ? item.apples : [];
    const killers = Array.isArray(item.killers) ? item.killers : [];
    const flowers = Array.isArray(item.flowers) ? item.flowers : [];
    const pictures = Array.isArray(item.pictures) ? item.pictures : [];
    if (
      apples.some(
        (apple: Partial<Apple> | null) =>
          !apple ||
          !isStoredPosition(apple.position) ||
          typeof apple.animation !== "number" ||
          typeof apple.gravity !== "number",
      ) ||
      killers.some((killer: unknown) => !isStoredPosition(killer)) ||
      flowers.some((flower: unknown) => !isStoredPosition(flower)) ||
      pictures.some(
        (picture: Partial<Picture> | null) =>
          !picture ||
          !isStoredPosition(picture.position) ||
          typeof picture.name !== "string" ||
          typeof picture.texture !== "string" ||
          typeof picture.mask !== "string" ||
          typeof picture.distance !== "number" ||
          typeof picture.clip !== "number",
      )
    )
      return [];
    const content = normalizeShapeContent({
      polygons: item.polygons,
      apples,
      killers,
      flowers,
      pictures,
    });
    if (!content) return [];
    ids.add(item.id);
    return [
      {
        id: item.id,
        name: item.name.trim().slice(0, 80) || "Shape",
        ...content,
      },
    ];
  });
}

export function getCompleteSelectedPolygons(
  selection:
    | {
        selectedVertices: { polygon: Polygon; vertex: Position }[];
        selectedObjects: Position[];
        selectedPictures: Position[];
      }
    | undefined,
  polygons: Polygon[],
): Polygon[] {
  if (!selection || !selection.selectedVertices.length) return [];
  const selected = new Set(selection.selectedVertices.map((s) => s.vertex));
  const candidates = polygons.filter((p) =>
    p.vertices.some((v) => selected.has(v)),
  );
  return candidates.every((p) => p.vertices.every((v) => selected.has(v)))
    ? candidates
    : [];
}

function dragBounds(
  start: Position,
  end: Position,
  anchor?: PlacementAnchor,
  aspectRatio?: number,
) {
  let dx = end.x - start.x,
    dy = end.y - start.y;
  if (aspectRatio) {
    const height = Math.max(Math.abs(dy), Math.abs(dx) / aspectRatio);
    dx = (dx < 0 ? -1 : 1) * height * aspectRatio;
    dy = (dy < 0 ? -1 : 1) * height;
  }
  // A corner drag follows the pointer in any quadrant; the center stays fixed.
  const centered = anchor === "center";
  return {
    left: start.x + (centered ? -Math.abs(dx) : Math.min(0, dx)),
    top: start.y + (centered ? -Math.abs(dy) : Math.min(0, dy)),
    width: Math.abs(dx) * (centered ? 2 : 1),
    height: Math.abs(dy) * (centered ? 2 : 1),
  };
}

export function resizeShapeContent({
  shape,
  start,
  end,
  constrain,
  anchor,
}: {
  shape: ShapeContent;
  start: Position;
  end: Position;
  constrain: boolean;
  anchor: PlacementAnchor;
}): ShapeContent | null {
  const bounds = shapeContentBounds(shape);
  const resizeX = bounds.width > MIN_SHAPE_SIZE;
  const resizeY = bounds.height > MIN_SHAPE_SIZE;
  const { left, top, width, height } = dragBounds(
    start,
    end,
    anchor,
    constrain && resizeX && resizeY ? bounds.width / bounds.height : undefined,
  );
  if (
    (!resizeX && !resizeY) ||
    (resizeX && width <= MIN_SHAPE_SIZE) ||
    (resizeY && height <= MIN_SHAPE_SIZE)
  )
    return null;

  // Artwork and objects have fixed sprite sizes in level files. Resize their
  // positions with the polygons, keeping the rest of their properties intact.
  return transformShapeContent(shape, (point) => ({
    x: resizeX
      ? left + ((point.x - bounds.minX) / bounds.width) * width
      : start.x,
    y: resizeY
      ? top + ((point.y - bounds.minY) / bounds.height) * height
      : start.y,
  }));
}

export function createShapePolygons({
  shape,
  start,
  end,
  constrain = false,
  anchor,
  ellipseVertices = DEFAULT_ELLIPSE_VERTICES,
  starPoints = DEFAULT_STAR_POINTS,
  starInnerRadius = DEFAULT_STAR_INNER_RADIUS,
}: {
  shape: BuiltinShape;
  start: Position;
  end: Position;
  constrain?: boolean;
  anchor?: PlacementAnchor;
  ellipseVertices?: number;
  starPoints?: number;
  starInnerRadius?: number;
}): Polygon[] {
  const { left, top, width, height } = dragBounds(
    start,
    end,
    anchor,
    constrain
      ? shape === "arrow"
        ? DEFAULT_ARROW_ASPECT_RATIO
        : 1
      : undefined,
  );
  if (width <= MIN_SHAPE_SIZE || height <= MIN_SHAPE_SIZE) return [];
  if (shape === "rectangle")
    return [
      {
        grass: false,
        vertices: [
          { x: left, y: top },
          { x: left + width, y: top },
          { x: left + width, y: top + height },
          { x: left, y: top + height },
        ],
      },
    ];
  if (shape === "arrow")
    return [
      {
        grass: false,
        vertices: [
          { x: 0, y: 1 / 3 },
          { x: 0.6, y: 1 / 3 },
          { x: 0.6, y: 0 },
          { x: 1, y: 0.5 },
          { x: 0.6, y: 1 },
          { x: 0.6, y: 2 / 3 },
          { x: 0, y: 2 / 3 },
        ].map(({ x, y }) => ({ x: left + x * width, y: top + y * height })),
      },
    ];
  const points = Math.max(
    3,
    Math.min(
      MAX_SHAPE_POINTS,
      Math.round(shape === "star" ? starPoints : ellipseVertices),
    ),
  );
  const count = shape === "star" ? points * 2 : points;
  const inner = Math.max(1, Math.min(99, starInnerRadius)) / 100;
  return [
    {
      grass: false,
      vertices: Array.from({ length: count }, (_, i) => {
        const angle = -Math.PI / 2 + (i * Math.PI * 2) / count;
        const radius = shape === "star" && i % 2 ? inner : 1;
        return {
          x: left + width / 2 + ((Math.cos(angle) * width) / 2) * radius,
          y: top + height / 2 + ((Math.sin(angle) * height) / 2) * radius,
        };
      }),
    },
  ];
}
