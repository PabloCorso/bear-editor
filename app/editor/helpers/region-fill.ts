import type { Polygon, Picture } from "~/editor/elma-types";
import type { FillSpill } from "./fill-spill";
import {
  buildFillPenalty,
  hasIsolatedFillBoundary,
  type FillArea,
} from "./smart-fill";
import {
  generateTextureFill,
  type FillMask,
  type TextureFillResult,
} from "./texture-fill";

export type RegionFillRequest = {
  target: Polygon;
  polygons: Polygon[];
  masks: FillMask[];
  clip: Picture["clip"];
  area?: FillArea;
  protectBoundary: boolean;
  spill: FillSpill;
};

export function generateRegionFill({
  target,
  polygons,
  masks,
  clip,
  area,
  protectBoundary,
  spill,
}: RegionFillRequest): TextureFillResult {
  if (!masks.length)
    return { placements: [], error: "No usable artwork in this LGR." };
  const padding = Math.max(
    ...masks.map((mask) => Math.max(mask.width, mask.height)),
  );
  const penalty = buildFillPenalty(
    target,
    polygons,
    clip,
    padding,
    area,
    spill,
  );
  return generateTextureFill(
    target,
    masks,
    penalty,
    area,
    protectBoundary && hasIsolatedFillBoundary(target, polygons, padding, area),
  );
}
