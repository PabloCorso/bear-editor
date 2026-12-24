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
  const { setToolState } = useEditorActions();
  const mode = placement?.mode ?? "stamp";

  return (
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
  );
}
