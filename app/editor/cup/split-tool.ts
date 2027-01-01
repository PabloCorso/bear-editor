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

export function splitRectangle(rectangles: Rect[], point: Position, axis: Axis): Rect[] {
  const index = rectangles.findIndex(({ min, max }) =>
    point.x > min.x && point.x < max.x && point.y > min.y && point.y < max.y);
  if (index < 0 || rectangles.length >= 64) return rectangles;
  const { min, max } = rectangles[index];
  const cut = point[axis];
  if (cut - min[axis] < 0.01 || max[axis] - cut < 0.01) return rectangles;
  return [
    ...rectangles.slice(0, index),
    { min, max: { ...max, [axis]: cut } },
    { min: { ...min, [axis]: cut }, max },
    ...rectangles.slice(index + 1),
  ];
}

export function createSplitTool(event: CupEvent) {
  return class SplitTool extends Tool {
    readonly meta = { id: CUP_TOOL_ID, name: "Split blocks", shortcut: "" };
    private initial = event.blocks.map(({ footprint }) => footprint);
    private rectangles = this.initial;
    private axis: Axis = "x";
    private history = createTransactionHistory<Rect[]>({
      capture: () => this.rectangles,
      restore: (rectangles) => { this.rectangles = rectangles; this.notify(); },
      equal: (a, b) => a === b,
    });

    constructor(store: EditorStore) { super(store); }
    onActivate() { this.notify(); }
    private notify() {
      const { canUndo, canRedo } = this.history.state.getState();
      this.getState().setToolState({ axis: this.axis, count: this.rectangles.length, canUndo, canRedo });
    }
    getRectangles() { return this.rectangles; }
    setAxis(axis: Axis) { this.axis = axis; this.notify(); }
    undo() { this.history.undo(); this.notify(); }
    redo() { this.history.redo(); this.notify(); }
    reset() {
      const min = { x: Math.min(...this.initial.map(r => r.min.x)), y: Math.min(...this.initial.map(r => r.min.y)) };
      const max = { x: Math.max(...this.initial.map(r => r.max.x)), y: Math.max(...this.initial.map(r => r.max.y)) };
      this.history.execute({ kind: "reset", label: "Clear splits" }, () => { this.rectangles = [{ min, max }]; });
      this.notify();
    }
    onPointerDown(_event: PointerEvent, context: EventContext) {
      const next = splitRectangle(this.rectangles, context.worldPos, this.axis);
      if (next !== this.rectangles) {
        this.history.execute({ kind: "split", label: "Split block" }, () => { this.rectangles = next; });
        this.notify();
      }
      return true;
    }
    onKeyDown(input: KeyboardEvent) {
      if (input.defaultPrevented || (input.target instanceof Element && input.target.closest('[role="dialog"], [role="menu"]'))) return false;
      if (input.key === "Enter") { input.preventDefault(); return true; }
      if (!checkModifierKey(input)) return false;
      const key = input.key.toLowerCase();
      if (key !== "z" && key !== "y") return false;
      if (key === "y" || input.shiftKey) this.redo(); else this.undo();
      input.preventDefault();
      return true;
    }
    getCursor() { return "crosshair"; }
    getWorldOverlays(): WorldRenderOverlayItem[] {
      const { zoom, mousePosition, mouseOnCanvas } = this.store.getState();
      const result: WorldRenderOverlayItem[] = this.rectangles.map(({ min, max }) => ({
        type: "rect", position: min, width: max.x - min.x, height: max.y - min.y,
        strokeColor: uiColors.boundsSelected, lineWidth: 1.5 / zoom, opacity: 0.8, layer: "top",
      }));
      if (mouseOnCanvas) {
        const next = splitRectangle(this.rectangles, mousePosition, this.axis);
        if (next !== this.rectangles) {
          const i = next.findIndex((r, i) => r !== this.rectangles[i]);
          const { min, max } = next[i];
          result.push({
            type: "line", from: this.axis === "x" ? { x: max.x, y: min.y } : { x: min.x, y: max.y },
            to: max, color: uiColors.boundsHover, width: 2 / zoom, opacity: 1, layer: "top",
          });
        }
      }
      return result;
    }
  };
}
