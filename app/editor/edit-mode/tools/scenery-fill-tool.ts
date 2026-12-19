import type { LgrAssets } from "~/components/lgr-assets";
import { ELMA_PIXEL_SCALE } from "~/editor/constants";
import type { Picture } from "~/editor/elma-types";
import type { FillPlacement } from "~/editor/helpers/texture-fill";
import { defaultTools } from "./default-tools";
import { defaultPictureState } from "./picture-tool";
import { ArtworkFillTool, type ArtworkFillState } from "./artwork-fill-tool";

export type SceneryFillToolState = Pick<Picture, "name"> & ArtworkFillState;

export abstract class SceneryFillTool extends ArtworkFillTool<SceneryFillToolState> {
  protected get fillAction() {
    return this.meta.id === defaultTools.colorFill.id
      ? ("color.fill" as const)
      : ("picture.fill" as const);
  }

  onActivate() {
    const { toolState, setToolState } = this.getState();
    if (!toolState) {
      setToolState({
        name:
          this.meta.id === defaultTools.pictureFill.id
            ? defaultPictureState.name
            : "",
        distance: defaultPictureState.distance,
        clip: defaultPictureState.clip,
      });
    }
  }

  protected materialKey(settings: SceneryFillToolState) {
    return settings.name;
  }

  protected getMasks(assets: LgrAssets, settings: SceneryFillToolState) {
    if (!settings.name) return "Choose a picture or color.";
    const sprite = assets.getSpritePixels(settings.name);
    if (!sprite) return "This picture is missing from the LGR.";
    if (sprite.width <= 0 || sprite.height <= 0)
      return "This picture has no visible size.";
    const width = sprite.width * ELMA_PIXEL_SCALE;
    const height = sprite.height * ELMA_PIXEL_SCALE;
    return [
      {
        mask: settings.name,
        width,
        height,
        core: { minX: 0, minY: 0, maxX: width, maxY: height },
      },
    ];
  }

  protected createPicture(
    { position }: FillPlacement,
    { name, distance, clip }: SceneryFillToolState,
  ) {
    return { name, texture: "", mask: "", distance, clip, position };
  }
}

export class PictureFillTool extends SceneryFillTool {
  readonly meta = defaultTools.pictureFill;
}

export class ColorFillTool extends SceneryFillTool {
  readonly meta = defaultTools.colorFill;
}
