import type { LegacyScanlineRect } from "../helpers/legacy-scanline";
import type { ReferenceImage } from "../reference-images";
import type { BikeCoords } from "~/editor/kuski-geometry";
import type { Gravity } from "~/editor/elma-types";
import type { WorldRect } from "~/editor/render/world-geometry";
import type { PictureSelectionMode } from "~/editor/editor-preference-types";

export type WorldPoint = {
  x: number;
  y: number;
};

export type WorldRenderVisibility = {
  useGroundSkyTextures: boolean;
  useGrassTextures: boolean;
  zoomTextures: boolean;
  showObjectAnimations: boolean;
  showObjects: boolean;
  showPictures: boolean;
  showTextures: boolean;
  showPolygons: boolean;
  showGroundFill?: boolean;
  groundOpacity?: number;
  showGrassFill?: boolean;
  showGroundBounds: boolean;
  showGrassBounds: boolean;
};

export type WorldRenderViewport = {
  width: number;
  height: number;
  center: WorldPoint;
  rect: WorldRect;
  zoom: number;
};

export type WorldRenderPolygonItem = {
  vertices: WorldPoint[];
  isGrass: boolean;
  grassEdgeIndices: number[];
  grassDepth?: number;
  opacity?: number;
  layerFade?: number;
};

export type WorldRenderPictureItem = {
  type: "picture";
  name?: string;
  texture?: string;
  mask?: string;
  position: WorldPoint;
  distance: number;
  clip: number;
  opacity?: number;
  layerFade?: number;
  showBounds?: boolean;
  boundsLineWidth?: number;
  boundsColor?: string;
  boundsOpacity?: number;
  selectionMode?: PictureSelectionMode;
  cacheKey?: object;
};

export type WorldRenderObjectItem = {
  type: "object";
  objectKind: "apple" | "flower" | "killer" | "food" | "exit";
  position: WorldPoint;
  distance: number;
  clip: number;
  animation?: number;
  gravity?: Gravity;
  opacity?: number;
  layerFade?: number;
  showBounds?: boolean;
  boundsLineWidth?: number;
  boundsColor?: string;
  boundsOpacity?: number;
};

export type WorldRenderStartItem = {
  type: "start";
  color?: string;
  position: WorldPoint;
  distance: number;
  clip: number;
  opacity?: number;
  layerFade?: number;
  showBounds?: boolean;
  boundsLineWidth?: number;
  boundsColor?: string;
  boundsOpacity?: number;
};

export type WorldRenderBikeItem = {
  type: "bike";
  outlineColor?: string;
  color?: string;
  opacity?: number;
  layerFade?: number;
  forceVisible?: boolean;
  showBounds?: boolean;
  boundsLineWidth?: number;
  boundsColor?: string;
  boundsOpacity?: number;
  distance: number;
  start: WorldPoint;
  coords: BikeCoords;
  fallback: {
    bike: WorldPoint;
    leftWheel: WorldPoint;
    rightWheel: WorldPoint;
    head: WorldPoint;
    flipped: boolean;
    rotation: number;
  };
};

export type WorldRenderLineOverlay = {
  type: "line";
  from: WorldPoint;
  to: WorldPoint;
  color: string;
  width: number;
  opacity?: number;
  layer?: "default" | "top";
};

export type WorldRenderPolylineOverlay = {
  type: "polyline";
  points: WorldPoint[];
  closed?: boolean;
  color: string;
  width: number;
  opacity?: number;
  layer?: "default" | "top";
};

export type WorldRenderRectOverlay = {
  type: "rect";
  position: WorldPoint;
  width: number;
  height: number;
  cornerRadius?: number;
  fillColor?: string;
  strokeColor?: string;
  lineWidth?: number;
  opacity?: number;
  layer?: "default" | "top";
};

export type WorldRenderCircleOverlay = {
  type: "circle";
  center: WorldPoint;
  radius: number;
  fillColor?: string;
  strokeColor?: string;
  lineWidth?: number;
  opacity?: number;
  layer?: "default" | "top";
};

export type WorldRenderOverlayItem =
  | WorldRenderLineOverlay
  | WorldRenderPolylineOverlay
  | WorldRenderRectOverlay
  | WorldRenderCircleOverlay;

export type WorldRenderDrawItem =
  | WorldRenderPictureItem
  | WorldRenderObjectItem
  | WorldRenderStartItem
  | WorldRenderBikeItem;

export type WorldRenderScene = {
  referenceImages?: ReferenceImage[];
  clearColor: string;
  ground: string;
  sky: string;
  animateSprites: boolean;
  viewport: WorldRenderViewport;
  visibility: WorldRenderVisibility;
  polygons: WorldRenderPolygonItem[];
  legacyScanlines?: LegacyScanlineRect[];
  drawItems: WorldRenderDrawItem[];
  overlays?: WorldRenderOverlayItem[];
  backgroundOverlays?: WorldRenderOverlayItem[];
};
