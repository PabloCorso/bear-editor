import { PictureIcon } from "~/components/sprite-icon";
import { isColorSpriteName } from "~/components/standard-sprites";
import type { useLgrAssets } from "~/components/use-lgr-assets";
import type { Picture } from "~/editor/elma-types";
import { formatMaskTitle, formatSpriteTitle } from "./picture-texture-picker";

export function getPictureFilterLabel(
  picture: Picture,
  texture = Boolean(picture.texture && picture.mask),
) {
  if (texture) {
    return [formatSpriteTitle(picture.texture), formatMaskTitle(picture.mask)]
      .filter(Boolean)
      .join(" · ");
  }
  return isColorSpriteName(picture.name)
    ? picture.name
    : formatSpriteTitle(picture.name);
}

export function PictureFilterPreview({
  picture,
  assets: { lgr, isLoaded },
}: {
  picture: Picture;
  assets: ReturnType<typeof useLgrAssets>;
}) {
  const src = isLoaded
    ? picture.texture
      ? (lgr.getMaskedTexturePreview(picture.texture, picture.mask) ??
        lgr.getSpritePreview(picture.texture))
      : lgr.getSpritePreview(picture.name)
    : undefined;

  return <PictureIcon className="size-5 shrink-0" src={src} />;
}
