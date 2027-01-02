import type { Position } from "../elma-types";
import type { WorldRect } from "../render/world-geometry";
import type { WorldRenderLineOverlay } from "../render/world-scene";

export type AxisLock = { origin: Position; axis: "horizontal" | "vertical" };

export function chooseAxisLock(origin: Position, position: Position): AxisLock {
  return {
    origin,
    axis:
      Math.abs(position.x - origin.x) >= Math.abs(position.y - origin.y)
        ? "horizontal"
        : "vertical",
  };
}

export function constrainToAxis(position: Position, lock: AxisLock): Position {
  return lock.axis === "horizontal"
    ? { x: position.x, y: lock.origin.y }
    : { x: lock.origin.x, y: position.y };
}

// Keep the perpendicular coordinate unchanged even when grid snapping is on.
export function preserveLockedCoordinate(
  snapped: Position,
  unsnapped: Position,
  lock?: AxisLock,
): Position {
  if (!lock) return snapped;
  return lock.axis === "horizontal"
    ? { x: snapped.x, y: unsnapped.y }
    : { x: unsnapped.x, y: snapped.y };
}

export function getAxisLockGuide(
  lock: AxisLock,
  rect: WorldRect,
  zoom: number,
  color: string,
): WorldRenderLineOverlay[] {
  if (!Number.isFinite(zoom) || zoom <= 0) return [];
  const horizontal = lock.axis === "horizontal";
  const start = horizontal ? rect.minX : rect.minY;
  const end = horizontal ? rect.maxX : rect.maxY;
  const point = (n: number) =>
    horizontal ? { x: n, y: lock.origin.y } : { x: lock.origin.x, y: n };
  const dash = Math.max(5 / zoom, (end - start) / 4000);
  const result: WorldRenderLineOverlay[] = [];
  for (let n = start; n < end; n += 2 * dash) {
    result.push({
      type: "line",
      from: point(n),
      to: point(Math.min(n + dash, end)),
      color,
      width: 1 / zoom,
      opacity: 0.6,
      layer: "top",
    });
  }
  return result;
}
