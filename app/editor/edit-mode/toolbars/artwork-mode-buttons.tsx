import {
  LineSegmentIcon,
  PencilSimpleIcon,
  StampIcon,
} from "@phosphor-icons/react/dist/ssr";
import { IconButton } from "~/components/ui/button";
import {
  useEditorActions,
  useEditorToolState,
} from "~/editor/use-editor-store";
import {
  artworkModes,
  type ArtworkPlacementState,
} from "../tools/artwork-placement-tool";
import { cn } from "~/utils/misc";

const icons = {
  stamp: StampIcon,
  line: LineSegmentIcon,
  draw: PencilSimpleIcon,
};

export function ArtworkModeButtons({ toolId }: { toolId: string }) {
  const placement = useEditorToolState<ArtworkPlacementState>(toolId);
  const { setToolState } = useEditorActions();
  return (
    <div
      role="group"
      aria-label="Placement mode"
      className="flex items-center gap-0.5"
    >
      {artworkModes.map(({ value, label }) => {
        const Icon = icons[value];
        const selected = (placement?.mode ?? "stamp") === value;
        return (
          <IconButton
            key={value}
            size="sm"
            type="button"
            title={label}
            aria-label={label}
            aria-pressed={selected}
            className={cn(selected && "bg-primary-hover/50")}
            onClick={() => {
              if (!selected)
                setToolState<ArtworkPlacementState>(toolId, {
                  mode: value,
                  stroke: undefined,
                });
            }}
          >
            <Icon />
          </IconButton>
        );
      })}
    </div>
  );
}
