import { Button } from "~/components/ui/button";
import type { Picture } from "~/editor/elma-types";
import {
  SegmentedControl,
  SegmentedControlItem,
} from "~/components/ui/segmented-control";
import {
  useEditorActions,
  useEditorToolState,
} from "~/editor/use-editor-store";
import {
  artworkModes,
  type ArtworkMode,
  type ArtworkPlacementState,
} from "../tools/artwork-placement-tool";

export function ArtworkModeButtons({ toolId }: { toolId: string }) {
  const placement = useEditorToolState<
    ArtworkPlacementState &
      Partial<Pick<Picture, "name" | "texture" | "distance" | "clip">>
  >(toolId);
  const { setToolState, activateTool } = useEditorActions();
  const fillId =
    toolId === "texture"
      ? "textureFill"
      : toolId === "color"
        ? "colorFill"
        : "pictureFill";
  const canFill =
    placement?.distance !== undefined &&
    placement.clip !== undefined &&
    !!(toolId === "texture" ? placement.texture : placement.name);
  const mode = placement?.mode ?? "stamp";

  return (
    <div className="flex flex-wrap items-center gap-1">
      <SegmentedControl<ArtworkMode>
        aria-label="Placement mode"
        value={mode}
        className="shrink-0"
        onValueChange={(value) => {
          if (value !== mode)
            setToolState<ArtworkPlacementState>(toolId, {
              mode: value,
              stroke: undefined,
            });
        }}
        onKeyDown={(event) => {
          // Let the radio group navigate without panning the canvas or changing clip.
          if (
            [
              "ArrowLeft",
              "ArrowRight",
              "ArrowUp",
              "ArrowDown",
              " ",
              "Enter",
            ].includes(event.key)
          )
            event.stopPropagation();
        }}
      >
        {artworkModes.map(({ value, label }) => (
          <SegmentedControlItem
            key={value}
            value={value}
            className="h-7 min-w-[3.25rem] px-2 text-xs font-medium whitespace-nowrap"
          >
            {label}
          </SegmentedControlItem>
        ))}
      </SegmentedControl>
      <Button
        size="sm"
        className="h-7 shrink-0 text-xs"
        disabled={!canFill}
        onClick={() => {
          if (!placement || !canFill) return;
          setToolState(fillId, {
            name: placement.name,
            texture: placement.texture,
            distance: placement.distance,
            clip: placement.clip,
          });
          activateTool(fillId);
        }}
      >
        Fill
      </Button>
    </div>
  );
}
