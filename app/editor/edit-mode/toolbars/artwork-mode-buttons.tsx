import { useEffect, useRef } from "react";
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
  isArtworkStrokeMode,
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
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const strip = scrollRef.current;
    const selected = strip?.querySelector("[data-checked]");
    if (!strip || !selected || strip.scrollWidth <= strip.clientWidth) return;
    const { left, right } = strip.getBoundingClientRect();
    const bounds = selected.getBoundingClientRect();
    if (bounds.left < left) strip.scrollLeft += bounds.left - left - 2;
    else if (bounds.right > right) strip.scrollLeft += bounds.right - right + 2;
  }, [mode]);

  return (
    <div
      ref={scrollRef}
      className="flex max-w-full min-w-0 overflow-x-auto [scrollbar-width:thin]"
    >
      <SegmentedControl<ArtworkMode>
        aria-label="Placement mode"
        value={mode}
        className="w-max shrink-0"
        onValueChange={(value) => {
          if (value !== mode) {
            getTool(toolId)?.clear?.();
            setToolState<ArtworkPlacementState>(toolId, {
              mode: value,
              ...(!isArtworkStrokeMode(value)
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
