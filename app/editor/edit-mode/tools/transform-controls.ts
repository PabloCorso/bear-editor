import type { Position } from "~/editor/elma-types";
import { uiColors, uiStrokeWidths } from "~/editor/constants";
import type { WorldRenderOverlayItem } from "~/editor/render/world-scene";
import {
  getResizeCursor,
  getRotationCursor,
  getTransformCenter,
  getTransformHandles,
  getSkewHandles,
  rotateTransformPoint,
  transformControls,
  type TransformHandle,
} from "~/editor/helpers/selection-transform";
import { createSelectionHandleOverlay } from "./selection-overlays";
import { getFrameCorners, type TransformFrame } from "./transform-session";

export type TransformTarget = TransformHandle | "rotate" | "move";

export function getTransformCursor(
  frame: TransformFrame,
  target: TransformTarget | null,
  targetPosition: Position,
  targetFrame = frame,
  skewMode?: boolean,
): string | undefined {
  if (target === "rotate") {
    const local = rotateTransformPoint(
      targetPosition,
      getTransformCenter(targetFrame.bounds),
      -targetFrame.angle,
    );
    const { minX, minY, maxX, maxY } = targetFrame.bounds;
    const corners = [
      { x: -1, y: -1, position: { x: minX, y: minY } },
      { x: 1, y: -1, position: { x: maxX, y: minY } },
      { x: -1, y: 1, position: { x: minX, y: maxY } },
      { x: 1, y: 1, position: { x: maxX, y: maxY } },
    ];
    const distance = (corner: (typeof corners)[number]) =>
      Math.hypot(local.x - corner.position.x, local.y - corner.position.y);
    const corner = corners.reduce((nearest, candidate) =>
      distance(candidate) < distance(nearest) ? candidate : nearest,
    );
    // Face along the corner's outward bisector, independent of pointer position.
    return getRotationCursor(corner.x, corner.y, frame.angle);
  }
  if (target === "move") return "move";
  if (!target) return undefined;
  if (skewMode) return target.cursor;
  return getResizeCursor(target.x, target.y, frame.angle);
}

export function getTransformTarget(
  frame: TransformFrame,
  position: Position,
  zoom: number,
  skewMode?: boolean,
): TransformHandle | "rotate" | null {
  const local = skewMode
    ? position
    : rotateTransformPoint(
        position,
        getTransformCenter(frame.bounds),
        -frame.angle,
      );
  const resizeRadius = transformControls.resizeHitRadius / zoom;
  const resizeHandle = getFrameHandles(frame, skewMode)
    .map((handle) => ({
      handle,
      distance: Math.hypot(
        local.x - handle.position.x,
        local.y - handle.position.y,
      ),
    }))
    .filter(({ distance }) => distance <= resizeRadius)
    .sort((a, b) => a.distance - b.distance)[0]?.handle;
  if (resizeHandle) return resizeHandle;
  if (skewMode) return null;

  // Rotation lives just outside each corner; direct handle hits always resize.
  const { minX, minY, maxX, maxY } = frame.bounds;
  const outside =
    local.x < minX || local.x > maxX || local.y < minY || local.y > maxY;
  if (!outside) return null;
  const rotationRadius = transformControls.rotationHitRadius / zoom;
  for (const x of [minX, maxX]) {
    for (const y of [minY, maxY]) {
      const distance = Math.hypot(local.x - x, local.y - y);
      if (distance > resizeRadius && distance <= rotationRadius)
        return "rotate";
    }
  }
  return null;
}

function getFrameHandles(
  frame: TransformFrame,
  skewMode?: boolean,
): TransformHandle[] {
  return skewMode
    ? getSkewHandles(getFrameCorners(frame))
    : getTransformHandles(frame.bounds);
}

export function getTransformOverlays(
  frame: TransformFrame,
  zoom: number,
  hovered: TransformTarget | null,
  skewMode?: boolean,
): WorldRenderOverlayItem[] {
  const bounds = frame.bounds;
  const center = getTransformCenter(bounds);
  const map = (point: Position) =>
    rotateTransformPoint(point, center, frame.angle);
  const framePoints = skewMode
    ? getFrameCorners(frame)
    : [
        { x: bounds.minX, y: bounds.minY },
        { x: bounds.maxX, y: bounds.minY },
        { x: bounds.maxX, y: bounds.maxY },
        { x: bounds.minX, y: bounds.maxY },
      ].map(map);
  const color = uiColors.boundsSelected;
  const width = uiStrokeWidths.boundsSelectedScreen / zoom;
  return [
    {
      type: "polyline",
      points: framePoints,
      closed: true,
      color,
      width,
      layer: "top",
    },
    ...getFrameHandles(frame, skewMode).map((handle) =>
      createSelectionHandleOverlay(
        skewMode ? handle.position : map(handle.position),
        (typeof hovered === "object" &&
        hovered?.x === handle.x &&
        hovered?.y === handle.y
          ? transformControls.hoveredHandleRadius
          : transformControls.handleRadius) / zoom,
        width,
      ),
    ),
  ];
}
