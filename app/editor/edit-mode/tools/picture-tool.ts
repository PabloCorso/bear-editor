import type { Picture, Position } from "~/editor/elma-types";
import { defaultTools, type ToolMeta } from "./default-tools";
import { standardSprites } from "~/components/standard-sprites";
import {
  ArtworkPlacementTool,
  type ArtworkPlacementState,
} from "./artwork-placement-tool";

export type PictureToolState = Pick<Picture, "name" | "distance" | "clip"> &
  ArtworkPlacementState;
export const defaultPictureState: PictureToolState =
  standardSprites.pictures[0];

export class PictureTool extends ArtworkPlacementTool<PictureToolState> {
  readonly meta: ToolMeta = defaultTools.picture;
  protected readonly placementAction = "picture.place";

  onActivate() {
    const { toolState, setToolState } = this.getState();
    if (!toolState) setToolState(defaultPictureState);
  }

  protected createPicture(
    toolState: PictureToolState,
    position: Position,
  ): Picture | null {
    if (!toolState.name) return null;
    const defaults =
      standardSprites.pictures.find((pic) => pic.name === toolState.name) ??
      defaultPictureState;
    return {
      ...defaults,
      name: toolState.name,
      distance: toolState.distance,
      clip: toolState.clip,
      texture: "",
      mask: "",
      position,
    };
  }
}
