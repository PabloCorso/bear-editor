import type { EditorState } from "./editor-state";

export type VertexEdgeClickBehavior = "default" | "internal";

export type MouseWheelBehavior = "zoom" | "pan";

export type CameraNavigation = {
  mouseWheel: MouseWheelBehavior;
  wheelZoomSpeed: number;
};

export const MIN_WHEEL_ZOOM_SPEED = 0.5;
export const MAX_WHEEL_ZOOM_SPEED = 4;

export const defaultCameraNavigation: CameraNavigation = {
  mouseWheel: "zoom",
  wheelZoomSpeed: 2,
};

export type PictureSelectionMode = "default" | "border" | "anchor";

export type EditorPreferences = Pick<
  EditorState,
  | "defaultLevelTitle"
  | "checkTopologyOnSave"
  | "customShapes"
  | "shapeAnchors"
  | "animateSprites"
  | "isUIVisible"
  | "levelVisibility"
  | "playModeZoom"
  | "playSettings"
  | "vertexEdgeClickBehavior"
  | "pictureSelectionMode"
  | "experimentalPolygonTools"
  | "autoGrassOptions"
  | "artworkAnchor"
  | "fillSpill"
  | "grid"
  | "cameraNavigation"
> & {
  fadeLockedLayers: boolean;
};
