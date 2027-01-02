import {
  CrosshairIcon,
  ArrowCounterClockwiseIcon,
} from "@phosphor-icons/react/dist/ssr";
import { Button } from "~/components/ui/button";
import { useModifier } from "~/utils/misc";
import type { SelectToolState } from "../tools/select-tool";
import { getSelectionDragOrigins } from "../tools/selection-drag";
import { useEditor, useEditorActions } from "~/editor/use-editor-store";
import { MIN_GRID_SIZE, MAX_GRID_SIZE } from "~/editor/grid";
import { NumberInput } from "~/components/ui/number-input";
import { Checkbox } from "~/components/ui/checkbox";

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
      <span className="px-2 py-0.5 text-sm font-semibold">Grid</span>
      <Checkbox
        className="w-full px-2 py-1.5 hover:bg-primary"
        checked={grid.visible}
        onCheckedChange={(visible) => setGrid({ visible })}
      >
        Show grid
      </Checkbox>
      <Checkbox
        className="w-full px-2 py-1.5 hover:bg-primary"
        checked={grid.snap}
        onCheckedChange={(snap) => setGrid({ snap })}
      >
        Snap to grid
      </Checkbox>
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
          onValueChange={(size) => {
            if (size !== null && Number.isFinite(size)) setGrid({ size });
          }}
        />
      </div>
      <Button
        type="button"
        className="h-auto w-full justify-start gap-1.5 rounded-xs px-2 py-1.5 font-normal"
        iconBefore={<CrosshairIcon />}
        disabled={!anchor}
        onClick={() => {
          if (anchor) setGrid({ origin: anchor });
        }}
      >
        Align grid to selection
      </Button>
      <Button
        type="button"
        className="h-auto w-full justify-start gap-1.5 rounded-xs px-2 py-1.5 font-normal"
        iconBefore={<ArrowCounterClockwiseIcon />}
        disabled={grid.origin.x === 0 && grid.origin.y === 0}
        onClick={() => setGrid({ origin: { x: 0, y: 0 } })}
      >
        Reset grid origin
      </Button>
      <p className="max-w-52 px-2 py-1.5 text-xs text-secondary">
        {modifier || "Ctrl"} + right/middle-drag to move visible grid
      </p>
    </div>
  );
}
