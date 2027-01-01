import { uiColors, uiStrokeWidths } from "~/editor/constants";
import { testStartColors } from "~/editor/test-starts";
import { Tool } from "~/editor/edit-mode/tools/tool-interface";
import type { EditorStore } from "~/editor/editor-store";
import type { Position } from "~/editor/elma-types";
import type { EventContext } from "~/editor/helpers/event-handler";
import type { WorldRenderOverlayItem } from "~/editor/render/world-scene";
import {
  createTransactionHistory,
  type HistoryTransaction,
} from "~/editor/history/transaction-history";
import { getIntersectionOverlays } from "~/editor/edit-mode/scene/topology-overlays";
import { checkModifierKey } from "~/utils/misc";
import {
  add,
  assembleLevel,
  availablePorts,
  canPassBetween,
  connectedGroup,
  connectSnap,
  detachedAssembly,
  initialAssembly,
  connectedPorts,
  equalAssembly,
  findSnap,
  getCupVariation,
  hitBlock,
  saveAssembly,
  type CupAssembly,
  type CupEvent,
  type CupPort,
} from "./event";

export const CUP_TOOL_ID = "cup-block";

export function createBlockTool(event: CupEvent, initial: CupAssembly) {
  return class BlockTool extends Tool {
    readonly meta = { id: CUP_TOOL_ID, name: "Move blocks", shortcut: "" };
    private assembly = initial;
    private variationAssembly?: CupAssembly;
    private variation?: ReturnType<typeof getCupVariation>;

    getVariation() {
      if (this.variationAssembly !== this.assembly) {
        this.variationAssembly = this.assembly;
        this.variation = getCupVariation(event, this.assembly);
      }
      return this.variation;
    }

    getPlayableLevel() {
      return this.getVariation()?.level ?? {
        ...assembleLevel(event, this.assembly),
        levelName: event.kind && event.kind !== "event" ? event.name : `Event ${event.id}`,
      };
    }
    private selected = new Set<number>();
    private lastTap?: { index: number; point: Position; time: number };
    private drag?: {
      index: number;
      indices: ReadonlySet<number>;
      origins: CupAssembly;
      pointer: Position;
      screen: Position;
      selectSingleOnClick: boolean;
      transaction?: HistoryTransaction;
    };
    private pan?: Position;
    private snap?: ReturnType<typeof findSnap>;
    private history = createTransactionHistory<CupAssembly>({
      capture: () => this.assembly,
      restore: (assembly) => {
        this.apply(assembly);
        this.persist();
      },
      equal: equalAssembly,
      onCommit: () => this.persist(),
    });

    constructor(store: EditorStore) {
      super(store);
    }

    onActivate() {
      this.notify();
    }

    private notify() {
      this.getState().setToolState({
        revision: ((this.getState().toolState?.revision as number) ?? 0) + 1,
        variation: this.getVariation()?.number,
        canUndo: this.history.state.getState().canUndo,
        canRedo: this.history.state.getState().canRedo,
        canReset: !equalAssembly(this.assembly, initialAssembly(event)),
      });
    }

    private apply(assembly: CupAssembly) {
      const level = assembleLevel(event, assembly);
      this.assembly = assembly;
      this.store.setState(level);
      this.notify();
    }

    private persist() {
      if (saveAssembly(event, this.assembly))
        this.store.getState().actions.markDocumentSaved();
    }

    onPointerDown(input: PointerEvent, context: EventContext) {
      const index = hitBlock(event, this.assembly.positions, context.worldPos);
      const screen = { x: input.clientX, y: input.clientY };
      if (index < 0) {
        this.selected.clear();
        this.lastTap = undefined;
        this.pan = screen;
      } else {
        const previous = this.lastTap;
        const doubleTap =
          previous?.index === index &&
          input.timeStamp - previous.time <= 350 &&
          Math.hypot(
            screen.x - previous.point.x,
            screen.y - previous.point.y,
          ) <= 12;
        this.lastTap = undefined;
        if (input.shiftKey) {
          if (this.selected.has(index)) this.selected.delete(index);
          else this.selected.add(index);
          this.notify();
          return true;
        }
        const selectGroup = doubleTap || checkModifierKey(input);
        if (selectGroup) {
          this.selected = connectedGroup(event, this.assembly, [index]);
        } else if (!this.selected.has(index)) {
          this.selected = new Set([index]);
        }
        this.drag = {
          index,
          indices: new Set(this.selected),
          origins: this.assembly,
          pointer: context.worldPos,
          screen,
          selectSingleOnClick: !selectGroup,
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
      const drag = this.drag;
      if (!drag) return false;
      if (!drag.transaction) {
        if (
          Math.hypot(
            input.clientX - drag.screen.x,
            input.clientY - drag.screen.y,
          ) < 4
        )
          return true;
        drag.transaction = this.history.begin({
          kind: "move",
          label: drag.indices.size === 1 ? "Move block" : "Move blocks",
        });
      }
      const delta = {
        x: context.worldPos.x - drag.pointer.x,
        y: context.worldPos.y - drag.pointer.y,
      };
      const raw = detachedAssembly(
        {
          ...drag.origins,
          positions: drag.origins.positions.map((p, i) =>
            drag.indices.has(i) ? add(p, delta) : p,
          ),
        },
        drag.indices,
      );
      this.snap = findSnap(
        event,
        raw,
        drag.indices,
        24 / this.store.getState().zoom,
      );
      const next = connectSnap(event, raw, drag.indices, this.snap);
      drag.transaction.update(() => this.apply(next));
      return true;
    }

    onPointerUp(input: PointerEvent) {
      const drag = this.drag;
      this.drag = undefined;
      this.pan = undefined;
      if (drag?.transaction) {
        drag.transaction.complete();
      } else if (drag) {
        if (drag.selectSingleOnClick) this.selected = new Set([drag.index]);
        this.lastTap = {
          index: drag.index,
          point: { x: input.clientX, y: input.clientY },
          time: input.timeStamp,
        };
      }
      this.snap = undefined;
      this.notify();
      return true;
    }

    clear() {
      const drag = this.drag;
      this.drag = undefined;
      this.pan = undefined;
      this.snap = undefined;
      this.selected.clear();
      this.lastTap = undefined;
      drag?.transaction?.cancel();
      this.notify();
    }

    reset() {
      this.clear();
      this.history.execute({ kind: "reset", label: "Reset event" }, () =>
        this.apply(initialAssembly(event)),
      );
      this.notify();
    }

    isInteracting() {
      return Boolean(this.drag || this.pan);
    }

    getCursor(context: EventContext) {
      if (this.drag || this.pan) return "grabbing";
      return hitBlock(event, this.assembly.positions, context.worldPos) >= 0
        ? "grab"
        : "move";
    }

    undo() {
      if (this.drag) this.clear();
      else {
        this.selected.clear();
        this.lastTap = undefined;
        this.history.undo();
      }
      this.notify();
    }

    redo() {
      if (this.drag) this.clear();
      else {
        this.selected.clear();
        this.lastTap = undefined;
        this.history.redo();
      }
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
      const state = this.store.getState();
      const zoom = state.zoom;
      const overlays: WorldRenderOverlayItem[] = [];
      const connectors: WorldRenderOverlayItem[] = [];
      const hovered =
        !this.drag && !this.pan && state.mouseOnCanvas
          ? hitBlock(event, this.assembly.positions, state.mousePosition)
          : -1;
      const connected = connectedPorts(event, this.assembly);
      const available = availablePorts(event, this.assembly, this.selected);
      const selectedColors = new Map<
        CupPort,
        { color: string; center: Position }
      >();
      const center = (port: CupPort, index: number) =>
        add(
          {
            x: (port.from.x + port.to.x) / 2,
            y: (port.from.y + port.to.y) / 2,
          },
          this.assembly.positions[index],
        );
      let colorIndex = 0;
      for (const index of this.selected) {
        for (const port of event.blocks[index].ports) {
          const color = testStartColors[colorIndex++ % testStartColors.length];
          if (
            available.has(port) &&
            !connected.has(port) &&
            event.blocks.some(
              (block, targetIndex) =>
                !this.selected.has(targetIndex) &&
                block.ports.some(
                  (target) =>
                    available.has(target) &&
                    !connected.has(target) &&
                    canPassBetween(port, target),
                ),
            )
          )
            selectedColors.set(port, { color, center: center(port, index) });
        }
      }
      event.blocks.forEach((block, index) => {
        const position = this.assembly.positions[index];
        const selected = this.selected.has(index);
        const isHovered = !selected && hovered === index;
        const { min, max } = block.footprint;
        overlays.push({
          type: "rect",
          position: add(min, position),
          width: max.x - min.x,
          height: max.y - min.y,
          strokeColor: selected
            ? uiColors.boundsSelected
            : isHovered
              ? uiColors.boundsHover
              : uiColors.boundsIdle,
          opacity: selected || isHovered ? 1 : 0.55,
          lineWidth:
            (selected
              ? uiStrokeWidths.boundsSelectedScreen
              : isHovered
                ? uiStrokeWidths.boundsHoverScreen
                : uiStrokeWidths.boundsIdleScreen) / zoom,
          layer: "top",
        });
        for (const port of block.ports) {
          const snapped =
            this.snap &&
            ((index === this.snap.sourceIndex && port === this.snap.source) ||
              (index === this.snap.targetIndex && port === this.snap.target));
          const attached = connected.has(port);
          // Closed sides keep their normal block outline until they join as
          // part of a placement with a passage.
          if (!port.passages.length && !attached) continue;
          let match: string | undefined;
          if (!selected && available.has(port) && !attached) {
            let nearest = Infinity;
            const p = center(port, index);
            for (const [source, style] of selectedColors) {
              if (!canPassBetween(source, port)) continue;
              const distance = Math.hypot(
                p.x - style.center.x,
                p.y - style.center.y,
              );
              if (distance < nearest) {
                nearest = distance;
                match = style.color;
              }
            }
          }
          // An incompatible side has no connector highlight; the rectangle
          // outline still shows the full block.
          if (!snapped && !attached && !selectedColors.has(port) && !match)
            continue;
          const color =
            snapped || attached
              ? uiColors.boundsSelected
              : (selectedColors.get(port)?.color ??
                match ??
                uiColors.boundsHover);
          connectors.push({
            type: "line",
            from: add(port.from, position),
            to: add(port.to, position),
            color,
            width: (snapped ? 5 : selected || match ? 3 : 1.5) / zoom,
            opacity: snapped || selected || match || attached ? 1 : 0.55,
            layer: "top",
          });
        }
      });
      overlays.push(...connectors, ...getIntersectionOverlays(state));
      return overlays;
    }
  };
}
