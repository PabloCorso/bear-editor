import { Tool } from "~/editor/edit-mode/tools/tool-interface";
import type { EditorStore } from "~/editor/editor-store";
import type { Position } from "~/editor/elma-types";
import type { EventContext } from "~/editor/helpers/event-handler";
import type { WorldRenderOverlayItem } from "~/editor/render/world-scene";
import { uiColors } from "~/editor/constants";
import { checkModifierKey } from "~/utils/misc";
import { createTransactionHistory } from "~/editor/history/transaction-history";
import { CUP_TOOL_ID } from "./block-tool";
import type { CupBlock, CupEvent } from "./event";

type Rect = CupBlock["footprint"];
type Axis = "x" | "y";

export type SplitMode = "select" | "free" | "vertical" | "horizontal";

function rectangleAt(rectangles: Rect[], point: Position) {
  return rectangles.findIndex(
    ({ min, max }) =>
      point.x > min.x && point.x < max.x && point.y > min.y && point.y < max.y,
  );
}

// Manual and equal splits use the same rectangle replacement and constraints.
export function splitRectangle(
  rectangles: Rect[],
  point: Position,
  axis: Axis,
  divisions?: number,
): Rect[] {
  const index = rectangleAt(rectangles, point);
  if (index < 0) return rectangles;
  const { min, max } = rectangles[index];
  if (
    divisions !== undefined &&
    (!Number.isInteger(divisions) || divisions < 2 || divisions > 6)
  )
    return rectangles;
  const cuts =
    divisions === undefined
      ? [point[axis]]
      : Array.from(
          { length: divisions - 1 },
          (_, i) => min[axis] + ((max[axis] - min[axis]) * (i + 1)) / divisions,
        );
  const edges = [min[axis], ...cuts, max[axis]];
  if (
    rectangles.length + cuts.length > 64 ||
    edges.some((edge, i) => i > 0 && edge - edges[i - 1] < 0.01)
  )
    return rectangles;
  return [
    ...rectangles.slice(0, index),
    ...edges.slice(1).map((edge, i) => ({
      min: { ...min, [axis]: edges[i] },
      max: { ...max, [axis]: edge },
    })),
    ...rectangles.slice(index + 1),
  ];
}

export function createSplitTool(event: CupEvent) {
  return class SplitTool extends Tool {
    readonly meta = { id: CUP_TOOL_ID, name: "Split blocks", shortcut: "" };
    private initial = event.blocks.map(({ footprint }) => footprint);
    private rectangles = this.initial;
    private axis: Axis = "x";
    private mode: SplitMode = "vertical";
    private divisions = 2;
    private selected: Rect | undefined;
    private history = createTransactionHistory<Rect[]>({
      capture: () => this.rectangles,
      restore: (rectangles) => {
        this.rectangles = rectangles;
        this.selected = undefined;
        this.notify();
      },
      equal: (a, b) => a === b,
    });

    constructor(store: EditorStore) {
      super(store);
    }
    onActivate() {
      this.notify();
    }
    private notify() {
      const { canUndo, canRedo } = this.history.state.getState();
      this.getState().setToolState({
        axis: this.axis,
        mode: this.mode,
        divisions: this.divisions,
        count: this.rectangles.length,
        canUndo,
        canRedo,
      });
    }
    getRectangles() {
      return this.rectangles;
    }
    setAxis(axis: Axis) {
      this.axis = axis;
      this.notify();
    }
    setMode(mode: SplitMode) {
      this.mode = mode;
      this.selected = undefined;
      this.notify();
    }
    setDivisions(divisions: number) {
      if (!Number.isInteger(divisions) || divisions < 2 || divisions > 6)
        return;
      this.divisions = divisions;
      this.notify();
    }
    private get splitAxis(): Axis {
      return this.mode === "horizontal"
        ? "y"
        : this.mode === "vertical"
          ? "x"
          : this.axis;
    }
    private splitAt(point: Position) {
      return splitRectangle(
        this.rectangles,
        point,
        this.splitAxis,
        this.mode === "free" ? undefined : this.divisions,
      );
    }
    undo() {
      this.history.undo();
      this.notify();
    }
    redo() {
      this.history.redo();
      this.notify();
    }
    reset() {
      const min = {
        x: Math.min(...this.initial.map((r) => r.min.x)),
        y: Math.min(...this.initial.map((r) => r.min.y)),
      };
      const max = {
        x: Math.max(...this.initial.map((r) => r.max.x)),
        y: Math.max(...this.initial.map((r) => r.max.y)),
      };
      this.history.execute({ kind: "reset", label: "Clear splits" }, () => {
        this.rectangles = [{ min, max }];
        this.selected = undefined;
      });
      this.notify();
    }
    onPointerDown(_event: PointerEvent, context: EventContext) {
      if (this.mode === "select") {
        this.selected =
          this.rectangles[rectangleAt(this.rectangles, context.worldPos)];
        this.notify();
        return true;
      }
      const next = this.splitAt(context.worldPos);
      if (next !== this.rectangles) {
        this.history.execute({ kind: "split", label: "Split block" }, () => {
          this.rectangles = next;
        });
        this.notify();
      }
      return true;
    }
    onKeyDown(input: KeyboardEvent) {
      if (
        input.defaultPrevented ||
        (input.target instanceof Element &&
          input.target.closest('[role="dialog"], [role="menu"]'))
      )
        return false;
      if (input.key === "Enter") {
        input.preventDefault();
        return true;
      }
      if (!checkModifierKey(input)) return false;
      const key = input.key.toLowerCase();
      if (key !== "z" && key !== "y") return false;
      if (key === "y" || input.shiftKey) this.redo();
      else this.undo();
      input.preventDefault();
      return true;
    }
    getCursor() {
      return this.mode === "select" ? "default" : "crosshair";
    }
    getWorldOverlays(): WorldRenderOverlayItem[] {
      const { zoom, mousePosition, mouseOnCanvas } = this.store.getState();
      const hovered = mouseOnCanvas
        ? rectangleAt(this.rectangles, mousePosition)
        : -1;
      const result: WorldRenderOverlayItem[] = this.rectangles.map(
        (rect, i) => {
          const { min, max } = rect;
          const highlighted =
            rect === this.selected || (this.mode === "select" && i === hovered);
          return {
            type: "rect",
            position: min,
            width: max.x - min.x,
            height: max.y - min.y,
            strokeColor: highlighted
              ? uiColors.boundsHover
              : uiColors.boundsSelected,
            lineWidth: (highlighted ? 2.5 : 1.5) / zoom,
            opacity: 0.8,
            layer: "top",
          };
        },
      );
      if (hovered >= 0 && this.mode !== "select") {
        const next = this.splitAt(mousePosition);
        if (next !== this.rectangles) {
          const cuts = next.length - this.rectangles.length;
          for (const { min, max } of next.slice(hovered, hovered + cuts)) {
            result.push({
              type: "line",
              from:
                this.splitAxis === "x"
                  ? { x: max.x, y: min.y }
                  : { x: min.x, y: max.y },
              to: max,
              color: uiColors.boundsHover,
              width: 2 / zoom,
              opacity: 1,
              layer: "top",
            });
          }
        }
      }
      return result;
    }
  };
}
