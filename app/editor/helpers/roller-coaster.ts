import { ELMA_PIXELS_PER_WORLD_UNIT } from "~/editor/constants";
import type { Polygon, Position } from "~/editor/elma-types";
import { WHEEL_RADIUS } from "~/editor/play-mode/engine/core/constants";
import { createFramePolygons } from "./frame";
import { createPipePolygon, MAX_PIPE_WIDTH_PX } from "./pipe";

export const DEFAULT_ROLLER_COASTER_WIDTH = 1.15;
export const DEFAULT_ROLLER_COASTER_FRAME_WIDTH_PX = 4;
export const MIN_ROLLER_COASTER_WIDTH = 0.1;
export const ROLLER_COASTER_WIDTH_STEP = 0.01;
export const MAX_ROLLER_COASTER_WIDTH =
  Math.floor(
    (MAX_PIPE_WIDTH_PX / (2 * WHEEL_RADIUS * ELMA_PIXELS_PER_WORLD_UNIT)) * 100,
  ) / 100;

export function createRollerCoasterPolygons(
  points: Position[],
  wheelDiameters: number,
  frameWidthPx: number,
): Polygon[] {
  const pipe = createPipePolygon(points, wheelDiameters * 2 * WHEEL_RADIUS);
  // An outward frame preserves the requested wheel clearance and closed caps.
  return pipe
    ? (createFramePolygons(
        pipe,
        frameWidthPx / ELMA_PIXELS_PER_WORLD_UNIT,
        "outside",
      ) ?? [])
    : [];
}
