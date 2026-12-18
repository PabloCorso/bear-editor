import type { Picture } from "./elma-types";

export type PictureLayerVisibility = ReadonlyMap<
  number,
  { hidden: boolean; exceptions: ReadonlySet<string> }
>;

export const hiddenPictureLayer = {
  hidden: true,
  exceptions: new Set<string>(),
};

export function getPictureLayerAssetKey(picture: Picture) {
  return picture.texture && picture.mask
    ? JSON.stringify([picture.texture, picture.mask])
    : JSON.stringify([picture.name]);
}

export function isPictureLayerAssetVisible(
  visibility: PictureLayerVisibility,
  distance: number,
  asset: string,
) {
  const layer = visibility.get(distance);
  return !layer || layer.hidden === layer.exceptions.has(asset);
}

export function isPictureLayerVisible(
  visibility: PictureLayerVisibility,
  picture: Picture,
) {
  const layer = visibility.get(picture.distance);
  return (
    !layer ||
    (layer.exceptions.size
      ? layer.hidden === layer.exceptions.has(getPictureLayerAssetKey(picture))
      : !layer.hidden)
  );
}
