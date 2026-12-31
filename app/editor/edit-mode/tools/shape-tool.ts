import { getAdjustmentDelta } from "../toolbars/keyboard-shortcuts";
import { Tool, type ToolDraft } from "./tool-interface";
import { checkModifierKey } from "~/utils/misc";
import {
  getTransformBounds,
  type TransformHandle,
} from "~/editor/helpers/selection-transform";
import type { HistoryTransaction } from "~/editor/history/transaction-history";
import type { SelectToolState } from "./select-tool";
import { SelectionMutations } from "./selection-mutations";
import { SelectionVisibility } from "./selection-visibility";
import type { PictureDimensionsResolver } from "./area-selection";
import {
  TransformSession,
  getTransformGeometry,
  type TransformFrame,
} from "./transform-session";
import {
  getTransformCursor,
  getTransformOverlays,
  getTransformTarget,
} from "./transform-controls";
import { defaultTools } from "./default-tools";
import type { EventContext } from "~/editor/helpers/event-handler";
import type { Polygon, Position } from "~/editor/elma-types";
import {
  builtinShapes,
  createShapePolygons,
  isResizableShape,
  resizeShapeContent,
  transformShapeContent,
  shapeContentBounds,
  normalizeShapeContent,
  getShapeAnchor,
  DEFAULT_SHAPE_SIZE,
  DEFAULT_ARROW_ASPECT_RATIO,
  DEFAULT_ELLIPSE_VERTICES,
  DEFAULT_STAR_POINTS,
  DEFAULT_STAR_INNER_RADIUS,
  MAX_SHAPE_POINTS,
  type BuiltinShape,
  type CustomShape,
  type ShapeContent,
} from "~/editor/helpers/shapes";
import {
  uiColors,
  uiStrokeWidths,
  uiSelectionHandle,
} from "~/editor/constants";
import { placementAnchors } from "~/editor/helpers/placement-anchor";
import type { WorldRenderOverlayItem } from "~/editor/render/world-scene";
import { reusePolygonTriangulation } from "~/editor/render/webgl-geometry";
import {
  isPointVisible,
  isPolygonVisible,
} from "~/editor/render/world-derived-data-cache";
import type { WorldRect } from "~/editor/render/world-geometry";

export type ShapeToolState = {
  shapeId: string;
  ellipseVertices: number;
  starPoints: number;
  starInnerRadius: number;
  start?: Position;
  end?: Position;
  constrain?: boolean;
};
export const defaultShapeState: ShapeToolState = {
  shapeId: "ellipse",
  ellipseVertices: DEFAULT_ELLIPSE_VERTICES,
  starPoints: DEFAULT_STAR_POINTS,
  starInnerRadius: DEFAULT_STAR_INNER_RADIUS,
};

export class ShapeTool extends Tool<ShapeToolState> {
  readonly meta = defaultTools.shape;
  private pointerDown?: Position;
  private dragged = false;
  private draftCache?: { key: unknown[]; draft: ToolDraft };

  // The last placement is a transform target, not the editor's selection.
  private placed?: { selection: SelectToolState; frame: TransformFrame };
  private transform?: {
    session: TransformSession;
    start: Position;
    edit: HistoryTransaction;
    changed: boolean;
  };
  private pictureDimensionsResolver: PictureDimensionsResolver = () => null;
  private readonly mutations = new SelectionMutations(() => {
    const target = this.placed;
    return target
      ? {
          state: this.store.getState(),
          selection: target.selection,
          updateSelection: (patch) => {
            target.selection = { ...target.selection, ...patch };
          },
        }
      : null;
  });

  setPictureDimensionsResolver(resolver: PictureDimensionsResolver) {
    this.pictureDimensionsResolver = resolver;
  }

  private getPlacedFrame(): TransformFrame | undefined {
    if (this.transform) return this.transform.session.previewFrame;
    const target = this.placed;
    if (!target) return;
    const { state } = this.getState();
    const visibility = new SelectionVisibility(state);
    const polygons = new Set(
      target.selection.selectedVertices.map(({ polygon }) => polygon),
    );
    // Discard the entire target if it was changed externally or a member is hidden/locked.
    if (
      [...polygons].some(
        (polygon) =>
          !state.polygons.includes(polygon) ||
          !visibility.polygonSelectable(polygon),
      ) ||
      target.selection.selectedObjects.some(
        (object) => !visibility.objectSelectable(object),
      ) ||
      target.selection.selectedPictures.some((position) => {
        const picture = state.pictures.find(
          (item) => item.position === position,
        );
        return !picture || !visibility.pictureSelectable(picture);
      })
    ) {
      this.placed = undefined;
      return;
    }
    return target.frame;
  }

  private getPlacedTarget(position: Position) {
    const frame = this.getPlacedFrame();
    return frame
      ? getTransformTarget(frame, position, this.store.getState().zoom)
      : null;
  }

  private startTransform(handle: TransformHandle | "rotate", start: Position) {
    const target = this.placed;
    if (!target) return;
    const geometry = getTransformGeometry(
      this.store.getState(),
      target.selection,
      this.pictureDimensionsResolver,
    );
    const edit = this.beginEdit(
      handle === "rotate" ? "shape.rotate" : "shape.resize",
    );
    if (!edit.active) return;
    this.transform = {
      session: new TransformSession({
        frame: target.frame,
        handle,
        points: geometry.points.map((point) => ({ ...point })),
        artifacts: geometry.artifacts,
        selection: target.selection,
      }),
      start,
      edit,
      changed: false,
    };
  }

  private updateTransform(event: PointerEvent, position: Position) {
    const drag = this.transform;
    if (!drag?.edit.active) return;
    drag.session.update(position, {
      startPosition: drag.start,
      constrain: checkModifierKey(event),
      snapTranslation: (anchor, delta) =>
        this.snapTranslation(anchor, delta, event.altKey),
    });
    const positions = drag.session.getPositions();
    const changed = positions.some(
      (point, index) =>
        Math.hypot(
          point.x - drag.session.points[index].x,
          point.y - drag.session.points[index].y,
        ) > 1e-9,
    );
    if (changed || drag.changed)
      drag.edit.update(() => drag.session.apply(this.mutations, positions));
    drag.changed = changed;
  }

  private finishTransform(complete: boolean) {
    const drag = this.transform;
    if (!drag) return;
    this.transform = undefined;
    if (complete && drag.changed && drag.edit.active && this.placed) {
      drag.edit.complete();
      this.placed.frame = drag.session.previewFrame;
    } else {
      drag.edit.cancel();
      if (this.placed) this.placed.selection = drag.session.selection;
    }
  }

  onActivate() {
    if (!this.getState().toolState)
      this.getState().setToolState(defaultShapeState);
  }
  onDeactivate() {
    this.clear();
  }
  clear() {
    this.finishTransform(false);
    this.placed = undefined;
    this.draftCache = undefined;
    this.pointerDown = undefined;
    this.dragged = false;
    this.getState().setToolState({
      start: undefined,
      end: undefined,
      constrain: false,
    });
  }
  isInteracting() {
    return !!this.transform || !!this.getState().toolState?.start;
  }
  selectShape(shapeId: string) {
    this.clear();
    this.getState().setToolState({ shapeId });
  }
  saveShape(content: ShapeContent) {
    const normalized = normalizeShapeContent(content);
    if (!normalized) return false;
    const { state } = this.getState();
    const id = crypto.randomUUID();
    const names = new Set(state.customShapes.map((s) => s.name));
    let number = 1;
    while (names.has(`Shape ${number}`)) number++;
    state.actions.setCustomShapes([
      ...state.customShapes,
      { id, name: `Shape ${number}`, ...normalized },
    ]);
    state.actions.activateTool(this.meta.id);
    this.selectShape(id);
    return true;
  }
  adjustOption(
    field: "ellipseVertices" | "starPoints" | "starInnerRadius",
    delta: number,
  ) {
    const { toolState, setToolState } = this.getState();
    setToolState({
      [field]: Math.max(
        field === "starInnerRadius" ? 1 : 3,
        Math.min(
          field === "starInnerRadius" ? 99 : MAX_SHAPE_POINTS,
          (toolState ?? defaultShapeState)[field] + delta,
        ),
      ),
    });
  }
  onPointerDown(event: PointerEvent, context: EventContext) {
    if (event.button !== 0) return false;
    const handle = this.getPlacedTarget(context.worldPos);
    if (handle) {
      this.startTransform(handle, context.worldPos);
      return true;
    }
    this.placed = undefined;
    const { setToolState } = this.getState();
    this.pointerDown = { x: context.screenX, y: context.screenY };
    this.dragged = false;
    setToolState({
      start: this.snapPosition(context.worldPos, event.altKey),
      end: context.worldPos,
      constrain: event.shiftKey,
    });
    return true;
  }
  onPointerMove(event: PointerEvent, context: EventContext) {
    if (this.transform) {
      this.updateTransform(event, context.worldPos);
      return true;
    }
    const { toolState, setToolState } = this.getState();
    if (!toolState?.start) return false;
    if (
      this.pointerDown &&
      Math.hypot(
        context.screenX - this.pointerDown.x,
        context.screenY - this.pointerDown.y,
      ) >= 4
    )
      this.dragged = true;
    setToolState({
      end: context.worldPos,
      constrain: event.shiftKey,
    });
    return true;
  }
  onPointerUp(event: PointerEvent, context: EventContext) {
    if (this.transform) {
      const complete = event.type !== "pointercancel";
      if (complete) this.updateTransform(event, context.worldPos);
      this.finishTransform(complete);
      return true;
    }
    if (event.type === "pointercancel") {
      this.clear();
      return true;
    }
    if (!this.pointerDown) return false;
    this.onPointerMove(event, context);
    this.commit(event.altKey);
    return true;
  }
  onRightClick() {
    if (this.transform) {
      this.finishTransform(false);
      return true;
    }
    const { toolState } = this.getState();
    if (!toolState?.start) return false;
    this.clear();
    return true;
  }
  onKeyDown(event: KeyboardEvent) {
    const { toolState, setToolState } = this.getState();
    if (!toolState) return false;
    if (this.transform) {
      if (event.key === "Escape") this.finishTransform(false);
      event.preventDefault();
      return true;
    }
    if (event.key === "Escape" && toolState.start) {
      this.clear();
      return true;
    }
    if (event.key === "Shift") {
      setToolState({ constrain: true });
      return false;
    }
    if (
      event.metaKey ||
      (event.ctrlKey && !event.getModifierState("AltGraph")) ||
      event.isComposing
    )
      return false;
    const primary = getAdjustmentDelta(event.key, "primary");
    const secondary = getAdjustmentDelta(event.key, "secondary");
    if (primary && ["ellipse", "star"].includes(toolState.shapeId)) {
      this.adjustOption(
        toolState.shapeId === "ellipse" ? "ellipseVertices" : "starPoints",
        primary,
      );
    } else if (secondary && toolState.shapeId === "star") {
      this.adjustOption("starInnerRadius", secondary);
    } else return false;
    event.preventDefault();
    return true;
  }
  onKeyUp(event: KeyboardEvent) {
    if (event.key !== "Shift") return false;
    this.getState().setToolState({ constrain: false });
    return false;
  }
  getCursor(context: EventContext) {
    const frame = this.getPlacedFrame();
    if (!frame) return "crosshair";
    return (
      getTransformCursor(
        frame,
        this.transform?.session.handle ??
          this.getPlacedTarget(context.worldPos),
        this.transform?.start ?? context.worldPos,
        this.transform?.session.frame,
      ) ?? "crosshair"
    );
  }
  getDrafts(bypass?: boolean): ToolDraft {
    const { state, toolState } = this.getState();
    if (
      !toolState ||
      this.transform ||
      (!toolState.start &&
        (!state.mouseOnCanvas || this.getPlacedTarget(state.mousePosition)))
    ) {
      this.draftCache = undefined;
      return {};
    }
    const shape =
      state.customShapes.find((s) => s.id === toolState.shapeId) ??
      builtinShapes.find((shape) => shape.id === toolState.shapeId)?.id;
    if (!shape) return {};
    const anchor = getShapeAnchor(state.shapeAnchors, toolState.shapeId);
    const resizing = Boolean(toolState.start && toolState.end && this.dragged);
    const position = resizing
      ? this.snapPosition(toolState.end!, bypass)
      : (toolState.start ?? this.snapPosition(state.mousePosition, bypass));
    const key = [
      shape,
      anchor,
      resizing,
      position.x,
      position.y,
      toolState.start?.x,
      toolState.start?.y,
      toolState.constrain,
      toolState.ellipseVertices,
      toolState.starPoints,
      toolState.starInnerRadius,
    ];
    // The scene, overlays and collaboration all request the same draft.
    // Reuse geometry (and its render caches) until the placement really changes.
    if (
      this.draftCache &&
      key.every((value, index) => value === this.draftCache!.key[index])
    )
      return this.draftCache.draft;

    let draft: ToolDraft;
    if (typeof shape === "object") {
      draft =
        resizing && isResizableShape(shape)
          ? (resizeShapeContent({
              shape,
              anchor,
              start: toolState.start!,
              end: position,
              constrain: !!toolState.constrain,
            }) ?? {})
          : this.getPlacementContent(shape, position);
      // Translation and positive scaling preserve triangle indices.
      draft.polygons?.forEach((polygon, index) => {
        if (!polygon.grass)
          reusePolygonTriangulation(
            polygon.vertices,
            shape.polygons[index].vertices,
          );
      });
    } else {
      draft = {
        polygons: resizing
          ? createShapePolygons({
              shape,
              ...toolState,
              anchor,
              start: toolState.start!,
              end: position,
            })
          : this.getPlacementPolygons(shape, position),
      };
    }
    this.draftCache = { key, draft };
    return draft;
  }

  private getPlacementPolygons(
    shape: BuiltinShape,
    position: Position,
  ): Polygon[] {
    const { state, toolState } = this.getState();
    const anchor = getShapeAnchor(state.shapeAnchors, shape);
    const { x, y } = placementAnchors.find((item) => item.value === anchor)!;
    const width = DEFAULT_SHAPE_SIZE;
    const height = width / (shape === "arrow" ? DEFAULT_ARROW_ASPECT_RATIO : 1);
    const start = { x: position.x - x * width, y: position.y - y * height };
    return createShapePolygons({
      ...toolState,
      shape,
      start,
      end: { x: start.x + width, y: start.y + height },
    });
  }
  private getPlacementContent(
    item: CustomShape,
    position: Position,
  ): ShapeContent {
    const bounds = shapeContentBounds(item);
    const anchor = getShapeAnchor(this.getState().state.shapeAnchors, item.id);
    const { x, y } = placementAnchors.find((entry) => entry.value === anchor)!;
    const offset = {
      x: position.x - bounds.minX - bounds.width * x,
      y: position.y - bounds.minY - bounds.height * y,
    };
    return transformShapeContent(item, (point) => ({
      x: point.x + offset.x,
      y: point.y + offset.y,
    }));
  }

  getWorldOverlays({
    viewportRect,
  }: {
    viewportRect: WorldRect;
  }): WorldRenderOverlayItem[] {
    const { state } = this.getState();
    const frame = this.getPlacedFrame();
    const transformOverlays = frame
      ? getTransformOverlays(
          frame,
          state.zoom,
          this.transform?.session.handle ??
            (state.mouseOnCanvas
              ? this.getPlacedTarget(state.mousePosition)
              : null),
        )
      : [];
    const placementOverlays = (this.getDrafts().polygons ?? [])
      .filter((polygon) => isPolygonVisible(polygon, viewportRect))
      .flatMap((p) => [
        {
          type: "polyline" as const,
          points: p.vertices,
          closed: true,
          color: uiColors.boundsSelected,
          width: uiStrokeWidths.boundsSelectedScreen / state.zoom,
          opacity: 0.75,
        },
        ...p.vertices
          .filter((v) => isPointVisible(v, viewportRect))
          .map((v) => ({
            type: "rect" as const,
            position: {
              x: v.x - uiSelectionHandle.halfWidthPx / state.zoom,
              y: v.y - uiSelectionHandle.halfWidthPx / state.zoom,
            },
            width: (uiSelectionHandle.halfWidthPx * 2) / state.zoom,
            height: (uiSelectionHandle.halfWidthPx * 2) / state.zoom,
            fillColor: uiColors.vertexDraftPointFill,
            strokeColor: uiColors.vertexDraftPointStroke,
            lineWidth: 1 / state.zoom,
            layer: "top" as const,
          })),
      ]);
    return [...placementOverlays, ...transformOverlays];
  }
  private commit(bypass?: boolean) {
    const drafts = this.getDrafts(bypass);
    const { state } = this.getState();
    if (
      !drafts.polygons?.length &&
      !drafts.apples?.length &&
      !drafts.killers?.length &&
      !drafts.flowers?.length &&
      !drafts.pictures?.length
    )
      return this.clear();
    this.edit("shape.place", () =>
      this.store.setState({
        polygons: [...state.polygons, ...(drafts.polygons ?? [])],
        apples: [...state.apples, ...(drafts.apples ?? [])],
        killers: [...state.killers, ...(drafts.killers ?? [])],
        flowers: [...state.flowers, ...(drafts.flowers ?? [])],
        pictures: [...state.pictures, ...(drafts.pictures ?? [])],
      }),
    );
    this.clear();
    const selection: SelectToolState = {
      selectedVertices: (drafts.polygons ?? []).flatMap((polygon) =>
        polygon.vertices.map((vertex) => ({ polygon, vertex })),
      ),
      selectedObjects: [
        ...(drafts.apples ?? []).map((apple) => apple.position),
        ...(drafts.killers ?? []),
        ...(drafts.flowers ?? []),
      ],
      selectedPictures: (drafts.pictures ?? []).map(
        (picture) => picture.position,
      ),
      isDragging: false,
    };
    const { points } = getTransformGeometry(
      this.store.getState(),
      selection,
      this.pictureDimensionsResolver,
    );
    const bounds = getTransformBounds(points);
    if (bounds && (bounds.maxX > bounds.minX || bounds.maxY > bounds.minY))
      this.placed = { selection, frame: { bounds, angle: 0 } };
  }
}
