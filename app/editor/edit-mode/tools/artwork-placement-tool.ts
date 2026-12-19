import type { EditorStore } from "~/editor/editor-store";
import type { Picture, Position } from "~/editor/elma-types";
import type { EventContext } from "~/editor/helpers/event-handler";
import { EOL_LEVEL_LIMITS } from "~/editor/helpers/level-limits";
import { uiColors } from "~/editor/constants";
import type { WorldRenderOverlayItem } from "~/editor/render/world-scene";
import { Tool, type PlacementPropertiesMenuState } from "./tool-interface";
import type { EditorHistoryActionKind } from "~/editor/history/editor-history-actions";

export type ArtworkMode = "stamp" | "line" | "draw";
export const artworkModes = [
  { value: "stamp", label: "Stamp" },
  { value: "line", label: "Line" },
  { value: "draw", label: "Draw" },
] as const;
export const artworkAnchors = [
  "Top left",
  "Top",
  "Top right",
  "Left",
  "Center",
  "Right",
  "Bottom left",
  "Bottom",
  "Bottom right",
] as const;
export const DEFAULT_ARTWORK_ANCHOR = 4;
export const DEFAULT_ARTWORK_SPACING = 50;
export const MIN_ARTWORK_SPACING = 5;
export const MAX_ARTWORK_SPACING = 200;

export type ArtworkPlacementState = PlacementPropertiesMenuState & {
  mode?: ArtworkMode;
  spacing?: number;
  anchor?: number;
  stroke?: Position[];
};

export function adjustArtworkSpacing(
  spacing: number | undefined,
  delta: number,
) {
  return Math.max(
    MIN_ARTWORK_SPACING,
    Math.min(
      MAX_ARTWORK_SPACING,
      (spacing ?? DEFAULT_ARTWORK_SPACING) + delta * 5,
    ),
  );
}

export function cycleArtworkAnchor(anchor: number | undefined, delta: number) {
  return (
    ((anchor ?? DEFAULT_ARTWORK_ANCHOR) + delta + artworkAnchors.length) %
    artworkAnchors.length
  );
}

type Dimensions = { width: number; height: number };
const distance = (a: Position, b: Position) => Math.hypot(b.x - a.x, b.y - a.y);

// Sample by world distance rather than pointer event frequency. Preserve
// explicit line vertices; freehand samples follow the accumulated arc length.
export function sampleArtworkStroke(
  points: Position[],
  step: number,
  mode: ArtworkMode,
  limit: number,
): Position[] {
  if (!points.length || limit <= 0 || !Number.isFinite(step) || step <= 0)
    return [];
  const result = [points[0]];
  let untilNext = step;
  const append = (point: Position) => {
    if (distance(result[result.length - 1], point) > 1e-8) result.push(point);
  };
  for (let i = 1; i < points.length && result.length < limit; i++) {
    const a = points[i - 1],
      b = points[i];
    const length = distance(a, b);
    if (!length) continue;
    for (
      let offset = untilNext;
      offset <= length && result.length < limit;
      offset += step
    ) {
      append({
        x: a.x + ((b.x - a.x) * offset) / length,
        y: a.y + ((b.y - a.y) * offset) / length,
      });
    }
    untilNext =
      mode === "line"
        ? step
        : step - ((((length - untilNext) % step) + step) % step);
    if (mode === "line" && result.length < limit) append(b);
  }
  if (result.length < limit) append(points[points.length - 1]);
  // A closed outline should not stamp its starting point twice.
  if (
    result.length > 1 &&
    distance(result[0], result[result.length - 1]) < 1e-8
  )
    result.pop();
  return result;
}

export abstract class ArtworkPlacementTool<
  T extends ArtworkPlacementState,
> extends Tool<T> {
  private resolveDimensions: (picture: Picture) => Dimensions | null = () =>
    null;
  private dragging = false;

  constructor(store: EditorStore) {
    super(store);
  }
  protected abstract createPicture(
    toolState: T,
    position: Position,
  ): Picture | null;
  protected abstract readonly placementAction: EditorHistoryActionKind;

  setPictureDimensionsResolver(
    resolver: (picture: Picture) => Dimensions | null,
  ) {
    this.resolveDimensions = resolver;
  }
  clear() {
    this.dragging = false;
    this.getState().setToolState({
      stroke: undefined,
      propertiesMenu: undefined,
    } as Partial<T>);
  }
  onDeactivate() {
    this.clear();
  }
  isInteracting() {
    return !!this.getState().toolState?.stroke?.length;
  }

  onRightClick(event: MouseEvent, context: EventContext) {
    const { state, toolState, setToolState } = this.getState();
    if (toolState?.stroke?.length) {
      this.clear();
      return true;
    }
    if (!toolState || !this.createPicture(toolState, context.worldPos))
      return false;
    state.actions.setToolMenuOpen(false);
    setToolState({
      propertiesMenu: {
        clientPosition: { x: event.clientX, y: event.clientY },
        worldPosition: context.worldPos,
      },
    } as Partial<T>);
    return true;
  }

  onPointerDown(event: PointerEvent, context: EventContext) {
    if (event.button !== 0) return false;
    const { state, toolState, setToolState } = this.getState();
    if (toolState?.propertiesMenu) {
      setToolState({ propertiesMenu: undefined } as Partial<T>);
      return true;
    }
    if (!toolState) return false;
    const point =
      toolState.mode === "draw"
        ? context.worldPos
        : this.snapPosition(context.worldPos, event.altKey);
    const picture = this.createPicture(toolState, point);
    if (!picture) return false;
    const mode = toolState.mode ?? "stamp";
    if (mode === "stamp") {
      this.edit(this.placementAction, () => state.actions.addPicture(picture));
      return true;
    }
    if (!this.resolveDimensions(picture)) return true;
    const stroke = toolState.stroke;
    if (stroke?.length) {
      if (mode === "line") {
        const first = stroke[0];
        const closed =
          stroke.length >= 3 &&
          distance(stroke[stroke.length - 1], first) < 1e-8;
        if (!closed) {
          const next =
            stroke.length >= 3 && distance(first, point) * state.zoom <= 8
              ? first
              : point;
          if (distance(stroke[stroke.length - 1], next) > 1e-8)
            setToolState({ stroke: [...stroke, next] } as Partial<T>);
        }
      }
      return true;
    }
    this.dragging = true;
    setToolState({ stroke: [point] } as Partial<T>);
    return true;
  }

  onPointerMove(event: PointerEvent, context: EventContext) {
    const { state, toolState, setToolState } = this.getState();
    const stroke = toolState?.stroke;
    if (!this.dragging || !stroke?.length) return false;
    const mode = toolState?.mode;
    const point =
      mode === "draw"
        ? context.worldPos
        : this.snapPosition(context.worldPos, event.altKey);
    if (mode === "line") {
      setToolState({ stroke: [stroke[0], point] } as Partial<T>);
    } else if (
      mode === "draw" &&
      distance(stroke[stroke.length - 1], point) * state.zoom >= 2
    ) {
      setToolState({ stroke: [...stroke, point] } as Partial<T>);
    }
    return true;
  }

  onPointerUp(event: PointerEvent, context: EventContext) {
    if (event.type === "pointercancel") {
      this.clear();
      return true;
    }
    if (!this.dragging) return false;
    this.onPointerMove(event, context);
    const { toolState, setToolState } = this.getState();
    const stroke = toolState?.stroke;
    if (toolState?.mode === "draw" && stroke?.length) {
      const end = context.worldPos;
      if (distance(stroke[stroke.length - 1], end) > 1e-8)
        setToolState({ stroke: [...stroke, end] } as Partial<T>);
    } else if (stroke?.length === 2 && distance(stroke[0], stroke[1]) < 1e-8) {
      setToolState({ stroke: [stroke[0]] } as Partial<T>);
    }
    this.dragging = false;
    return true;
  }

  onKeyDown(event: KeyboardEvent) {
    const { toolState, setToolState } = this.getState();
    if (
      !toolState?.mode ||
      toolState.mode === "stamp" ||
      event.metaKey ||
      event.ctrlKey ||
      event.altKey ||
      event.isComposing
    )
      return false;
    if (event.key === "Escape" && this.isInteracting()) this.clear();
    else if (event.key === "Enter" && this.isInteracting() && !event.shiftKey)
      this.commitStroke();
    else if (["+", "=", "-", "_"].includes(event.key))
      setToolState({
        spacing: adjustArtworkSpacing(
          toolState.spacing,
          ["-", "_"].includes(event.key) ? -1 : 1,
        ),
      } as Partial<T>);
    else if (["[", "]"].includes(event.key))
      setToolState({
        anchor: cycleArtworkAnchor(
          toolState.anchor,
          event.key === "[" ? -1 : 1,
        ),
      } as Partial<T>);
    else return false;
    event.preventDefault();
    return true;
  }

  getStrokePreview() {
    const { state, toolState } = this.getState();
    if (!toolState?.stroke?.length) return null;
    const picture = this.createPicture(toolState, toolState.stroke[0]);
    const size = picture && this.resolveDimensions(picture);
    if (!picture || !size)
      return { pictures: [], error: "Artwork is unavailable" };
    const anchor = toolState.anchor ?? DEFAULT_ARTWORK_ANCHOR;
    const step =
      (Math.min(size.width, size.height) *
        (toolState.spacing ?? DEFAULT_ARTWORK_SPACING)) /
      100;
    const remaining = Math.max(
      0,
      EOL_LEVEL_LIMITS.pictures - state.pictures.length,
    );
    const points = sampleArtworkStroke(
      toolState.stroke,
      step,
      toolState.mode ?? "line",
      remaining + 2,
    );
    const pictures = points.slice(0, remaining).map((point) => ({
      ...picture,
      position: {
        x: point.x - (size.width * (anchor % 3)) / 2,
        y: point.y - (size.height * Math.floor(anchor / 3)) / 2,
      },
    }));
    return {
      pictures,
      error: points.length > remaining ? "Picture limit exceeded" : undefined,
    };
  }

  commitStroke() {
    const preview = this.getStrokePreview();
    if (!preview?.pictures.length || preview.error || this.dragging) return;
    const { state } = this.getState();
    this.edit(this.placementAction, () =>
      state.actions.setPictures([...state.pictures, ...preview.pictures]),
    );
    this.clear();
  }

  getDrafts() {
    const { state, toolState } = this.getState();
    if (!toolState) return {};
    if (toolState.stroke?.length)
      return {
        pictures: this.getStrokePreview()?.pictures ?? [],
        showPictureBounds: false,
      };
    if (!state.mouseOnCanvas && !toolState.propertiesMenu) return {};
    const cursor =
      toolState.propertiesMenu?.worldPosition ?? state.mousePosition;
    const point =
      toolState.mode === "draw" ? cursor : this.snapPosition(cursor);
    const picture = this.createPicture(toolState, point);
    if (!picture) return {};
    if (toolState.mode && toolState.mode !== "stamp") {
      const size = this.resolveDimensions(picture);
      if (!size) return {};
      const anchor = toolState.anchor ?? DEFAULT_ARTWORK_ANCHOR;
      picture.position = {
        x: point.x - (size.width * (anchor % 3)) / 2,
        y: point.y - (size.height * Math.floor(anchor / 3)) / 2,
      };
    }
    return { pictures: [picture] };
  }

  getWorldOverlays(): WorldRenderOverlayItem[] {
    const { state, toolState } = this.getState();
    const stroke = toolState?.stroke;
    if (!stroke?.length) return [];
    return [
      {
        type: "polyline",
        points: stroke,
        color: uiColors.boundsSelected,
        width: 1 / state.zoom,
        layer: "top",
      },
      ...(toolState?.mode === "line"
        ? stroke
        : [stroke[0], stroke[stroke.length - 1]]
      ).map((point) => ({
        type: "rect" as const,
        position: { x: point.x - 3 / state.zoom, y: point.y - 3 / state.zoom },
        width: 6 / state.zoom,
        height: 6 / state.zoom,
        strokeColor: uiColors.boundsSelected,
        fillColor: uiColors.vertexDraftPointFill,
        lineWidth: 1 / state.zoom,
        layer: "top" as const,
      })),
    ];
  }
}
