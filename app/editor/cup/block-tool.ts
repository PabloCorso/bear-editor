import { Tool } from "~/editor/edit-mode/tools/tool-interface";
import type { EditorStore } from "~/editor/editor-store";
import type { Position } from "~/editor/elma-types";
import type { EventContext } from "~/editor/helpers/event-handler";
import type { WorldRenderOverlayItem } from "~/editor/render/world-scene";
import {
  createTransactionHistory,
  type HistoryTransaction,
} from "~/editor/history/transaction-history";
import { checkModifierKey } from "~/utils/misc";
import {
  add,
  assembleLevel,
  canPlace,
  compatible,
  findSnap,
  hitBlock,
  isConnected,
  saveAssembly,
  type CupAssembly,
  type CupEvent,
} from "./event";

export const CUP_TOOL_ID = "cup-block";
const GOLD = "#f4c66b";
const CONNECTED = "#9ed8a1";

export function createBlockTool(event: CupEvent, initial: CupAssembly) {
  return class BlockTool extends Tool {
    readonly meta = { id: CUP_TOOL_ID, name: "Move blocks", shortcut: "" };
    private positions = initial;
    private selected = -1;
    private drag?: {
      index: number;
      origin: Position;
      pointer: Position;
      transaction: HistoryTransaction;
    };
    private pan?: Position;
    private snap?: ReturnType<typeof findSnap>;
    private history = createTransactionHistory<CupAssembly>({
      capture: () => this.positions,
      restore: (positions) => {
        this.apply(positions);
        this.persist();
      },
      equal: (a, b) => a.every((p, i) => p.x === b[i].x && p.y === b[i].y),
      onCommit: () => this.persist(),
    });

    constructor(store: EditorStore) {
      super(store);
    }

    private notify() {
      this.getState().setToolState({
        revision: ((this.getState().toolState?.revision as number) ?? 0) + 1,
        canUndo: this.history.state.getState().canUndo,
        canRedo: this.history.state.getState().canRedo,
      });
    }

    private apply(positions: CupAssembly) {
      const level = assembleLevel(event, positions);
      this.positions = positions;
      this.store.setState(level);
      this.notify();
    }

    private persist() {
      if (saveAssembly(event, this.positions))
        this.store.getState().actions.markDocumentSaved();
    }

    onPointerDown(input: PointerEvent, context: EventContext) {
      const index = hitBlock(event, this.positions, context.worldPos);
      this.selected = index;
      if (index < 0) {
        this.pan = { x: input.clientX, y: input.clientY };
      } else {
        this.drag = {
          index,
          origin: this.positions[index],
          pointer: context.worldPos,
          transaction: this.history.begin({
            kind: "move",
            label: "Move block",
          }),
        };
      }
      this.notify();
      return true;
    }

    onPointerMove(input: PointerEvent, context: EventContext) {
      if (this.pan) {
        const state = this.store.getState();
        state.actions.setCamera(
          state.viewPortOffset.x + input.clientX - this.pan.x,
          state.viewPortOffset.y + input.clientY - this.pan.y,
        );
        this.pan = { x: input.clientX, y: input.clientY };
        return true;
      }
      if (!this.drag) return false;
      const { index, origin, pointer } = this.drag;
      const raw = {
        x: origin.x + context.worldPos.x - pointer.x,
        y: origin.y + context.worldPos.y - pointer.y,
      };
      this.snap = findSnap(
        event,
        this.positions,
        index,
        raw,
        24 / this.store.getState().zoom,
      );
      const next = this.snap?.position ?? raw;
      this.apply(this.positions.map((p, i) => (i === index ? next : p)));
      return true;
    }

    onPointerUp() {
      const drag = this.drag;
      this.drag = undefined;
      this.pan = undefined;
      this.snap = undefined;
      if (drag) {
        if (
          canPlace(
            event,
            this.positions,
            drag.index,
            this.positions[drag.index],
          )
        )
          drag.transaction.complete();
        else drag.transaction.cancel();
      }
      this.notify();
      return true;
    }

    clear() {
      const drag = this.drag;
      this.drag = undefined;
      this.pan = undefined;
      this.snap = undefined;
      this.selected = -1;
      drag?.transaction.cancel();
      this.notify();
    }

    isInteracting() {
      return Boolean(this.drag || this.pan);
    }

    getCursor(context: EventContext) {
      if (this.drag || this.pan) return "grabbing";
      return hitBlock(event, this.positions, context.worldPos) >= 0
        ? "grab"
        : "move";
    }

    undo() {
      if (this.drag) this.clear();
      else this.history.undo();
      this.notify();
    }

    redo() {
      if (this.drag) this.clear();
      else this.history.redo();
      this.notify();
    }

    onKeyDown(input: KeyboardEvent) {
      if (
        input.defaultPrevented ||
        (input.target instanceof Element &&
          input.target.closest('[role="dialog"], [role="menu"]'))
      )
        return false;
      if (input.key === "Escape") {
        this.clear();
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

    getWorldOverlays(): WorldRenderOverlayItem[] {
      const zoom = this.store.getState().zoom;
      const overlays: WorldRenderOverlayItem[] = [];
      event.blocks.forEach((block, index) => {
        const position = this.positions[index];
        const selected = index === this.selected;
        const invalid =
          selected &&
          this.drag &&
          !canPlace(event, this.positions, index, position);
        const min = add(block.bounds.min, position),
          max = add(block.bounds.max, position);
        overlays.push({
          type: "rect",
          position: min,
          width: max.x - min.x,
          height: max.y - min.y,
          strokeColor: invalid ? "#ef7777" : GOLD,
          opacity: selected ? 0.95 : 0.35,
          lineWidth: (selected ? 2 : 1) / zoom,
          layer: "top",
        });
        for (const port of block.ports) {
          const snapped =
            this.snap &&
            ((selected && port === this.snap.source) ||
              (index === this.snap.targetIndex && port === this.snap.target));
          const connected = isConnected(event, this.positions, index, port);
          const target =
            this.drag &&
            !selected &&
            event.blocks[this.drag.index].ports.some((source) =>
              compatible(source, port),
            );
          const color = snapped || connected ? CONNECTED : GOLD;
          overlays.push({
            type: "line",
            from: add(port.from, position),
            to: add(port.to, position),
            color,
            width: (snapped ? 5 : selected || target ? 3 : 1.5) / zoom,
            opacity: snapped || selected || target || connected ? 1 : 0.55,
            layer: "top",
          });
        }
      });
      return overlays;
    }
  };
}
