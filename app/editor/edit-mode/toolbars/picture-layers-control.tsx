import {
  EyeIcon,
  EyeSlashIcon,
  StackIcon,
} from "@phosphor-icons/react/dist/ssr";
import { useMemo, useState } from "react";
import { Button, IconButton } from "~/components/ui/button";
import {
  Popover,
  PopoverTrigger,
  ToolbarPopoverContent,
} from "~/components/ui/popover";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "~/components/ui/tooltip";
import {
  useEditor,
  useEditorActions,
  useEditorStore,
} from "~/editor/use-editor-store";
import { cn } from "~/utils/misc";
import type { SelectTool } from "../tools/select-tool";
import { isPictureSelectable } from "../tools/selection-visibility";

export function PictureLayersControl() {
  const [open, setOpen] = useState(false);
  const pictures = useEditor((state) => state.pictures);
  const hiddenDistances = useEditor((state) => state.hiddenPictureDistances);
  const levelVisibility = useEditor((state) => state.levelVisibility);
  const store = useEditorStore();
  const { togglePictureLayer, showAllPictureLayers } = useEditorActions();

  const layers = useMemo(() => {
    if (!open) return [];
    const view = { levelVisibility, hiddenPictureDistances: hiddenDistances };
    const groups = new Map<number, { count: number; selectable: boolean }>();
    for (const picture of pictures) {
      const group = groups.get(picture.distance) ?? {
        count: 0,
        selectable: false,
      };
      group.count++;
      group.selectable ||= isPictureSelectable(view, picture);
      groups.set(picture.distance, group);
    }
    return [...groups.entries()].sort(([a], [b]) => a - b);
  }, [open, pictures, hiddenDistances, levelVisibility]);

  function selectLayer(distance: number) {
    const { actions } = store.getState();
    const select = actions.getTool<SelectTool>("select");
    if (!select) return;
    actions.activateTool("select");
    if (select.selectPictureLayer(distance)) setOpen(false);
  }

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <Tooltip>
        <TooltipTrigger>
          <PopoverTrigger>
            <Button
              type="button"
              aria-label={
                hiddenDistances.size ? "Layers, some hidden" : "Layers"
              }
              iconBefore={<StackIcon />}
              iconSize="md"
              className="gap-1.5 px-2"
              variant={hiddenDistances.size ? "accent" : "default"}
            >
              Layers
            </Button>
          </PopoverTrigger>
        </TooltipTrigger>
        <TooltipContent side="bottom">Layers</TooltipContent>
      </Tooltip>
      <ToolbarPopoverContent
        aria-label="Layers"
        align="start"
        collisionPadding={16}
        className="w-64 bg-screen p-2"
      >
        <div className="flex min-h-8 items-center justify-between gap-2 px-2">
          <h2 className="text-sm font-bold">Layers</h2>
          {hiddenDistances.size > 0 && (
            <Button size="sm" onClick={showAllPictureLayers}>
              Show all
            </Button>
          )}
        </div>

        {layers.length ? (
          <div
            role="group"
            aria-label="Layers by distance, front to back"
            className="max-h-[min(18rem,50dvh)] overflow-y-auto overscroll-contain"
          >
            {layers.map(([distance, { count, selectable }]) => {
              const hidden = hiddenDistances.has(distance);
              const itemCount = `${count} ${count === 1 ? "item" : "items"}`;
              return (
                <div key={distance} className="flex items-center gap-1">
                  <IconButton
                    size="sm"
                    aria-label={`${hidden ? "Show" : "Hide"} distance ${distance}`}
                    title={`${hidden ? "Show" : "Hide"} distance ${distance}`}
                    className={cn(hidden && "opacity-50")}
                    onClick={() => togglePictureLayer(distance)}
                  >
                    {hidden ? <EyeSlashIcon /> : <EyeIcon />}
                  </IconButton>
                  <Button
                    size="sm"
                    aria-label={`Select distance ${distance}, ${itemCount}`}
                    className="min-w-0 flex-1 justify-between px-2"
                    disabled={!selectable}
                    onClick={() => selectLayer(distance)}
                  >
                    <span>Distance {distance}</span>
                    <span className="font-normal opacity-70">{itemCount}</span>
                  </Button>
                </div>
              );
            })}
          </div>
        ) : (
          <p className="px-2 py-2 text-xs opacity-70">
            Add a picture, texture, or color to create a layer.
          </p>
        )}
      </ToolbarPopoverContent>
    </Popover>
  );
}
