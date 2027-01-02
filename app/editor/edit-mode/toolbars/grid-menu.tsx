import { InfoIcon } from "@phosphor-icons/react/dist/ssr";
import { Button } from "~/components/ui/button";
import { useModifier } from "~/utils/misc";
import type { SelectToolState } from "../tools/select-tool";
import { getSelectionDragOrigins } from "../tools/selection-drag";
import { useEditor, useEditorActions } from "~/editor/use-editor-store";
import { MIN_GRID_SIZE, MAX_GRID_SIZE } from "~/editor/grid";
import { NumberInput } from "~/components/ui/number-input";
import { Switch } from "~/components/ui/switch";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "~/components/ui/tooltip";

export function GridMenuGroup() {
  const grid = useEditor((state) => state.grid);
  const { setGrid } = useEditorActions();
  const modifier = useModifier();
  const selection = useEditor((state) =>
    state.activeToolId === "select"
      ? (state.toolState.select as SelectToolState | undefined)
      : undefined,
  );
  const origins = selection ? getSelectionDragOrigins(selection) : [];
  const anchor = origins.length === 1 ? origins[0] : undefined;
  return (
    <div role="group" aria-label="Grid" className="flex flex-col">
      <div className="flex items-center justify-between gap-1 px-2 py-0.5">
        <span className="text-sm font-semibold">Grid</span>
        <Tooltip>
          <TooltipTrigger>
            <button
              type="button"
              aria-label="How to move the grid"
              className="flex size-6 cursor-pointer items-center justify-center rounded-md text-secondary transition-colors hover:bg-primary hover:text-primary focus-visible:focus-ring"
            >
              <InfoIcon aria-hidden className="size-4" />
            </button>
          </TooltipTrigger>
          <TooltipContent side="top">
            {modifier || "Ctrl"} + right/middle-drag to move visible grid
          </TooltipContent>
        </Tooltip>
      </div>
      <label className="flex items-center justify-between gap-2 px-2 py-1.5 text-sm">
        <span>Show grid</span>
        <Switch
          checked={grid.visible}
          onCheckedChange={(visible) => setGrid({ visible })}
        />
      </label>
      <label className="flex items-center justify-between gap-2 px-2 py-1.5 text-sm">
        <span>Snap to grid</span>
        <Switch
          checked={grid.snap}
          onCheckedChange={(snap) => setGrid({ snap })}
        />
      </label>
      <div className="flex items-center justify-between gap-3 px-2 py-1.5 text-sm">
        <span>Grid size</span>
        <NumberInput
          aria-label="Grid size"
          size="sm"
          value={grid.size}
          min={MIN_GRID_SIZE}
          max={MAX_GRID_SIZE}
          step={1}
          smallStep={MIN_GRID_SIZE}
          snapOnStep={false}
          format={{ maximumFractionDigits: 2, useGrouping: false }}
          className="text-primary"
          inputProps={{ className: "w-14" }}
          onValueChange={(size) => {
            if (size !== null && Number.isFinite(size)) setGrid({ size });
          }}
        />
      </div>
      <Button
        type="button"
        className="h-auto w-full justify-start gap-1.5 rounded-xs px-2 py-1.5 font-normal"
        disabled={!anchor}
        onClick={() => {
          if (anchor) setGrid({ origin: anchor });
        }}
      >
        Align grid to selection
      </Button>
      {(grid.origin.x !== 0 || grid.origin.y !== 0) && (
        <Button
          type="button"
          className="h-auto w-full justify-start gap-1.5 rounded-xs px-2 py-1.5 font-normal"
          onClick={() => setGrid({ origin: { x: 0, y: 0 } })}
        >
          Reset grid origin
        </Button>
      )}
    </div>
  );
}
