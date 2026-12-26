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
  const placement = useEditorToolState<ArtworkPlacementState>(toolId);
  const { setToolState, getTool } = useEditorActions();
  const modes = artworkModes.filter(
    ({ value }) =>
      (value !== "fill" && value !== "grass") ||
      toolId === "texture" ||
      toolId === "color",
  );
  const mode = placement?.mode ?? "stamp";

  return (
    <div className="flex flex-wrap items-center gap-1">
      <SegmentedControl<ArtworkMode>
        aria-label="Placement mode"
        value={mode}
        className="shrink-0"
        onValueChange={(value) => {
          if (value !== mode) {
            getTool(toolId)?.clear?.();
            setToolState<ArtworkPlacementState>(toolId, {
              mode: value,
              stampIndex: 0,
              ...(value === "fill" || value === "grass"
                ? { alternateArtwork: undefined }
                : {}),
              stroke: undefined,
              propertiesMenu: undefined,
            });
          }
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
        {modes.map(({ value, label }) => (
          <SegmentedControlItem
            key={value}
            value={value}
            className="h-7 min-w-[3.25rem] px-2 text-xs font-medium whitespace-nowrap"
          >
            {label}
          </SegmentedControlItem>
        ))}
      </SegmentedControl>
    </div>
  );
}
