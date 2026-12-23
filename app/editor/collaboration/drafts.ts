import { SelectionVisibility } from "../edit-mode/tools/selection-visibility";
import type { VertexToolState } from "../edit-mode/tools/vertex-tool";
import {
  layerKindVisible,
  layerPictureVisible,
  type LayerControls,
  type LayerKind,
} from "../layer-controls";
import { compareEditorDrawItems } from "../render/picture-layering";
import type { EditorHistoryContent, EditorState } from "../editor-state";
import { Clip, Gravity, type Position } from "../elma-types";
import type {
  EditorWorldDrawItem,
  EditorWorldScene,
} from "../edit-mode/scene/editor-scene";
import { DEFAULT_OBJECT_RENDER_DISTANCE } from "../render/render-constants";
import type { WorldRect } from "../render/world-geometry";
import type { WorldRenderOverlayItem } from "../render/world-scene";
import { captureMoves, readMove, type RoomMove } from "./room-moves";

// Leave space in the Worker's 1 KiB awareness frame for the profile,
// camera, cursor and Yjs protocol fields.
const maxDraftBytes = 512;
const maxEntries = 24;
const maxPathPoints = 24;
const coordinateScale = 1000;
const encoder = new TextEncoder();

type DraftEntry = [kind: string, ...data: (number | string)[]];
export type DraftPayload = DraftEntry[];
type PolygonLayer = Extract<LayerKind, "groundVertices" | "grassVertices">;
type DraftPath = {
  points: Position[];
  closed: boolean;
  layer?: PolygonLayer;
};
export type RemoteDraft = {
  paths: DraftPath[];
  items: EditorWorldDrawItem[];
  moves: RoomMove[];
};

export function captureDraft(
  state: EditorState,
  viewportRect: WorldRect,
  before?: EditorHistoryContent,
): DraftPayload | undefined {
  const tool = state.actions.getActiveTool();
  if (!tool) return;
  const draft = tool.getDrafts?.();
  const entries: DraftPayload = [];
  let bytes = 2;
  const add = (...batch: DraftEntry[]) => {
    const size = batch.reduce(
      (sum, entry) => sum + encoder.encode(JSON.stringify(entry)).length + 1,
      0,
    );
    if (
      entries.length + batch.length > maxEntries ||
      bytes + size > maxDraftBytes
    )
      return false;
    entries.push(...batch);
    bytes += size;
    return true;
  };
  if (state.activeToolId === "select" && before) {
    for (const move of captureMoves(before, state)) add(move);
    return entries.length ? entries : undefined;
  }
  const coords = (point: Position) => [
    Math.round(point.x * coordinateScale),
    Math.round(point.y * coordinateScale),
  ];
  const addPath = ({ points, closed, layer }: DraftPath) => {
    const minimum = closed ? 3 : Math.min(2, points.length);
    if (!minimum || points.length < minimum) return;
    let count = Math.min(points.length, maxPathPoints);
    while (count >= minimum) {
      const sampled = Array.from({ length: count }, (_, index) => {
        const source = closed
          ? Math.floor((index * points.length) / count)
          : count === 1
            ? 0
            : Math.round((index * (points.length - 1)) / (count - 1));
        return coords(points[source]);
      });
      const entry: DraftEntry = [closed ? "c" : "l", ...sampled.flat()];
      // Older clients ignore the optional marker and still read the path.
      if (layer ? add(["layer", layer], entry) : add(entry)) return;
      if (count === minimum) return;
      count = Math.max(minimum, Math.floor(count / 2));
    }
  };

  if (draft?.start) add(["s", ...coords(draft.start)]);
  for (const picture of draft?.pictures ?? []) {
    if (
      !add([
        "p",
        ...coords(picture.position),
        picture.name,
        picture.texture,
        picture.mask,
        picture.clip,
        picture.distance,
      ])
    )
      break;
  }
  for (const apple of draft?.apples ?? []) {
    if (!add(["a", ...coords(apple.position), apple.animation, apple.gravity]))
      break;
  }
  for (const killer of draft?.killers ?? []) {
    if (!add(["k", ...coords(killer)])) break;
  }
  for (const flower of draft?.flowers ?? []) {
    if (!add(["f", ...coords(flower)])) break;
  }
  const committed = draft?.replacementPolygons
    ? new Set(state.polygons)
    : undefined;
  const polygons =
    draft?.replacementPolygons?.filter((polygon) => !committed?.has(polygon)) ??
    draft?.polygons ??
    [];
  for (const polygon of polygons) {
    if (entries.length >= maxEntries || bytes + 16 > maxDraftBytes) break;
    addPath({
      points: polygon.vertices,
      closed: true,
      layer: polygon.grass ? "grassVertices" : "groundVertices",
    });
  }

  // Some gestures, including the first vertex of a polygon, only draw guides.
  // Selection outlines belong to the local editor except during a gesture.
  if (
    !polygons.length &&
    (state.mouseOnCanvas || tool.isInteracting?.()) &&
    (state.activeToolId !== "select" || tool.isInteracting?.())
  ) {
    const overlays = tool.getWorldOverlays?.({ viewportRect }) ?? [];
    // Area-selection overlays are last in the editor's drawing order.
    if (state.activeToolId === "select") overlays.reverse();
    for (const overlay of overlays) {
      if (entries.length >= maxEntries || bytes + 16 > maxDraftBytes) break;
      const path = overlayPath(overlay);
      if (path) {
        const vertex = state.actions.getToolState<VertexToolState>("vertex");
        const layer =
          state.activeToolId === "vertex" &&
          vertex?.drawingPolygon.vertices.length
            ? vertex.drawingPolygon.grass
              ? "grassVertices"
              : "groundVertices"
            : ["union", "subtract", "intersect", "exclude", "text"].includes(
                  state.activeToolId,
                )
              ? "groundVertices"
              : undefined;
        addPath({ ...path, layer });
      }
    }
  }

  return entries.length ? entries : undefined;
}

function overlayPath(overlay: WorldRenderOverlayItem): DraftPath | undefined {
  switch (overlay.type) {
    case "line":
      return { points: [overlay.from, overlay.to], closed: false };
    case "polyline":
      return { points: overlay.points, closed: !!overlay.closed };
    case "rect": {
      if (overlay.fillColor) return;
      const { x, y } = overlay.position;
      const right = x + overlay.width;
      const bottom = y + overlay.height;
      return {
        points: [
          { x, y },
          { x: right, y },
          { x: right, y: bottom },
          { x, y: bottom },
        ],
        closed: true,
      };
    }
  }
}

function decodePoint(x: unknown, y: unknown): Position | undefined {
  if (
    typeof x === "number" &&
    typeof y === "number" &&
    Number.isInteger(x) &&
    Number.isInteger(y) &&
    Math.abs(x) < 1e9 * coordinateScale &&
    Math.abs(y) < 1e9 * coordinateScale
  )
    return { x: x / coordinateScale, y: y / coordinateScale };
}

function isAssetName(value: unknown): value is string {
  return typeof value === "string" && value.length <= maxDraftBytes;
}

export function readDraft(value: unknown): RemoteDraft | undefined {
  if (!Array.isArray(value) || value.length > maxEntries) return;
  const draft: RemoteDraft = { paths: [], items: [], moves: [] };
  let nextPathLayer: PolygonLayer | undefined;
  for (const entry of value) {
    const layer = nextPathLayer;
    nextPathLayer = undefined;
    if (
      Array.isArray(entry) &&
      entry[0] === "layer" &&
      entry.length === 2 &&
      (entry[1] === "groundVertices" || entry[1] === "grassVertices")
    ) {
      nextPathLayer = entry[1];
      continue;
    }
    if (
      Array.isArray(entry) &&
      (entry[0] === "m" || entry[0] === "g" || entry[0] === "v")
    ) {
      const move = readMove(entry);
      if (move) draft.moves.push(move);
      continue;
    }
    if (
      !Array.isArray(entry) ||
      entry.length < 3 ||
      entry.length > maxPathPoints * 2 + 1
    )
      continue;
    const [kind, x, y, ...options]: unknown[] = entry;
    const position = decodePoint(x, y);
    if (!position) continue;

    if (kind === "l" || kind === "c") {
      if (options.length % 2 || options.length > (maxPathPoints - 1) * 2)
        continue;
      const points = [position];
      for (let i = 0; i < options.length; i += 2) {
        const point = decodePoint(options[i], options[i + 1]);
        if (!point) break;
        points.push(point);
      }
      if (
        points.length === 1 + options.length / 2 &&
        (kind === "l" || points.length >= 3)
      )
        draft.paths.push({
          points,
          closed: kind === "c",
          ...(layer && { layer }),
        });
      continue;
    }

    const appearance = {
      position,
      clip: Clip.Unclipped,
      distance: DEFAULT_OBJECT_RENDER_DISTANCE,
      layerFade: 0.5,
    };
    if (kind === "s" && !options.length) {
      draft.items.push({ ...appearance, type: "start" });
    } else if ((kind === "k" || kind === "f") && !options.length) {
      const objectKind = kind === "k" ? "killer" : "flower";
      draft.items.push({ ...appearance, type: "object", objectKind });
    } else if (kind === "a" && options.length === 2) {
      const [animation, gravity] = options;
      if (
        typeof animation === "number" &&
        Number.isInteger(animation) &&
        animation >= 1 &&
        animation <= 9 &&
        typeof gravity === "number" &&
        Number.isInteger(gravity) &&
        gravity >= Gravity.None &&
        gravity <= Gravity.Right
      )
        draft.items.push({
          ...appearance,
          type: "object",
          objectKind: "apple",
          animation,
          gravity,
        });
    } else if (kind === "p" && options.length === 5) {
      const [name, texture, mask, clip, distance] = options;
      if (
        isAssetName(name) &&
        isAssetName(texture) &&
        isAssetName(mask) &&
        (clip === Clip.Unclipped ||
          clip === Clip.Ground ||
          clip === Clip.Sky) &&
        typeof distance === "number" &&
        Number.isFinite(distance)
      )
        draft.items.push({
          ...appearance,
          type: "picture",
          name: name || undefined,
          texture: texture || undefined,
          mask: mask || undefined,
          clip,
          distance,
        });
    }
  }
  return draft.paths.length || draft.items.length || draft.moves.length
    ? draft
    : undefined;
}

function remoteItemVisible(controls: LayerControls, item: EditorWorldDrawItem) {
  switch (item.type) {
    case "picture":
      return layerPictureVisible(controls, item);
    case "start":
    case "bike":
      return layerKindVisible(controls, "start");
    case "object":
      return layerKindVisible(
        controls,
        item.objectKind === "apple"
          ? "apples"
          : item.objectKind === "killer"
            ? "killers"
            : "flowers",
      );
  }
}

export function addRemoteDrafts(scene: EditorWorldScene, state: EditorState) {
  const room = state.collaboration;
  if (room?.status !== "active" || state.isPlayMode) return;
  const overlays = (scene.overlays ??= []);
  const access = new SelectionVisibility(state);
  const remotePictures: EditorWorldDrawItem[] = [];
  let addedItems = false;
  for (const { color, draft } of room.participants) {
    if (!draft) continue;
    for (const item of draft.items) {
      if (!remoteItemVisible(state.layerControls, item)) continue;
      if (item.type === "picture") remotePictures.push(item);
      else
        scene.drawItems.push(item.type === "start" ? { ...item, color } : item);
      addedItems = true;
    }
    for (const { points, closed, layer } of draft.paths) {
      if (layer && !access.polygonKindVisible(layer === "grassVertices"))
        continue;
      overlays.push(
        points.length === 1
          ? {
              type: "circle",
              center: points[0],
              radius: 3 / state.zoom,
              fillColor: color,
              opacity: 0.8,
            }
          : {
              type: "polyline",
              points,
              closed,
              color,
              width: 2 / state.zoom,
              opacity: 0.8,
            },
      );
    }
  }
  if (addedItems) {
    // New pictures go behind existing pictures of the same distance and clip.
    scene.drawItems.unshift(...remotePictures.reverse());
    scene.drawItems.sort(compareEditorDrawItems);
  }
}
