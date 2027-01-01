import { Tool } from "~/editor/edit-mode/tools/tool-interface";
import { HandTool } from "~/editor/edit-mode/tools/hand-tool";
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

export type SplitMode = "select" | "hand" | "free" | "vertical" | "horizontal";
const MIN_SIZE = 0.01;
const EPSILON = 1e-8;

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
    edges.some((edge, i) => i > 0 && edge - edges[i - 1] < MIN_SIZE)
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

type Boundary = {
  axis: Axis;
  coordinate: number;
  from: number;
  to: number;
  before: number[];
  after: number[];
};

function otherAxis(axis: Axis): Axis {
  return axis === "x" ? "y" : "x";
}

// A shared edge can have multiple rectangles on either side (a T-junction).
// Follow overlapping opposing edges, not edges that only touch at a corner.
export function findBoundary(
  rectangles: Rect[],
  point: Position,
  tolerance: number,
): Boundary | undefined {
  let closest: Boundary | undefined;
  let distance = tolerance;
  for (const axis of ["x", "y"] as const) {
    const along = otherAxis(axis);
    const overlaps = (a: Rect, b: Rect) =>
      Math.min(a.max[along], b.max[along]) -
        Math.max(a.min[along], b.min[along]) >
      EPSILON;
    for (const [index, rect] of rectangles.entries()) {
      const coordinate = rect.max[axis];
      const delta = Math.abs(coordinate - point[axis]);
      if (
        delta > distance ||
        point[along] < rect.min[along] ||
        point[along] > rect.max[along]
      )
        continue;
      const before: number[] = [index];
      const after: number[] = [];
      // Expand to every face sharing part of this boundary.
      let changed = true;
      while (changed) {
        changed = false;
        rectangles.forEach((candidate, i) => {
          if (
            !after.includes(i) &&
            Math.abs(candidate.min[axis] - coordinate) < EPSILON &&
            before.some((j) => overlaps(candidate, rectangles[j]))
          ) {
            after.push(i);
            changed = true;
          }
          if (
            !before.includes(i) &&
            Math.abs(candidate.max[axis] - coordinate) < EPSILON &&
            after.some((j) => overlaps(candidate, rectangles[j]))
          ) {
            before.push(i);
            changed = true;
          }
        });
      }
      if (!after.length) continue;
      const from = Math.min(...before.map((i) => rectangles[i].min[along]));
      const to = Math.max(...before.map((i) => rectangles[i].max[along]));
      // Both sides must cover exactly the same uninterrupted span. Never
      // move an outside edge or leave holes in an irregular partition.
      const covers = (indices: number[]) => {
        const ordered = indices
          .map((i) => rectangles[i])
          .sort((a, b) => a.min[along] - b.min[along]);
        let end = from;
        for (const r of ordered) {
          if (Math.abs(r.min[along] - end) > EPSILON) return false;
          end = r.max[along];
        }
        return Math.abs(end - to) < EPSILON;
      };
      if (!covers(before) || !covers(after)) continue;
      closest = { axis, coordinate, from, to, before, after };
      distance = delta;
    }
  }
  return closest;
}

export function moveBoundary(
  rectangles: Rect[],
  boundary: Boundary,
  target: number,
): Rect[] {
  const { axis, coordinate, before, after } = boundary;
  const min = Math.max(
    ...before.map((i) => rectangles[i].min[axis] + MIN_SIZE),
  );
  const max = Math.min(...after.map((i) => rectangles[i].max[axis] - MIN_SIZE));
  if (min > max) return rectangles;
  const next = Math.min(max, Math.max(min, target));
  if (Math.abs(next - coordinate) < EPSILON) return rectangles;
  return rectangles.map((rect, i) =>
    before.includes(i)
      ? { ...rect, max: { ...rect.max, [axis]: next } }
      : after.includes(i)
        ? { ...rect, min: { ...rect.min, [axis]: next } }
        : rect,
  );
}

export function createSplitTool(event: CupEvent) {
  return class SplitTool extends Tool {
    readonly meta = { id: CUP_TOOL_ID, name: "Split blocks", shortcut: "" };
    private initial = event.blocks.map(({ footprint }) => footprint);
    private rectangles = this.initial;
    private axis: Axis = "x";
    private mode: SplitMode = "vertical";
    private divisions = 2;
    // Delegate camera gestures to the regular Hand tool, keeping the split
    // tool active so partition overlays and history remain visible.
    private hand = new HandTool(this.store);
    private drag:
      | { boundary: Boundary; start: number; preview: Rect[] }
      | undefined;
    private history = createTransactionHistory<Rect[]>({
      capture: () => this.rectangles,
      restore: (rectangles) => {
        this.rectangles = rectangles;
        this.drag = undefined;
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
      this.clear();
      this.mode = mode;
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
    clear() {
      this.drag = undefined;
      this.hand.clear();
    }
    isInteracting() {
      return this.drag !== undefined;
    }
    undo() {
      this.clear();
      this.history.undo();
      this.notify();
    }
    redo() {
      this.clear();
      this.history.redo();
      this.notify();
    }
    reset() {
      this.clear();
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
        this.drag = undefined;
      });
      this.notify();
    }
    onPointerDown(event: PointerEvent, context: EventContext) {
      if (this.mode === "hand") return this.hand.onPointerDown(event);
      if (this.mode === "select") {
        const boundary = findBoundary(
          this.rectangles,
          context.worldPos,
          (event.pointerType === "touch" ? 15 : 8) / this.store.getState().zoom,
        );
        if (boundary)
          this.drag = {
            boundary,
            start: context.worldPos[boundary.axis],
            preview: this.rectangles,
          };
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
    onPointerMove(event: PointerEvent, context: EventContext) {
      if (this.mode === "hand") return this.hand.onPointerMove(event);
      if (!this.drag) return false;
      const { boundary, start } = this.drag;
      this.drag.preview = moveBoundary(
        this.rectangles,
        boundary,
        boundary.coordinate + context.worldPos[boundary.axis] - start,
      );
      return true;
    }
    onPointerUp(event: PointerEvent, context: EventContext) {
      if (this.mode === "hand") return this.hand.onPointerUp(event, context);
      if (!this.drag) return false;
      // Pointer cancellation or the synthetic up that starts a pinch should not commit.
      if (
        event.type !== "pointercancel" &&
        !(event.pointerType === "touch" && !event.type)
      ) {
        if (event.type === "pointerup") this.onPointerMove(event, context);
        const next = this.drag.preview;
        if (next !== this.rectangles) {
          this.history.execute({ kind: "move", label: "Move boundary" }, () => {
            this.rectangles = next;
          });
        }
      }
      this.drag = undefined;
      this.notify();
      return true;
    }
    onKeyDown(input: KeyboardEvent) {
      if (
        input.defaultPrevented ||
        (input.target instanceof Element &&
          input.target.closest('[role="dialog"], [role="menu"]'))
      )
        return false;
      if (input.key === "Escape" && this.drag) {
        this.clear();
        input.preventDefault();
        return true;
      }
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
    getCursor(context: EventContext) {
      if (this.mode === "hand") return this.hand.getCursor();
      if (this.mode !== "select") return "crosshair";
      const boundary =
        this.drag?.boundary ??
        findBoundary(
          this.rectangles,
          context.worldPos,
          8 / this.store.getState().zoom,
        );
      return boundary
        ? boundary.axis === "x"
          ? "ew-resize"
          : "ns-resize"
        : "default";
    }
    getWorldOverlays(): WorldRenderOverlayItem[] {
      const { zoom, mousePosition, mouseOnCanvas } = this.store.getState();
      const rectangles = this.drag?.preview ?? this.rectangles;
      const result: WorldRenderOverlayItem[] = rectangles.map(
        ({ min, max }) => ({
          type: "rect",
          position: min,
          width: max.x - min.x,
          height: max.y - min.y,
          strokeColor: uiColors.boundsSelected,
          lineWidth: 1.5 / zoom,
          opacity: 0.8,
          layer: "top",
        }),
      );
      if (this.mode === "select") {
        const boundary =
          this.drag?.boundary ??
          (mouseOnCanvas
            ? findBoundary(rectangles, mousePosition, 8 / zoom)
            : undefined);
        if (boundary) {
          const { axis, from, to, before } = boundary;
          const coordinate = rectangles[before[0]].max[axis];
          result.push({
            type: "line",
            from:
              axis === "x"
                ? { x: coordinate, y: from }
                : { x: from, y: coordinate },
            to:
              axis === "x"
                ? { x: coordinate, y: to }
                : { x: to, y: coordinate },
            color: uiColors.boundsHover,
            width: 3 / zoom,
            opacity: 1,
            layer: "top",
          });
        }
      } else if (this.mode !== "hand" && mouseOnCanvas) {
        const hovered = rectangleAt(rectangles, mousePosition);
        const next = this.splitAt(mousePosition);
        if (hovered >= 0 && next !== rectangles) {
          const cuts = next.length - rectangles.length;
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
