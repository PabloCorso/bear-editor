import { Clip } from "~/editor/elma-types";
import type { WorldRenderDrawItem } from "./world-scene";

type PictureLayer = { distance: number; clip: number };

const GRASS_DISTANCE = 600;

export function comparePictureLayers(a: PictureLayer, b: PictureLayer) {
  return a.distance - b.distance || clippingPriority(b) - clippingPriority(a);
}

export function isBehindGrass(item: { distance: number; clip?: number }) {
  return (
    item.distance > GRASS_DISTANCE ||
    (item.distance === GRASS_DISTANCE && item.clip !== Clip.Ground)
  );
}

export function compareEditorDrawItems(
  a: WorldRenderDrawItem,
  b: WorldRenderDrawItem,
) {
  return b.distance - a.distance || editorLayer(a) - editorLayer(b);
}

function editorLayer(item: WorldRenderDrawItem) {
  if (item.type !== "picture") return 3;
  if (item.draft) return 2;
  return clippingPriority(item);
}

function clippingPriority(item: PictureLayer) {
  return Number(item.clip !== Clip.Unclipped);
}
