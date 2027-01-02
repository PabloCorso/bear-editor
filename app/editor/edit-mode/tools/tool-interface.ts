import { snapGridTranslation, snapToGrid } from "~/editor/grid";
import { preserveLockedCoordinate } from "~/editor/helpers/axis-lock";
import type { EventContext } from "~/editor/helpers/event-handler";
import type { EditorStore } from "~/editor/editor-store";
import type { Apple, Picture, Polygon, Position } from "~/editor/elma-types";
import type { WorldRect } from "~/editor/render/world-geometry";
import type { WorldRenderOverlayItem } from "~/editor/render/world-scene";
import type { ToolMeta } from "./default-tools";
import type { EditorHistoryActionKind } from "~/editor/history/editor-history-actions";

export type ToolState<T = unknown> = Record<string, T>;
export type ToolCursor = string;

export type PlacementPropertiesMenuState = {
  propertiesMenu?: {
    clientPosition: Position;
    worldPosition: Position;
  };
};

export type ToolDraft = {
  polygons?: Polygon[];
  polygonOpacity?: number;
  // Complete terrain replacement for non-destructive boolean previews.
  replacementPolygons?: Polygon[];
  // Full object/artwork lists for a non-destructive replacement preview.
  replacementContent?: {
    pictures: Picture[];
    apples: Apple[];
    killers: Position[];
    flowers: Position[];
  };
  hiddenPolygons?: Polygon[];
  apples?: Apple[];
  killers?: Position[];
  flowers?: Position[];
  start?: Position;
  pictures?: Picture[];
  showPictureBounds?: boolean;
};

export abstract class Tool<T extends ToolState = ToolState> {
  abstract readonly meta: ToolMeta;

  constructor(protected store: EditorStore) {}

  protected getState() {
    const state = this.store.getState();
    const toolState = state.actions.getToolState<T>(this.meta.id);
    const setToolState = (toolStatePatch: Partial<T>) => {
      state.actions.setToolState<T>(this.meta.id, toolStatePatch);
    };
    return { state, toolState, setToolState };
  }

  /** Group all content and selection changes made by one completed action. */
  protected edit<R>(kind: EditorHistoryActionKind, mutate: () => R): R {
    return this.store.history.execute({ kind, toolId: this.meta.id }, mutate);
  }

  /** For live edits spanning events. Draft-only tools commit with edit(). */
  protected beginEdit(kind: EditorHistoryActionKind) {
    return this.store.history.begin({ kind, toolId: this.meta.id });
  }

  cancelInteraction(): void {
    this.clear?.();
  }

  protected snapPosition(position: Position, bypass?: boolean): Position {
    const state = this.store.getState();
    return (bypass ?? state.gridSnapBypassed)
      ? position
      : preserveLockedCoordinate(
          snapToGrid(position, state.grid),
          position,
          state.axisLock,
        );
  }

  // Keep one anchor for the whole operation so relative geometry is preserved.
  protected snapTranslation(
    anchor: Position,
    delta: Position,
    bypass?: boolean,
  ): Position {
    const state = this.store.getState();
    return (bypass ?? state.gridSnapBypassed)
      ? delta
      : preserveLockedCoordinate(
          snapGridTranslation(anchor, delta, state.grid),
          delta,
          state.axisLock,
        );
  }

  // Lifecycle
  onActivate?(variant?: string): void;
  onDeactivate?(): void;
  clear?(): void;

  // Event handling - return true if event was consumed
  onPointerDown?(event: PointerEvent, context: EventContext): boolean;
  onPointerMove?(event: PointerEvent, context: EventContext): boolean;
  onPointerUp?(event: PointerEvent, context: EventContext): boolean;
  onKeyUp?(event: KeyboardEvent, context: EventContext): boolean;
  onKeyDown?(event: KeyboardEvent, context: EventContext): boolean;
  onRightClick?(event: MouseEvent, context: EventContext): boolean;
  getCursor?(context: EventContext): ToolCursor | undefined;
  isInteracting?(): boolean;

  getWorldOverlays?(options: {
    viewportRect: WorldRect;
    modifierPressed?: boolean;
    hideBounds?: boolean;
  }): WorldRenderOverlayItem[];

  // Draft elements for previewing while using the tool
  getDrafts?(): ToolDraft;
}
