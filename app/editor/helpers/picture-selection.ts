import { isColorSpriteName } from "~/components/standard-sprites";
import type { LgrAssets } from "~/components/lgr-assets";
import type { Picture, Position } from "~/editor/elma-types";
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

export function getPictureSelectionSegments(
  picture: PictureAsset & { position: Position },
  assets: LgrAssets | null,
): Position[][] | null {
  if (!usesRectangularPictureBounds(picture))
    return getPictureWorldOutlineSegments(picture, assets);
  const size = getPictureWorldDimensions(picture, assets);
  if (!size) return null;
  const { x, y } = picture.position;
  const corners = [
    { x, y },
    { x: x + size.width, y },
    { x: x + size.width, y: y + size.height },
    { x, y: y + size.height },
  ];
  return corners.map((from, index) => [from, corners[(index + 1) % 4]]);
}
