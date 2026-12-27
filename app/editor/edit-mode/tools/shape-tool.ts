import { getAdjustmentDelta } from "../toolbars/keyboard-shortcuts";
import { Tool, type ToolDraft } from "./tool-interface";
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

  onActivate() {
    if (!this.getState().toolState)
      this.getState().setToolState(defaultShapeState);
  }
  onDeactivate() {
    this.clear();
  }
  clear() {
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
    return !!this.getState().toolState?.start;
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
    const { toolState } = this.getState();
    if (!toolState?.start) return false;
    this.clear();
    return true;
  }
  onKeyDown(event: KeyboardEvent) {
    const { toolState, setToolState } = this.getState();
    if (!toolState) return false;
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
  getCursor() {
    return "crosshair";
  }
  getDrafts(bypass?: boolean): ToolDraft {
    const { state, toolState } = this.getState();
    if (!toolState || (!toolState.start && !state.mouseOnCanvas)) {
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
      // Grass bitmaps depend on world-space size, so composing one per pointer
      // move is expensive and can exhaust mobile canvas/GPU memory.
      draft.simpleGrassPreview = true;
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
    return (this.getDrafts().polygons ?? [])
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
  }
}
