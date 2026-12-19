import { standardSprites } from "~/components/standard-sprites";
import type { Picture, Position } from "~/editor/elma-types";
import { defaultTools } from "./default-tools";
import {
  ArtworkPlacementTool,
  type ArtworkPlacementState,
} from "./artwork-placement-tool";

export type TextureToolState = Pick<
  Picture,
  "texture" | "mask" | "distance" | "clip"
> &
  ArtworkPlacementState;
export const defaultTextureState: TextureToolState = {
  ...standardSprites.textures[0],
  mask: standardSprites.textureMasks[0],
};

export class TextureTool extends ArtworkPlacementTool<TextureToolState> {
  readonly meta = defaultTools.texture;
  protected readonly placementAction = "texture.place";

  onActivate() {
    const { toolState, setToolState } = this.getState();
    if (!toolState) setToolState(defaultTextureState);
  }

  protected createPicture(
    toolState: TextureToolState,
    position: Position,
  ): Picture | null {
    if (!toolState.texture) return null;
    const defaults =
      standardSprites.textures.find(
        (texture) => texture.texture === toolState.texture,
      ) ?? defaultTextureState;
    return {
      ...defaults,
      name: "",
      texture: toolState.texture,
      mask: toolState.mask || defaults.mask || standardSprites.textureMasks[0],
      distance: toolState.distance,
      clip: toolState.clip,
      position,
    };
  }
}
