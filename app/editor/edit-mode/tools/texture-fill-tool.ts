import type { LgrAssets } from "~/components/lgr-assets";
import { standardSprites } from "~/components/standard-sprites";
import type { Picture } from "~/editor/elma-types";
import {
  createFillMask,
  type FillMask,
  type FillPlacement,
} from "~/editor/helpers/texture-fill";
import { defaultTools } from "./default-tools";
import { defaultTextureState } from "./texture-tool";
import { ArtworkFillTool, type ArtworkFillState } from "./artwork-fill-tool";

export type TextureFillToolState = Pick<Picture, "texture"> & ArtworkFillState;

export class TextureFillTool extends ArtworkFillTool<TextureFillToolState> {
  readonly meta = defaultTools.textureFill;
  protected readonly fillAction = "texture.fill";
  private maskAssets: LgrAssets | null = null;
  private masks: FillMask[] = [];

  onActivate() {
    const { toolState, setToolState } = this.getState();
    if (!toolState) {
      const { texture, distance, clip } = defaultTextureState;
      setToolState({ texture, distance, clip });
    }
  }

  protected materialKey(settings: TextureFillToolState) {
    return settings.texture;
  }

  protected getMasks(assets: LgrAssets, settings: TextureFillToolState) {
    if (!assets.getSprite(settings.texture))
      return "This texture is missing from the LGR.";
    if (this.maskAssets !== assets) {
      this.masks = standardSprites.textureMasks.flatMap((mask) => {
        const sprite = assets.getSpritePixels(mask);
        const result = sprite && createFillMask(mask, sprite);
        return result ? [result] : [];
      });
      this.maskAssets = assets;
    }
    return this.masks;
  }

  protected createPicture(
    placement: FillPlacement,
    { texture, distance, clip }: TextureFillToolState,
  ) {
    return { ...placement, name: "", texture, distance, clip };
  }
}
