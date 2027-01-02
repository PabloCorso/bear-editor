import { isColorSpriteName } from "~/components/standard-sprites";
import type { LgrAssets } from "~/components/lgr-assets";
import type { Picture, Position } from "~/editor/elma-types";
import type { PictureSelectionMode } from "~/editor/editor-preference-types";
import { selectionThresholds, uiSelectionHandle } from "~/editor/constants";
import {
  getPictureWorldDimensions,
  getPictureWorldOutlineSegments,
} from "~/editor/render/picture-metrics";

export function resolvePictureAtPosition(
  pictures: Picture[],
  position: Position,
  distance?: number,
): Picture | undefined {
  const atCoordinates = (picture: Picture) =>
    picture.position.x === position.x && picture.position.y === position.y;
  return (
    pictures.find((picture) => picture.position === position) ??
    pictures.find(
      (picture) => picture.distance === distance && atCoordinates(picture),
    ) ??
    pictures.find(atCoordinates)
  );
}

type PictureAsset = Partial<Pick<Picture, "name" | "texture" | "mask">>;

export function usesRectangularPictureBounds(picture: PictureAsset): boolean {
  return Boolean(
    (picture.texture && picture.mask) ||
    (picture.name && isColorSpriteName(picture.name)),
  );
}

/** Special click targets use a fixed screen-space tolerance on both sides of
 * the visible handle, independent of clipping or transparent pixels. */
export function hitsPictureSelectionHandle(
  point: Position,
  position: Position,
  size: { width: number; height: number },
  mode: "border" | "anchor",
  zoom: number,
): boolean {
  const x = point.x - position.x;
  const y = point.y - position.y;
  if (mode === "anchor") {
    const half = (uiSelectionHandle.halfWidthPx + 1) / zoom;
    return Math.abs(x) <= half && Math.abs(y) <= half;
  }
  const tolerance = selectionThresholds.polygonEdge / zoom;

  const { width, height } = size;
  const outsideX = Math.max(0, -x, x - width);
  const outsideY = Math.max(0, -y, y - height);
  const distance =
    outsideX || outsideY
      ? Math.hypot(outsideX, outsideY)
      : Math.min(x, y, width - x, height - y);
  return distance <= tolerance;
}

export function getPictureSelectionSegments(
  picture: PictureAsset & { position: Position },
  assets: LgrAssets | null,
  mode: PictureSelectionMode = "default",
  zoom = 1,
): Position[][] | null {
  if (mode === "default" && !usesRectangularPictureBounds(picture))
    return getPictureWorldOutlineSegments(picture, assets);
  const size = getPictureWorldDimensions(picture, assets);
  if (!size) return null;
  const { x, y } = picture.position;
  const half = uiSelectionHandle.halfWidthPx / zoom;
  const corners =
    mode === "anchor"
      ? [
          { x: x - half, y: y - half },
          { x: x + half, y: y - half },
          { x: x + half, y: y + half },
          { x: x - half, y: y + half },
        ]
      : [
          { x, y },
          { x: x + size.width, y },
          { x: x + size.width, y: y + size.height },
          { x, y: y + size.height },
        ];
  return corners.map((from, index) => [from, corners[(index + 1) % 4]]);
}
