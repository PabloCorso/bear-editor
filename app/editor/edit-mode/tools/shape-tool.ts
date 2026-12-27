import { getAdjustmentDelta } from "../toolbars/keyboard-shortcuts";
import { Tool } from "./tool-interface";
import { defaultTools } from "./default-tools";
import type { EventContext } from "~/editor/helpers/event-handler";
import type { Polygon, Position } from "~/editor/elma-types";
import {
  builtinShapes,
  createShapePolygons,
  isCompositeShape,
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

  onActivate() {
    if (!this.getState().toolState)
      this.getState().setToolState(defaultShapeState);
  }
  onDeactivate() {
    this.clear();
  }
  clear() {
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
  getDrafts(bypass?: boolean): Partial<ShapeContent> {
    const { state, toolState } = this.getState();
    if (!toolState) return {};
    if (!toolState.start && !state.mouseOnCanvas) return {};
    const shape =
      state.customShapes.find((s) => s.id === toolState.shapeId) ??
      builtinShapes.find((shape) => shape.id === toolState.shapeId)?.id;
    if (!shape) return {};
    const anchor = getShapeAnchor(state.shapeAnchors, toolState.shapeId);
    if (typeof shape === "object" && isCompositeShape(shape)) {
      const position =
        toolState.start && toolState.end && this.dragged
          ? this.snapPosition(toolState.end, bypass)
          : (toolState.start ?? this.snapPosition(state.mousePosition, bypass));
      return this.getPlacementContent(shape, position);
    }
    if (toolState.start && toolState.end && this.dragged) {
      return {
        polygons: createShapePolygons({
          shape,
          ...toolState,
          anchor,
          start: toolState.start,
          end: this.snapPosition(toolState.end, bypass),
        }),
      };
    }
    const position =
      toolState.start ?? this.snapPosition(state.mousePosition, bypass);
    if (typeof shape === "object")
      return this.getPlacementContent(shape, position);
    return { polygons: this.getPlacementPolygons(shape, position) };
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
    const translate = (point: Position) => ({
      x: point.x + offset.x,
      y: point.y + offset.y,
    });
    return {
      polygons: item.polygons.map((polygon) => ({
        grass: polygon.grass,
        vertices: polygon.vertices.map(translate),
      })),
      apples: item.apples.map((apple) => ({
        ...apple,
        position: translate(apple.position),
      })),
      killers: item.killers.map(translate),
      flowers: item.flowers.map(translate),
      pictures: item.pictures.map((picture) => ({
        ...picture,
        position: translate(picture.position),
      })),
    };
  }
  getWorldOverlays(): WorldRenderOverlayItem[] {
    const { state } = this.getState();
    return (this.getDrafts().polygons ?? []).flatMap((p) => [
      {
        type: "polyline" as const,
        points: [...p.vertices, p.vertices[0]],
        color: uiColors.boundsSelected,
        width: uiStrokeWidths.boundsSelectedScreen / state.zoom,
        opacity: 0.75,
      },
      ...p.vertices.map((v) => ({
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
