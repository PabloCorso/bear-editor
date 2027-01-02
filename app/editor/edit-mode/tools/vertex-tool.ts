import { getAdjustmentDelta } from "../toolbars/keyboard-shortcuts";
import { layerKindSubject, layerSubjectEnabled } from "~/editor/layer-controls";
import type { SelectTool, SelectToolState } from "./select-tool";
import { SelectionVisibility } from "./selection-visibility";
import { preserveRoomId } from "~/editor/collaboration/identity";
import { Tool } from "./tool-interface";
import type { EventContext } from "~/editor/helpers/event-handler";
import type { EditorState } from "~/editor/editor-state";
import {
  findPolygonEdgeNearPosition,
  findPolygonLineForEditing,
  findPolygonVertexForEditing,
} from "~/editor/helpers/selection-helpers";
import {
  adjustAutoGrassOptions,
  generateAutoGrassPolygons,
} from "~/editor/helpers/auto-grass";
import { mergePipePolygon } from "~/editor/helpers/polygon-boolean";
import {
  createConnectedPipe,
  findPipeEnd,
  type PipeEnd,
  type ConnectedPipe,
} from "~/editor/helpers/pipe-connection";
import { getClosestPointOnLineSegment } from "~/editor/helpers/coordinate-helpers";
import { isPolygonClockwise } from "~/editor/helpers/polygon-helpers";
import {
  colors,
  ELMA_PIXELS_PER_WORLD_UNIT,
  selectionThresholds,
  uiColors,
  uiSelectionHandle,
  uiStrokeWidths,
} from "~/editor/constants";
import type { EditorStore } from "~/editor/editor-store";
import type { EditorHistoryActionKind } from "~/editor/history/editor-history-actions";
import { defaultTools } from "./default-tools";
import type { Polygon, Position } from "~/editor/elma-types";
import {
  isPointVisible,
  isPolygonVisible,
} from "~/editor/render/world-derived-data-cache";
import type { WorldRect } from "~/editor/render/world-geometry";
import type { WorldRenderOverlayItem } from "~/editor/render/world-scene";
import { checkModifierKey } from "~/utils/misc";
import {
  cutAndConnect,
  DEFAULT_CUT_CONNECT_WIDTH_PX,
  MIN_CUT_CONNECT_WIDTH_PX,
  MAX_CUT_CONNECT_WIDTH_PX,
  type CutConnectResult,
} from "~/editor/helpers/cut-and-connect";

import {
  createPipePolygon,
  createBrushPolygons,
  createPipeApples,
  getPipeStart,
  getPipeFlower,
  PIPE_APPLE_MODES,
  type PipeAppleMode,
  DEFAULT_PIPE_APPLE_DISTANCE,
  PIPE_APPLE_DISTANCE_STEP,
  MAX_PIPE_APPLE_DISTANCE,
  DEFAULT_PIPE_APPLE_COUNT,
  MAX_PIPE_APPLE_COUNT,
  DEFAULT_PIPE_WIDTH_PX,
  MIN_PIPE_WIDTH_PX,
  MAX_PIPE_WIDTH_PX,
} from "~/editor/helpers/pipe";

import {
  createFramePolygons,
  isPointInsideFramePolygon,
  FRAME_MODES,
  type FrameMode,
  DEFAULT_FRAME_WIDTH_PX,
  MIN_FRAME_WIDTH_PX,
  MAX_FRAME_WIDTH_PX,
} from "~/editor/helpers/frame";
import {
  createRollerCoasterPolygons,
  DEFAULT_ROLLER_COASTER_WIDTH,
  DEFAULT_ROLLER_COASTER_FRAME_WIDTH_PX,
  MIN_ROLLER_COASTER_WIDTH,
  MAX_ROLLER_COASTER_WIDTH,
  ROLLER_COASTER_WIDTH_STEP,
} from "~/editor/helpers/roller-coaster";
import {
  DEFAULT_SMOOTH_AMOUNT,
  MIN_SMOOTH_AMOUNT,
  MAX_SMOOTH_AMOUNT,
  DEFAULT_SMOOTH_VERTEX_OFFSET,
  MIN_SMOOTH_VERTEX_OFFSET,
  MAX_SMOOTH_VERTEX_OFFSET,
  transformSmoothPolygon,
  getSmoothTargets,
  getSmoothPreviewPaths,
  type SmoothPreviewPath,
  type SmoothTarget,
} from "~/editor/helpers/smooth";
export const DEFAULT_DRAW_EDGE_LENGTH_PX = 90;
export const MIN_DRAW_EDGE_LENGTH_PX = 2;
export const MAX_DRAW_EDGE_LENGTH_PX = 200;

const DEFAULT_VARIANT: VertexToolVariant = "normal";

export type VertexToolVariant =
  | "normal"
  | "grass"
  | "both"
  | "autoGrass"
  | "pipe"
  | "rollerCoaster"
  | "cutConnect"
  | "frame"
  | "draw"
  | "brush"
  | "smooth";

function isFreehandVariant(variant?: VertexToolVariant) {
  return variant === "draw" || variant === "brush";
}

function isPipeVariant(variant?: VertexToolVariant) {
  return variant === "pipe" || variant === "brush";
}

function isPathVariant(variant?: VertexToolVariant) {
  return isPipeVariant(variant) || variant === "rollerCoaster";
}

export type VertexToolState = {
  drawingPolygon: Polygon;
  editingPolygon?: Polygon;
  editPivot?: Position;
  variant?: VertexToolVariant;
  previewAutoGrassAll?: boolean;
  frameMode?: FrameMode;
  frameWidthPx?: number;
  rollerCoasterWidth?: number;
  rollerCoasterFrameWidthPx?: number;
  drawEdgeLengthPx?: number;
  brushEdgeLengthPx?: number;
  brushWidthPx?: number;
  brushAutoMerge?: boolean;
  brushAppleMode?: PipeAppleMode;
  brushAppleDistance?: number;
  brushAppleCount?: number;
  smoothSelection?: {
    targets: SmoothTarget[];
    selection: Pick<
      SelectToolState,
      "selectedVertices" | "selectedObjects" | "selectedPictures"
    >;
  };
  smoothAmount?: number;
  smoothVertexOffset?: number;
  pipeStart?: boolean;
  pipeFlower?: boolean;
  pipeWidthPx?: number;
  pipeAutoMerge?: boolean;
  pipeAppleMode?: PipeAppleMode;
  pipeAppleDistance?: number;
  pipeAppleCount?: number;
  cutConnectWidthPx?: number;
  cutConnectError?: string;
};

export function getPipeToolSettings(state?: VertexToolState) {
  const brush = state?.variant === "brush";
  return {
    pipeWidthPx: brush ? state.brushWidthPx : state?.pipeWidthPx,
    pipeAutoMerge: brush ? state.brushAutoMerge : state?.pipeAutoMerge,
    pipeAppleMode: brush ? state.brushAppleMode : state?.pipeAppleMode,
    pipeAppleDistance: brush
      ? state.brushAppleDistance
      : state?.pipeAppleDistance,
    pipeAppleCount: brush ? state.brushAppleCount : state?.pipeAppleCount,
  };
}

export function getDrawEdgeLength(state?: VertexToolState) {
  return state?.variant === "brush"
    ? state.brushEdgeLengthPx
    : state?.drawEdgeLengthPx;
}

export function canToggleVertexToolDirection(
  toolState?: VertexToolState,
): toolState is VertexToolState {
  return (toolState?.drawingPolygon.vertices.length ?? 0) > 1;
}

export function getToggledVertexToolState(
  toolState: VertexToolState,
): Pick<VertexToolState, "drawingPolygon" | "editPivot"> | null {
  if (!canToggleVertexToolDirection(toolState)) {
    return null;
  }

  if (!toolState.editingPolygon) {
    // New drawings extend from the last point, so swap the chain's endpoints.
    const vertices = [...toolState.drawingPolygon.vertices].reverse();
    return {
      drawingPolygon: { ...toolState.drawingPolygon, vertices },
      editPivot: vertices[vertices.length - 1],
    };
  }

  const pivot =
    toolState.editPivot ??
    toolState.drawingPolygon.vertices[
      toolState.drawingPolygon.vertices.length - 1
    ];
  const pivotIndex = toolState.drawingPolygon.vertices.indexOf(pivot);
  if (pivotIndex === -1) {
    return null;
  }

  const surroundingVertices = [
    ...toolState.drawingPolygon.vertices.slice(pivotIndex + 1),
    ...toolState.drawingPolygon.vertices.slice(0, pivotIndex),
  ];

  return {
    drawingPolygon: {
      ...toolState.drawingPolygon,
      vertices: [pivot, ...surroundingVertices.reverse()],
    },
    editPivot: pivot,
  };
}

export function canClearGrass(state: EditorState): boolean {
  return (
    state.polygons.some((polygon) => polygon.grass) &&
    layerSubjectEnabled(
      state.layerControls.selection,
      layerKindSubject("grassVertices"),
    )
  );
}

export class VertexTool extends Tool<VertexToolState> {
  readonly meta = defaultTools.vertex;

  private frameTarget?: Polygon;
  private framePreviewCache?: {
    target: Polygon;
    width: number;
    mode: FrameMode;
    polygons: Polygon[] | null;
  };
  private frameCandidatesCache?: { polygons: Polygon[]; candidates: Polygon[] };
  private drawPointerStart?: { x: number; y: number };
  private drawDragged = false;
  private drawEndpoint?: Position;
  private smoothCache?: {
    targets: SmoothTarget[];
    amount: number;
    vertexOffset: number;
    previews: {
      source: Polygon;
      polygon: Polygon;
      paths: SmoothPreviewPath[];
      beforeVertexCount: number;
      afterVertexCount: number;
    }[];
  };

  private pipeConnection?: PipeEnd;
  private pipeMergeCache?: {
    state: EditorState;
    connected?: Polygon;
    vertices: Position[];
    result: ReturnType<typeof mergePipePolygon>;
  };
  private pipeCountDigits = "";
  private lastPipeCountDigitAt = 0;
  private cutPointer?: { id: number; x: number; y: number; dragged: boolean };
  private cutPreview?: {
    polygons: Polygon[];
    start: Position;
    end: Position;
    width: number;
    result: CutConnectResult;
  };

  constructor(store: EditorStore) {
    super(store);
  }

  onActivate(variant?: VertexToolVariant): void {
    this.smoothCache = undefined;
    this.cutPointer = undefined;
    this.cutPreview = undefined;
    this.frameTarget = undefined;
    this.resetDrawGesture();
    this.pipeConnection = undefined;
    this.pipeMergeCache = undefined;
    this.pipeCountDigits = "";
    const { toolState, setToolState } = this.getState();
    const nextVariant = variant ?? toolState?.variant ?? DEFAULT_VARIANT;
    setToolState({
      drawingPolygon: { vertices: [], grass: nextVariant === "grass" },
      editPivot: undefined,
      editingPolygon: undefined,
      variant: nextVariant,
      previewAutoGrassAll: false,
      smoothSelection: undefined,
      cutConnectError: undefined,
      pipeStart: false,
      pipeFlower: false,
    });
  }

  onDeactivate(): void {
    this.frameTarget = undefined;
    this.pipeCountDigits = "";
    const finalized = this.finalizeDrawingOrRestore();
    if (!finalized) {
      this.clear();
    }
  }

  isInteracting(): boolean {
    return (
      (this.getState().toolState?.drawingPolygon.vertices.length ?? 0) > 0 ||
      !!this.cutPointer
    );
  }

  clear(): void {
    this.smoothCache = undefined;
    this.cutPointer = undefined;
    this.cutPreview = undefined;
    this.resetDrawGesture();
    this.pipeConnection = undefined;
    this.pipeMergeCache = undefined;
    this.pipeCountDigits = "";
    const { toolState, setToolState } = this.getState();
    // Preserve the current variant when clearing
    const currentVariant = toolState?.variant ?? DEFAULT_VARIANT;
    setToolState({
      drawingPolygon: { vertices: [], grass: currentVariant === "grass" },
      editingPolygon: undefined,
      editPivot: undefined,
      variant: currentVariant,
      previewAutoGrassAll: false,
      smoothSelection: undefined,
      cutConnectError: undefined,
      pipeStart: false,
      pipeFlower: false,
    });
  }

  adjustRollerCoasterWidth(delta: number): void {
    const { toolState, setToolState } = this.getState();
    const width =
      (toolState?.rollerCoasterWidth ?? DEFAULT_ROLLER_COASTER_WIDTH) +
      delta * ROLLER_COASTER_WIDTH_STEP;
    setToolState({
      rollerCoasterWidth: Math.max(
        MIN_ROLLER_COASTER_WIDTH,
        Math.min(MAX_ROLLER_COASTER_WIDTH, Math.round(width * 100) / 100),
      ),
    });
  }

  adjustRollerCoasterFrameWidth(delta: number): void {
    const { toolState, setToolState } = this.getState();
    setToolState({
      rollerCoasterFrameWidthPx: Math.max(
        MIN_FRAME_WIDTH_PX,
        Math.min(
          MAX_FRAME_WIDTH_PX,
          (toolState?.rollerCoasterFrameWidthPx ??
            DEFAULT_ROLLER_COASTER_FRAME_WIDTH_PX) + delta,
        ),
      ),
    });
  }

  cycleFrameMode(): void {
    const { toolState, setToolState } = this.getState();
    const index = FRAME_MODES.indexOf(toolState?.frameMode ?? "inside");
    setToolState({ frameMode: FRAME_MODES[(index + 1) % FRAME_MODES.length] });
  }

  adjustFrameWidth(delta: number): void {
    const { toolState, setToolState } = this.getState();
    setToolState({
      frameWidthPx: Math.max(
        MIN_FRAME_WIDTH_PX,
        Math.min(
          MAX_FRAME_WIDTH_PX,
          (toolState?.frameWidthPx ?? DEFAULT_FRAME_WIDTH_PX) + delta,
        ),
      ),
    });
  }

  private resetDrawGesture(): void {
    this.drawPointerStart = undefined;
    this.drawDragged = false;
    this.drawEndpoint = undefined;
  }

  adjustDrawEdgeLength(delta: number): void {
    const { toolState, setToolState } = this.getState();
    setToolState({
      [toolState?.variant === "brush"
        ? "brushEdgeLengthPx"
        : "drawEdgeLengthPx"]: Math.max(
        MIN_DRAW_EDGE_LENGTH_PX,
        Math.min(
          MAX_DRAW_EDGE_LENGTH_PX,
          (getDrawEdgeLength(toolState) ?? DEFAULT_DRAW_EDGE_LENGTH_PX) + delta,
        ),
      ),
    });
  }

  startSmoothSelection(): boolean {
    const { state } = this.getState();
    if (state.activeToolId !== "select") return false;
    const select = state.actions.getToolState<SelectToolState>("select");
    if (!select) return false;
    const visibility = new SelectionVisibility(state);
    const targets = getSmoothTargets(select.selectedVertices).filter(
      ({ source }) =>
        state.polygons.includes(source) && visibility.polygonSelectable(source),
    );
    if (!targets.length) return false;
    const selection = {
      selectedVertices: select.selectedVertices,
      selectedObjects: select.selectedObjects,
      selectedPictures: select.selectedPictures,
    };
    state.actions.activateTool(this.meta.id, "smooth");
    this.getState().setToolState({ smoothSelection: { targets, selection } });
    return true;
  }

  getSmoothPreviews(position?: Position) {
    const { state, toolState } = this.getState();
    if (toolState?.variant !== "smooth") return [];
    const visibility = new SelectionVisibility(state);
    let targets = toolState.smoothSelection?.targets;
    if (targets) {
      // Do not apply a stale preview if a polygon changed or became unselectable.
      if (
        targets.some(
          ({ source }) =>
            !state.polygons.includes(source) ||
            !visibility.polygonSelectable(source),
        )
      )
        return [];
    } else {
      if (!position && !state.mouseOnCanvas) return [];
      const source = findPolygonEdgeNearPosition(
        position ?? state.mousePosition,
        visibility.selectablePolygons(),
        selectionThresholds.polygonEdge / state.zoom,
      );
      if (!source) return [];
      targets = [{ source }];
    }
    const amount = toolState.smoothAmount ?? DEFAULT_SMOOTH_AMOUNT;
    const vertexOffset =
      toolState.smoothVertexOffset ?? DEFAULT_SMOOTH_VERTEX_OFFSET;
    const cache = this.smoothCache;
    if (
      !cache ||
      cache.amount !== amount ||
      cache.vertexOffset !== vertexOffset ||
      cache.targets.length !== targets.length ||
      targets.some(
        (target, i) =>
          cache.targets[i].source !== target.source ||
          cache.targets[i].selected !== target.selected,
      )
    ) {
      this.smoothCache = {
        targets,
        amount,
        vertexOffset,
        previews: targets.map(({ source, selected }) => {
          const { polygon } = transformSmoothPolygon(
            source,
            amount,
            vertexOffset,
            selected,
          );
          const paths = getSmoothPreviewPaths(source, polygon, selected);
          const beforePaths = getSmoothPreviewPaths(source, source, selected);
          return {
            source,
            polygon,
            paths,
            beforeVertexCount: beforePaths.reduce(
              (sum, path) => sum + path.vertices.length,
              0,
            ),
            afterVertexCount: paths.reduce(
              (sum, path) => sum + path.vertices.length,
              0,
            ),
          };
        }),
      };
    }
    return this.smoothCache!.previews;
  }

  applySmoothSelection(): void {
    const { state, toolState } = this.getState();
    if (toolState?.variant !== "smooth" || !toolState.smoothSelection) return;
    const changed = this.getSmoothPreviews().filter(
      ({ source, polygon }) => source !== polygon,
    );
    if (!changed.length) return;
    const replacements = new Map(
      changed.map(
        ({ source, polygon }) =>
          [source, preserveRoomId(source, polygon)] as const,
      ),
    );
    this.runEdit(() => {
      state.actions.setPolygons(
        state.polygons.map((polygon) => replacements.get(polygon) ?? polygon),
      );
    });
    state.actions.activateTool("select");
  }

  cancelSmoothSelection(): void {
    const { state, toolState } = this.getState();
    const selection = toolState?.smoothSelection?.selection;
    if (!selection) return;
    state.actions.activateTool("select");
    const restored =
      new SelectionVisibility(this.getState().state).reconcile(selection) ??
      selection;
    state.actions.setToolState<SelectToolState>("select", restored);
  }

  adjustSmoothAmount(delta: number): void {
    const { toolState, setToolState } = this.getState();
    setToolState({
      smoothAmount: Math.max(
        MIN_SMOOTH_AMOUNT,
        Math.min(
          MAX_SMOOTH_AMOUNT,
          (toolState?.smoothAmount ?? DEFAULT_SMOOTH_AMOUNT) + delta,
        ),
      ),
    });
  }

  adjustSmoothVertexOffset(delta: number): void {
    const { toolState, setToolState } = this.getState();
    setToolState({
      smoothVertexOffset: Math.max(
        MIN_SMOOTH_VERTEX_OFFSET,
        Math.min(
          MAX_SMOOTH_VERTEX_OFFSET,
          (toolState?.smoothVertexOffset ?? DEFAULT_SMOOTH_VERTEX_OFFSET) +
            delta,
        ),
      ),
    });
  }

  private findFrameTarget(position: Position): Polygon | undefined {
    const { state } = this.getState();
    if (this.frameCandidatesCache?.polygons !== state.polygons) {
      this.frameCandidatesCache = {
        polygons: state.polygons,
        candidates: state.polygons
          .filter((polygon) => !polygon.grass)
          .sort((a, b) => frameTargetArea(a) - frameTargetArea(b)),
      };
    }
    const access = new SelectionVisibility(state);
    const candidates = this.frameCandidatesCache.candidates.filter((polygon) =>
      access.polygonSelectable(polygon),
    );
    return (
      findPolygonEdgeNearPosition(
        position,
        candidates,
        selectionThresholds.polygonEdge / state.zoom,
      ) ??
      candidates.find((polygon) =>
        isPointInsideFramePolygon(position, polygon.vertices),
      )
    );
  }

  private getFramePreview() {
    const { state, toolState } = this.getState();
    // Keep the last hovered target while operating the bottom-left controls.
    const target = state.mouseOnCanvas
      ? this.findFrameTarget(state.mousePosition)
      : this.frameTarget;
    if (
      !target ||
      !state.polygons.includes(target) ||
      !new SelectionVisibility(state).polygonSelectable(target)
    )
      return undefined;
    const width =
      (toolState?.frameWidthPx ?? DEFAULT_FRAME_WIDTH_PX) /
      ELMA_PIXELS_PER_WORLD_UNIT;
    const mode = toolState?.frameMode ?? "inside";
    if (
      this.framePreviewCache?.target !== target ||
      this.framePreviewCache.width !== width ||
      this.framePreviewCache.mode !== mode
    ) {
      this.framePreviewCache = {
        target,
        width,
        mode,
        polygons: createFramePolygons(target, width, mode),
      };
    }
    return this.framePreviewCache;
  }

  private sampleDraw(position: Position): void {
    const { toolState, setToolState } = this.getState();
    if (!toolState || toolState.drawingPolygon.vertices.length === 0) return;
    this.drawEndpoint = position;
    const vertices = [...toolState.drawingPolygon.vertices];
    const last = vertices[vertices.length - 1];
    const distance = Math.hypot(position.x - last.x, position.y - last.y);
    const spacing =
      (getDrawEdgeLength(toolState) ?? DEFAULT_DRAW_EDGE_LENGTH_PX) /
      ELMA_PIXELS_PER_WORLD_UNIT;
    // Interpolate fast pointer movements, but keep pathological strokes bounded.
    const count = Math.min(
      Math.floor(distance / spacing),
      10000 - vertices.length,
    );
    if (count <= 0) return;
    for (let i = 1; i <= count; i++) {
      const t = (i * spacing) / distance;
      vertices.push({
        x: last.x + (position.x - last.x) * t,
        y: last.y + (position.y - last.y) * t,
      });
    }
    setToolState({ drawingPolygon: { vertices, grass: false } });
  }

  private getDrawVertices(): Position[] {
    const { toolState } = this.getState();
    const vertices = [...(toolState?.drawingPolygon.vertices ?? [])];
    const endpoint = this.drawEndpoint;
    const last = vertices[vertices.length - 1];
    if (
      endpoint &&
      last &&
      Math.hypot(endpoint.x - last.x, endpoint.y - last.y) > 1e-8
    ) {
      vertices.push(endpoint);
    }
    // Closing the loop must not leave a duplicate first/last vertex in Elma.
    if (
      toolState?.variant === "draw" &&
      vertices.length > 1 &&
      Math.hypot(
        vertices[0].x - vertices[vertices.length - 1].x,
        vertices[0].y - vertices[vertices.length - 1].y,
      ) < 1e-8
    )
      vertices.pop();
    return vertices;
  }

  private onDrawPointerMove(
    _event: PointerEvent,
    context: EventContext,
  ): boolean {
    const { toolState } = this.getState();
    if (
      !toolState ||
      !isFreehandVariant(toolState.variant) ||
      !toolState.drawingPolygon.vertices.length
    )
      return false;
    if (
      this.drawPointerStart &&
      Math.hypot(
        context.screenX - this.drawPointerStart.x,
        context.screenY - this.drawPointerStart.y,
      ) >= 4
    )
      this.drawDragged = true;
    this.sampleDraw(context.worldPos);
    return true;
  }

  private onDrawPointerUp(event: PointerEvent, context: EventContext): boolean {
    const { toolState } = this.getState();
    if (!isFreehandVariant(toolState?.variant)) return false;
    if (event.type === "pointercancel") {
      this.clear();
      return true;
    }
    if (!this.drawPointerStart) return false;
    this.onDrawPointerMove(event, context);
    const finish = this.drawDragged;
    this.drawPointerStart = undefined;
    if (finish) this.finalizeDrawingOrRestore();
    return true;
  }

  togglePipeStart(): void {
    const { toolState, setToolState } = this.getState();
    setToolState({ pipeStart: !toolState?.pipeStart });
  }

  adjustCutConnectWidth(delta: number): void {
    const { toolState, setToolState } = this.getState();
    setToolState({
      cutConnectWidthPx: Math.max(
        MIN_CUT_CONNECT_WIDTH_PX,
        Math.min(
          MAX_CUT_CONNECT_WIDTH_PX,
          (toolState?.cutConnectWidthPx ?? DEFAULT_CUT_CONNECT_WIDTH_PX) +
            delta,
        ),
      ),
    });
  }

  private getCutPreview(end?: Position): CutConnectResult | undefined {
    const { state, toolState } = this.getState();
    if (!new SelectionVisibility(state).polygonKindVisible(false))
      return undefined;
    const start = toolState?.drawingPolygon.vertices[0];
    if (!start || (!end && !state.mouseOnCanvas)) return undefined;
    end ??= this.snapPosition(state.mousePosition);
    const width =
      (toolState?.cutConnectWidthPx ?? DEFAULT_CUT_CONNECT_WIDTH_PX) /
      ELMA_PIXELS_PER_WORLD_UNIT;
    const cached = this.cutPreview;
    if (
      cached &&
      cached.polygons === state.polygons &&
      cached.start === start &&
      cached.end.x === end.x &&
      cached.end.y === end.y &&
      cached.width === width
    ) {
      return cached.result;
    }
    const result = cutAndConnect(state.polygons, start, end, width);
    this.cutPreview = { polygons: state.polygons, start, end, width, result };
    return result;
  }

  private commitCut(end: Position, bypass?: boolean): void {
    const { state } = this.getState();
    const result = this.getCutPreview(this.snapPosition(end, bypass));
    if (result && result.polygons !== state.polygons) {
      this.runEdit(() => {
        state.actions.setPolygons(result.polygons);
        this.clear();
      });
    } else {
      this.clear();
      if (result?.error)
        this.getState().setToolState({ cutConnectError: result.error });
    }
  }

  onPointerMove(event: PointerEvent, context: EventContext): boolean {
    if (this.onDrawPointerMove(event, context)) return true;
    const { toolState } = this.getState();
    if (toolState?.variant === "frame") {
      this.frameTarget = this.findFrameTarget(context.worldPos);
      return false;
    }
    if (!this.cutPointer || event.pointerId !== this.cutPointer.id)
      return false;
    if (
      Math.hypot(
        context.screenX - this.cutPointer.x,
        context.screenY - this.cutPointer.y,
      ) >= 4
    ) {
      this.cutPointer.dragged = true;
    }
    return true;
  }

  onPointerUp(event: PointerEvent, context: EventContext): boolean {
    if (this.onDrawPointerUp(event, context)) return true;
    const pointer = this.cutPointer;
    if (!pointer || event.pointerId !== pointer.id) return false;
    this.cutPointer = undefined;
    if (event.type === "pointercancel") {
      this.clear();
      return true;
    }
    if (
      pointer.dragged ||
      Math.hypot(context.screenX - pointer.x, context.screenY - pointer.y) >= 4
    ) {
      this.commitCut(context.worldPos, event.altKey);
    }
    return true;
  }

  togglePipeFlower(): void {
    const { toolState, setToolState } = this.getState();
    setToolState({ pipeFlower: !toolState?.pipeFlower });
  }

  private getPipeStart(includeMouse: boolean) {
    const { toolState } = this.getState();
    return toolState?.pipeStart
      ? getPipeStart(
          this.getPipePoints(includeMouse),
          (getPipeToolSettings(toolState).pipeWidthPx ??
            DEFAULT_PIPE_WIDTH_PX) / ELMA_PIXELS_PER_WORLD_UNIT,
        )
      : undefined;
  }

  private getPipeFlower(includeMouse: boolean) {
    const { toolState } = this.getState();
    return toolState?.pipeFlower
      ? getPipeFlower(
          this.getPipePoints(includeMouse),
          (getPipeToolSettings(toolState).pipeWidthPx ??
            DEFAULT_PIPE_WIDTH_PX) / ELMA_PIXELS_PER_WORLD_UNIT,
        )
      : undefined;
  }

  adjustPipeWidth(delta: number): void {
    const { toolState, setToolState } = this.getState();
    setToolState({
      [toolState?.variant === "brush" ? "brushWidthPx" : "pipeWidthPx"]:
        Math.max(
          MIN_PIPE_WIDTH_PX,
          Math.min(
            MAX_PIPE_WIDTH_PX,
            (getPipeToolSettings(toolState).pipeWidthPx ??
              DEFAULT_PIPE_WIDTH_PX) + delta,
          ),
        ),
    });
  }

  cyclePipeAppleMode(): void {
    this.pipeCountDigits = "";
    const { toolState, setToolState } = this.getState();
    const index = PIPE_APPLE_MODES.indexOf(
      getPipeToolSettings(toolState).pipeAppleMode ?? "none",
    );
    setToolState({
      [toolState?.variant === "brush" ? "brushAppleMode" : "pipeAppleMode"]:
        PIPE_APPLE_MODES[(index + 1) % PIPE_APPLE_MODES.length],
    });
  }

  adjustPipeApples(delta: number): void {
    this.pipeCountDigits = "";
    const { toolState, setToolState } = this.getState();
    if (getPipeToolSettings(toolState).pipeAppleMode === "distance") {
      setToolState({
        [toolState?.variant === "brush"
          ? "brushAppleDistance"
          : "pipeAppleDistance"]: Math.max(
          PIPE_APPLE_DISTANCE_STEP,
          Math.min(
            MAX_PIPE_APPLE_DISTANCE,
            (getPipeToolSettings(toolState).pipeAppleDistance ??
              DEFAULT_PIPE_APPLE_DISTANCE) +
              delta * PIPE_APPLE_DISTANCE_STEP,
          ),
        ),
      });
    } else if (getPipeToolSettings(toolState).pipeAppleMode === "count") {
      setToolState({
        [toolState?.variant === "brush" ? "brushAppleCount" : "pipeAppleCount"]:
          Math.max(
            0,
            Math.min(
              MAX_PIPE_APPLE_COUNT,
              (getPipeToolSettings(toolState).pipeAppleCount ??
                DEFAULT_PIPE_APPLE_COUNT) + delta,
            ),
          ),
      });
    }
  }

  private getPipePoints(includeMouse: boolean): Position[] {
    const { state, toolState } = this.getState();
    if (!toolState || toolState.drawingPolygon.vertices.length === 0) return [];
    if (toolState.variant === "brush") return this.getDrawVertices();
    return includeMouse && state.mouseOnCanvas
      ? [
          ...toolState.drawingPolygon.vertices,
          this.snapPosition(state.mousePosition),
        ]
      : toolState.drawingPolygon.vertices;
  }

  private getPipeApples(includeMouse: boolean) {
    const { toolState } = this.getState();
    return createPipeApples(
      this.getPipePoints(includeMouse),
      getPipeToolSettings(toolState).pipeAppleMode ?? "none",
      getPipeToolSettings(toolState).pipeAppleDistance,
      getPipeToolSettings(toolState).pipeAppleCount,
      toolState?.pipeFlower,
      (getPipeToolSettings(toolState).pipeWidthPx ?? DEFAULT_PIPE_WIDTH_PX) /
        ELMA_PIXELS_PER_WORLD_UNIT,
    );
  }

  setPipeAutoMerge(pipeAutoMerge: boolean) {
    const { toolState, setToolState } = this.getState();
    setToolState({
      [toolState?.variant === "brush" ? "brushAutoMerge" : "pipeAutoMerge"]:
        pipeAutoMerge,
    });
  }

  private getPipeEnd(position: Position) {
    const { state, toolState } = this.getState();
    if (
      toolState?.variant !== "pipe" ||
      toolState.pipeAutoMerge === false ||
      toolState.pipeStart
    )
      return undefined;
    return findPipeEnd(
      new SelectionVisibility(state).selectablePolygons(),
      position,
      selectionThresholds.polygonEdge / state.zoom,
    );
  }

  private getPipeConnection() {
    const { state, toolState } = this.getState();
    const end = this.pipeConnection;
    return end &&
      toolState?.variant === "pipe" &&
      toolState.pipeAutoMerge !== false &&
      !toolState.pipeStart &&
      state.polygons.includes(end.polygon) &&
      new SelectionVisibility(state).polygonSelectable(end.polygon)
      ? end
      : undefined;
  }

  private getPipeMerge(polygons: Polygon[], connection?: ConnectedPipe) {
    const { state, toolState } = this.getState();
    if (
      !isPipeVariant(toolState?.variant) ||
      getPipeToolSettings(toolState).pipeAutoMerge === false ||
      // A multi-contour brush draft can contain holes. Keep it intact.
      polygons.length !== 1
    )
      return undefined;
    const visibility = new SelectionVisibility(state);
    const connected = connection?.target;
    const cached = this.pipeMergeCache;
    if (
      cached?.state === state &&
      cached.connected === connected &&
      cached.vertices.length === polygons[0].vertices.length &&
      cached.vertices.every(
        (vertex, i) =>
          vertex.x === polygons[0].vertices[i].x &&
          vertex.y === polygons[0].vertices[i].y,
      )
    )
      return cached.result;
    const result = mergePipePolygon(
      polygons[0],
      state.polygons,
      (polygon) => visibility.polygonSelectable(polygon),
      connection,
    );
    this.pipeMergeCache = {
      state,
      connected,
      vertices: polygons[0].vertices,
      result,
    };
    return result;
  }

  private getPipeGeometry(includeMouse: boolean): {
    polygons: Polygon[];
    connection?: ConnectedPipe;
  } {
    const { toolState } = this.getState();
    if (!toolState) return { polygons: [] };
    const points = this.getPipePoints(includeMouse);
    if (toolState.variant === "rollerCoaster")
      return {
        polygons: createRollerCoasterPolygons(
          points,
          toolState.rollerCoasterWidth ?? DEFAULT_ROLLER_COASTER_WIDTH,
          toolState.rollerCoasterFrameWidthPx ??
            DEFAULT_ROLLER_COASTER_FRAME_WIDTH_PX,
        ),
      };
    const width =
      (getPipeToolSettings(toolState).pipeWidthPx ?? DEFAULT_PIPE_WIDTH_PX) /
      ELMA_PIXELS_PER_WORLD_UNIT;
    if (toolState.variant === "brush")
      return {
        polygons: createBrushPolygons(points, width, toolState.pipeStart),
      };
    const end = this.getPipeConnection();
    const connection = end && createConnectedPipe(points, width, end);
    if (connection) return { polygons: [connection.polygon], connection };
    const polygon = createPipePolygon(points, width, toolState.pipeStart);
    return { polygons: polygon ? [polygon] : [] };
  }

  adjustAutoGrassOption(field: "depth" | "endInset", delta: number): void {
    const { state } = this.getState();
    state.actions.setAutoGrassOptions(
      adjustAutoGrassOptions(state.autoGrassOptions, field, delta),
    );
  }

  private autoGrassSurfaceOnly = false;

  setAutoGrassSurfaceOnly(pressed: boolean) {
    this.autoGrassSurfaceOnly = pressed;
  }

  private getAutoGrassAtPosition(position: Position, surfaceOnly: boolean) {
    const { state } = this.getState();
    const threshold = selectionThresholds.polygonEdge / state.zoom;
    const visibility = new SelectionVisibility(state);
    const visiblePolygons = state.polygons.filter(
      (polygon) => !polygon.grass && visibility.polygonVisible(polygon),
    );
    if (surfaceOnly) {
      return generateAutoGrassPolygons({
        polygons: state.polygons,
        sourcePolygons: visiblePolygons,
        options: state.autoGrassOptions,
        surface: { position, threshold },
      });
    }
    const polygon = findPolygonEdgeNearPosition(
      position,
      visiblePolygons,
      threshold,
    );
    if (!polygon) return [];
    return generateAutoGrassPolygons({
      polygons: state.polygons,
      sourcePolygons: [polygon],
      options: state.autoGrassOptions,
    });
  }

  getDrafts() {
    const { state, toolState } = this.getState();
    if (!toolState) return { polygons: [] };

    // Toolbar previews take precedence over the active drawing variant.
    if (toolState.previewAutoGrassAll) {
      return {
        polygons: generateAutoGrassPolygons({
          polygons: state.polygons,
          sourcePolygons: state.polygons.filter(
            (polygon) =>
              !polygon.grass &&
              new SelectionVisibility(state).polygonVisible(polygon),
          ),
          options: state.autoGrassOptions,
        }),
      };
    }

    if (toolState.variant === "cutConnect") {
      const preview = this.getCutPreview();
      return { polygons: [], replacementPolygons: preview?.polygons };
    }

    if (toolState.variant === "frame") {
      const preview = this.getFramePreview();
      return {
        polygons: preview?.polygons ?? [],
        hiddenPolygons: preview?.polygons ? [preview.target] : [],
      };
    }

    if (toolState.variant === "smooth") return { polygons: [] };

    if (toolState.variant === "draw") {
      const vertices = this.getDrawVertices();
      return {
        polygons: vertices.length >= 3 ? [{ vertices, grass: false }] : [],
      };
    }

    if (toolState.variant === "rollerCoaster")
      return { polygons: this.getPipeGeometry(true).polygons };

    if (isPipeVariant(toolState.variant)) {
      const { polygons, connection } = this.getPipeGeometry(true);
      const flower = polygons.length ? this.getPipeFlower(true) : undefined;
      const merge = this.getPipeMerge(polygons, connection);
      return {
        polygons: merge ? [] : polygons,
        replacementPolygons: merge?.polygons,
        apples: polygons.length ? this.getPipeApples(true) : [],
        flowers: flower ? [flower] : [],
        start: polygons.length ? this.getPipeStart(true) : undefined,
      };
    }

    if (
      state.mouseOnCanvas &&
      toolState.variant === "autoGrass" &&
      toolState.drawingPolygon.vertices.length === 0
    ) {
      return {
        polygons: this.getAutoGrassAtPosition(
          state.mousePosition,
          this.autoGrassSurfaceOnly,
        ),
      };
    }

    if (toolState.drawingPolygon.vertices.length >= 3) {
      // Create a draft polygon that includes the current mouse position
      return {
        polygons: [
          {
            vertices: [
              ...toolState.drawingPolygon.vertices,
              this.snapPosition(state.mousePosition),
            ],
            grass: toolState.drawingPolygon.grass,
          },
        ],
      };
    }

    return { polygons: [] };
  }

  onPointerDown(event: PointerEvent, context: EventContext): boolean {
    const { state, toolState, setToolState } = this.getState();
    if (!toolState) return false;
    if (
      toolState.variant === "cutConnect" &&
      !new SelectionVisibility(state).polygonKindVisible(false)
    )
      return true;

    if (toolState.variant === "smooth") {
      if (toolState.smoothSelection) {
        this.applySmoothSelection();
        return true;
      }
      const [preview] = this.getSmoothPreviews(context.worldPos);
      if (preview && preview.polygon !== preview.source) {
        this.runEdit(() =>
          this.replacePolygon(preview.source, preview.polygon),
        );
      }
      return true;
    }

    // Freehand strokes remain continuous, including their first point.
    const worldPos = isFreehandVariant(toolState.variant)
      ? context.worldPos
      : this.snapPosition(context.worldPos, event.altKey);

    if (toolState.variant === "cutConnect") {
      if (toolState.drawingPolygon.vertices.length) {
        this.commitCut(context.worldPos, event.altKey);
      } else {
        this.cutPointer = {
          id: event.pointerId,
          x: context.screenX,
          y: context.screenY,
          dragged: false,
        };
        setToolState({
          drawingPolygon: { vertices: [worldPos], grass: false },
          cutConnectError: undefined,
        });
      }
      return true;
    }

    if (isFreehandVariant(toolState.variant)) {
      if (toolState.drawingPolygon.vertices.length) {
        this.sampleDraw(worldPos);
        return this.finalizeDrawingOrRestore();
      }
      this.drawPointerStart = { x: context.screenX, y: context.screenY };
      this.drawDragged = false;
      this.drawEndpoint = worldPos;
      setToolState({ drawingPolygon: { vertices: [worldPos], grass: false } });
      return true;
    }

    if (
      toolState.variant === "autoGrass" &&
      toolState.drawingPolygon.vertices.length === 0
    ) {
      return this.commitAutoGrass(
        this.getAutoGrassAtPosition(context.worldPos, checkModifierKey(event)),
      );
    }

    if (toolState.variant === "frame") {
      if (event.button !== 0) return false;
      const target = this.findFrameTarget(context.worldPos);
      if (!target) return true;
      const polygons = createFramePolygons(
        target,
        (toolState.frameWidthPx ?? DEFAULT_FRAME_WIDTH_PX) /
          ELMA_PIXELS_PER_WORLD_UNIT,
        toolState.frameMode ?? "inside",
      );
      if (polygons)
        this.runEdit(() => {
          state.actions.setPolygons(
            state.polygons.flatMap((polygon) =>
              polygon === target ? polygons : [polygon],
            ),
          );
        });
      this.frameTarget = undefined;
      return true;
    }

    if (isPathVariant(toolState.variant)) {
      const vertices = toolState.drawingPolygon.vertices;
      const previous = vertices[vertices.length - 1];
      if (!previous)
        this.pipeConnection = event.altKey
          ? undefined
          : this.getPipeEnd(context.worldPos);
      const point = previous
        ? worldPos
        : (this.pipeConnection?.center ?? worldPos);
      if (
        !previous ||
        Math.hypot(worldPos.x - previous.x, worldPos.y - previous.y) > 1e-8
      ) {
        setToolState({
          drawingPolygon: { vertices: [...vertices, point], grass: false },
          editPivot: point,
        });
      }
      return true;
    }

    // If we're already drawing a polygon, continue with normal drawing behavior
    if (toolState.drawingPolygon.vertices.length > 0) {
      // When editing an existing polygon, keep inserting from the active
      // start side so the preview direction remains consistent.
      const newVertices = toolState.editingPolygon
        ? [worldPos, ...toolState.drawingPolygon.vertices]
        : [...toolState.drawingPolygon.vertices, worldPos];
      setToolState({
        drawingPolygon: { ...toolState.drawingPolygon, vertices: newVertices },
        editPivot: worldPos,
      });
      return true;
    }

    const editTarget = this.findEditTarget(
      state,
      context.worldPos,
      state.vertexEdgeClickBehavior === "default" || checkModifierKey(event),
    );
    if (editTarget) {
      setToolState(this.getEditingState(editTarget));
      return true;
    }

    // Start a new polygon
    const newVertices = [worldPos];
    setToolState({
      drawingPolygon: {
        vertices: newVertices,
        grass: toolState.variant === "grass",
      },
      editPivot: worldPos,
    });
    return true;
  }

  onKeyDown(event: KeyboardEvent, _context: EventContext): boolean {
    const { toolState, setToolState } = this.getState();
    if (!toolState) return false;

    if (
      toolState.variant === "smooth" &&
      toolState.smoothSelection &&
      !event.metaKey &&
      !event.ctrlKey &&
      !event.altKey &&
      !event.isComposing
    ) {
      if (event.key === "Enter" || event.key === "Escape") {
        if (event.key === "Enter") this.applySmoothSelection();
        else this.cancelSmoothSelection();
        event.preventDefault();
        return true;
      }
    }

    const primary = getAdjustmentDelta(event.key, "primary");
    const secondary = getAdjustmentDelta(event.key, "secondary");
    const tertiary = getAdjustmentDelta(event.key, "tertiary");

    if (toolState.variant === "cutConnect") {
      if (
        !event.metaKey &&
        !event.ctrlKey &&
        !event.altKey &&
        !event.isComposing &&
        primary
      ) {
        this.adjustCutConnectWidth(primary);
        event.preventDefault();
        return true;
      }
      if (event.key === "Escape" && toolState.drawingPolygon.vertices.length) {
        this.clear();
        event.preventDefault();
        return true;
      }
      if (event.key === "Enter" && toolState.drawingPolygon.vertices.length) {
        if (this.getState().state.mouseOnCanvas)
          this.commitCut(this.getState().state.mousePosition, event.altKey);
        event.preventDefault();
        return true;
      }
      if (
        !event.metaKey &&
        !event.ctrlKey &&
        !event.altKey &&
        !event.shiftKey &&
        ["g", "v"].includes(event.key.toLowerCase())
      ) {
        this.onActivate(event.key.toLowerCase() === "g" ? "grass" : "normal");
        return true;
      }
      // Do not inherit vertex drawing commands (Space, G, V, Enter).
      return false;
    }

    if (
      isPipeVariant(toolState.variant) &&
      ["s", "f"].includes(event.key.toLowerCase()) &&
      !event.metaKey &&
      !event.ctrlKey &&
      !event.altKey &&
      !event.shiftKey &&
      !event.isComposing
    ) {
      event.preventDefault();
      if (!event.repeat) {
        if (event.key.toLowerCase() === "s") this.togglePipeStart();
        else this.togglePipeFlower();
      }
      return true;
    }

    if (
      isPipeVariant(toolState.variant) &&
      getPipeToolSettings(toolState).pipeAppleMode === "count" &&
      /^[0-9]$/.test(event.key) &&
      !event.metaKey &&
      !event.ctrlKey &&
      !event.altKey &&
      !event.isComposing
    ) {
      event.preventDefault();
      if (event.repeat) return true;

      const now = performance.now();
      // A pause or a complete three-digit entry starts a fresh count.
      if (
        now - this.lastPipeCountDigitAt >= 1500 ||
        this.pipeCountDigits.length === 3
      ) {
        this.pipeCountDigits = "";
      }
      this.pipeCountDigits += event.key;
      this.lastPipeCountDigitAt = now;
      setToolState({
        [toolState?.variant === "brush" ? "brushAppleCount" : "pipeAppleCount"]:
          Math.min(MAX_PIPE_APPLE_COUNT, Number(this.pipeCountDigits)),
      });
      return true;
    }

    this.pipeCountDigits = "";

    if (
      toolState.variant === "frame" &&
      !toolState.previewAutoGrassAll &&
      !event.metaKey &&
      (!event.ctrlKey || event.getModifierState("AltGraph"))
    ) {
      if (primary) {
        this.adjustFrameWidth(primary);
        event.preventDefault();
        return true;
      }
      if (!event.altKey && (event.key === " " || event.key === "Space")) {
        if (!event.repeat) this.cycleFrameMode();
        event.preventDefault();
        return true;
      }
    }

    if (
      toolState.variant === "draw" &&
      primary &&
      !event.metaKey &&
      (!event.ctrlKey || event.getModifierState("AltGraph"))
    ) {
      this.adjustDrawEdgeLength(primary);
      event.preventDefault();
      return true;
    }

    if (
      toolState.variant === "smooth" &&
      !toolState.previewAutoGrassAll &&
      primary &&
      !event.isComposing &&
      !event.metaKey &&
      (!event.ctrlKey || event.getModifierState("AltGraph"))
    ) {
      this.adjustSmoothAmount(primary);
      event.preventDefault();
      return true;
    }

    if (
      toolState.variant === "smooth" &&
      !toolState.previewAutoGrassAll &&
      secondary &&
      !event.isComposing &&
      !event.metaKey &&
      (!event.ctrlKey || event.getModifierState("AltGraph"))
    ) {
      this.adjustSmoothVertexOffset(secondary);
      event.preventDefault();
      return true;
    }

    if (
      toolState.variant === "brush" &&
      tertiary &&
      !event.metaKey &&
      !event.ctrlKey &&
      !event.altKey &&
      !event.shiftKey &&
      !event.isComposing
    ) {
      this.adjustDrawEdgeLength(tertiary);
      event.preventDefault();
      return true;
    }

    // Hovering All makes AutoGrass the target of shared size shortcuts.
    if (
      (toolState.variant === "autoGrass" || toolState.previewAutoGrassAll) &&
      (primary || secondary) &&
      !event.metaKey &&
      // Option/AltGr may be required to type these characters on some layouts.
      (!event.ctrlKey || event.getModifierState("AltGraph"))
    ) {
      this.adjustAutoGrassOption(
        secondary ? "endInset" : "depth",
        secondary || primary,
      );
      event.preventDefault();
      return true;
    }

    if (
      toolState.variant === "rollerCoaster" &&
      (primary || secondary) &&
      !event.metaKey &&
      (!event.ctrlKey || event.getModifierState("AltGraph"))
    ) {
      if (primary) this.adjustRollerCoasterWidth(primary);
      else this.adjustRollerCoasterFrameWidth(secondary);
      event.preventDefault();
      return true;
    }

    if (
      isPipeVariant(toolState.variant) &&
      secondary &&
      getPipeToolSettings(toolState).pipeAppleMode &&
      getPipeToolSettings(toolState).pipeAppleMode !== "none" &&
      !event.metaKey &&
      (!event.ctrlKey || event.getModifierState("AltGraph"))
    ) {
      this.adjustPipeApples(secondary);
      event.preventDefault();
      return true;
    }

    if (
      isPipeVariant(toolState.variant) &&
      primary &&
      !event.metaKey &&
      (!event.ctrlKey || event.getModifierState("AltGraph"))
    ) {
      this.adjustPipeWidth(primary);
      event.preventDefault();
      return true;
    }

    if (event.key === "Escape") {
      const isDrawing = toolState.drawingPolygon.vertices.length > 0;
      const isEditing = !!toolState.editingPolygon;

      if (!isDrawing && !isEditing) {
        // Let the editor-level Escape shortcut switch to the default/select tool.
        return false;
      }

      return this.finalizeDrawingOrRestore();
    }

    if (event.key === "Enter") {
      return this.finalizeDrawingOrRestore();
    }

    if (event.key === " " || event.key === "Space") {
      if (isPipeVariant(toolState.variant)) {
        if (!event.repeat) this.cyclePipeAppleMode();
        event.preventDefault();
        return true;
      }
      if (toolState.variant === "draw" || toolState.variant === "rollerCoaster")
        return true;
      // Reverse the drawing, preserving the pivot when editing a polygon.
      const nextToolState = getToggledVertexToolState(toolState);
      if (nextToolState) {
        setToolState(nextToolState);
      }
      return true;
    }

    if (event.key.toUpperCase() === "G" || event.key.toUpperCase() === "V") {
      if (isPathVariant(toolState.variant) || toolState.variant === "draw") {
        this.finalizeDrawingOrRestore();
        this.onActivate(event.key.toUpperCase() === "G" ? "grass" : "normal");
        return true;
      }
      const targetGrass = event.key.toUpperCase() === "G";
      const targetVariant = targetGrass ? "grass" : "normal";

      if (
        (toolState.variant ?? DEFAULT_VARIANT) !== targetVariant ||
        toolState.drawingPolygon.grass !== targetGrass
      ) {
        setToolState({
          drawingPolygon: { ...toolState.drawingPolygon, grass: targetGrass },
          variant: targetVariant,
          smoothSelection: undefined,
        });
      }
      return true;
    }

    return false;
  }

  onRightClick(_event: MouseEvent, context: EventContext): boolean {
    const { state, toolState } = this.getState();
    if (toolState?.variant === "cutConnect") {
      this.clear();
      return true;
    }
    const isDrawing = (toolState?.drawingPolygon.vertices.length ?? 0) > 0;
    if (isDrawing) {
      this.finalizeDrawingOrRestore();
      return true;
    }

    if (
      ["pipe", "rollerCoaster", "frame", "draw", "brush", "smooth"].includes(
        toolState?.variant ?? "",
      )
    )
      return false;

    const polygon = findPolygonEdgeNearPosition(
      context.worldPos,
      new SelectionVisibility(state).selectablePolygons(),
      selectionThresholds.polygonEdge / state.zoom,
    );
    if (polygon) {
      this.updatePolygon(state.polygons.indexOf(polygon), {
        ...polygon,
        grass: !polygon.grass,
      });
      return true;
    }

    return false;
  }

  private canRunLevelGrassAction() {
    const { state } = this.getState();
    return (
      !state.isPlayMode &&
      !state.actions.getActiveTool()?.isInteracting?.() &&
      !this.store.history.state.getState().active
    );
  }

  autoGrassAll(): boolean {
    if (!this.canRunLevelGrassAction()) return false;
    const { state } = this.getState();
    const visibility = new SelectionVisibility(state);
    return this.commitAutoGrass(
      generateAutoGrassPolygons({
        polygons: state.polygons,
        sourcePolygons: state.polygons.filter(
          (polygon) => !polygon.grass && visibility.polygonVisible(polygon),
        ),
        options: state.autoGrassOptions,
      }),
    );
  }

  clearGrass(): boolean {
    const { state } = this.getState();
    if (!this.canRunLevelGrassAction() || !canClearGrass(state)) return false;
    this.edit("polygon.clear-grass", () => {
      state.actions.setPolygons(
        state.polygons.filter((polygon) => !polygon.grass),
      );
      state.actions.getTool<SelectTool>("select")?.pruneHiddenSelection();
    });
    return true;
  }

  private commitAutoGrass(generated: Polygon[]): boolean {
    if (!generated.length) return false;
    const { state } = this.getState();
    this.edit("polygon.generate-grass", () => {
      state.actions.setPolygons([...state.polygons, ...generated]);
    });
    return true;
  }

  getCursor(_context: EventContext): string {
    return "crosshair";
  }

  private findEditTarget(
    state: EditorState,
    position: Position,
    modifierPressed: boolean,
  ) {
    const polygons = new SelectionVisibility(state).selectablePolygons();
    const vertex = findPolygonVertexForEditing(
      position,
      polygons,
      selectionThresholds.vertex,
      state.zoom,
    );
    if (vertex) return { type: "vertex" as const, result: vertex };

    if (state.vertexEdgeClickBehavior === "default" || modifierPressed) {
      const edge = findPolygonLineForEditing(
        position,
        polygons,
        selectionThresholds.polygonEdge,
        state.zoom,
      );
      if (edge) return { type: "edge" as const, result: edge };
    }
    return null;
  }

  private updatePolygon(index: number, polygon: Polygon): void {
    const { state } = this.getState();
    state.actions.setPolygons(
      state.polygons.map((p, i) => (i === index ? polygon : p)),
    );
  }

  getWorldOverlays({
    viewportRect,
    modifierPressed = false,
  }: {
    viewportRect: WorldRect;
    modifierPressed?: boolean;
  }): WorldRenderOverlayItem[] {
    const { state, toolState } = this.getState();
    if (!toolState) return [];

    if (toolState.variant === "cutConnect") {
      const start = toolState.drawingPolygon.vertices[0];
      if (!start || !state.mouseOnCanvas) return [];
      const end = this.snapPosition(state.mousePosition);
      const preview = this.getCutPreview(end);
      const stroke = createPipePolygon(
        [start, end],
        (toolState.cutConnectWidthPx ?? DEFAULT_CUT_CONNECT_WIDTH_PX) /
          ELMA_PIXELS_PER_WORLD_UNIT,
      );
      const outlines = [
        ...(preview?.changedPolygons ?? []),
        ...(stroke ? [stroke] : []),
      ];
      return [
        ...outlines.map(
          (polygon): WorldRenderOverlayItem => ({
            type: "polyline",
            points: polygon.vertices,
            closed: true,
            color: uiColors.boundsSelected,
            width: uiStrokeWidths.boundsSelectedScreen / state.zoom,
            opacity: 0.75,
          }),
        ),
        {
          type: "line",
          from: start,
          to: end,
          color: uiColors.boundsSelected,
          width: 1 / state.zoom,
          opacity: 0.5,
        },
        ...[start, end].map((point) =>
          createDraftHandleOverlay(
            point,
            uiSelectionHandle.halfWidthPx / state.zoom,
            uiSelectionHandle.strokeWidthPx / state.zoom,
          ),
        ),
      ];
    }

    if (toolState.variant === "frame") {
      if (toolState.previewAutoGrassAll) return [];
      const preview = this.getFramePreview();
      if (!preview) return [];
      return [
        ...(preview.polygons ?? [])
          .filter((polygon) => polygon !== preview.target)
          .map(
            (polygon): WorldRenderOverlayItem => ({
              type: "polyline",
              points: [...polygon.vertices, polygon.vertices[0]],
              color: uiColors.boundsSelected,
              width: uiStrokeWidths.boundsSelectedScreen / state.zoom,
              opacity: 0.75,
            }),
          ),
        // Keep the source contour visible as a reference in every frame mode.
        {
          type: "polyline",
          points: [...preview.target.vertices, preview.target.vertices[0]],
          color: uiColors.boundsHover,
          width: uiStrokeWidths.boundsHoverScreen / state.zoom,
          opacity: 0.75,
        },
      ];
    }

    if (toolState.variant === "smooth") {
      if (toolState.previewAutoGrassAll) return [];
      return this.getSmoothPreviews().flatMap((preview) =>
        preview.paths.flatMap(
          ({ vertices, closed }): WorldRenderOverlayItem[] => [
            {
              type: "polyline",
              points: closed ? [...vertices, vertices[0]] : vertices,
              color: preview.polygon.grass
                ? colors.grass
                : uiColors.boundsSelected,
              width: uiStrokeWidths.boundsSelectedScreen / state.zoom,
              opacity: 0.85,
            },
            ...vertices
              .filter((vertex) => isPointVisible(vertex, viewportRect))
              .map((vertex) =>
                createDraftHandleOverlay(
                  vertex,
                  uiSelectionHandle.halfWidthPx / state.zoom,
                  uiSelectionHandle.strokeWidthPx / state.zoom,
                ),
              ),
          ],
        ),
      );
    }

    if (toolState.variant === "draw") {
      const vertices = this.getDrawVertices();
      if (!vertices.length) return [];
      return [
        {
          type: "polyline",
          points: vertices.length >= 3 ? [...vertices, vertices[0]] : vertices,
          color: uiColors.boundsSelected,
          width: uiStrokeWidths.boundsSelectedScreen / state.zoom,
          opacity: 0.75,
        },
        ...vertices
          .filter((vertex) => isPointVisible(vertex, viewportRect))
          .map((vertex) =>
            createDraftHandleOverlay(
              vertex,
              uiSelectionHandle.halfWidthPx / state.zoom,
              uiSelectionHandle.strokeWidthPx / state.zoom,
            ),
          ),
      ];
    }

    if (isPathVariant(toolState.variant)) {
      const { polygons, connection } = this.getPipeGeometry(true);
      const merge = this.getPipeMerge(polygons, connection);
      const previewPolygons = merge?.merged ?? polygons;
      const overlays: WorldRenderOverlayItem[] = previewPolygons.map(
        (polygon) => ({
          type: "polyline",
          points: [...polygon.vertices, polygon.vertices[0]],
          color: uiColors.boundsSelected,
          width: uiStrokeWidths.boundsSelectedScreen / state.zoom,
          opacity: 0.75,
        }),
      );
      if (toolState.variant === "rollerCoaster" && !previewPolygons.length) {
        const points = this.getPipePoints(true);
        if (points.length > 1)
          overlays.push({
            type: "polyline",
            points,
            color: uiColors.boundsSelected,
            width: uiStrokeWidths.boundsSelectedScreen / state.zoom,
            opacity: 0.75,
          });
        overlays.push(
          ...toolState.drawingPolygon.vertices.map((point) =>
            createDraftHandleOverlay(
              point,
              uiSelectionHandle.halfWidthPx / state.zoom,
              uiSelectionHandle.strokeWidthPx / state.zoom,
            ),
          ),
        );
      }
      const selectedEnd = this.getPipeConnection();
      if (selectedEnd && !merge) {
        // Keep the source outlined between taps, even without a live pointer.
        // Once a merged preview exists, its outline replaces this one.
        overlays.push(
          {
            type: "polyline",
            points: selectedEnd.polygon.vertices,
            closed: true,
            color: uiColors.boundsSelected,
            width: uiStrokeWidths.boundsSelectedScreen / state.zoom,
            layer: "top",
          },
          createDraftHandleOverlay(
            selectedEnd.center,
            uiSelectionHandle.halfWidthPx / state.zoom,
            uiSelectionHandle.strokeWidthPx / state.zoom,
          ),
        );
      } else if (
        !toolState.drawingPolygon.vertices.length &&
        state.mouseOnCanvas &&
        !state.gridSnapBypassed
      ) {
        const end = this.getPipeEnd(state.mousePosition);
        if (end)
          overlays.push(
            {
              type: "line",
              from: end.a,
              to: end.b,
              color: uiColors.boundsSelected,
              width: uiStrokeWidths.boundsSelectedScreen / state.zoom,
              opacity: 1,
            },
            createDraftHandleOverlay(
              end.center,
              uiSelectionHandle.halfWidthPx / state.zoom,
              uiSelectionHandle.strokeWidthPx / state.zoom,
            ),
          );
      }
      overlays.push(
        ...previewPolygons
          .flatMap((polygon) => polygon.vertices)
          .filter((vertex) => isPointVisible(vertex, viewportRect))
          .map((vertex) =>
            createDraftHandleOverlay(
              vertex,
              uiSelectionHandle.halfWidthPx / state.zoom,
              uiSelectionHandle.strokeWidthPx / state.zoom,
            ),
          ),
      );
      return overlays;
    }

    let previewState = toolState;
    let previewPosition = this.snapPosition(state.mousePosition);
    const isHoverPreview = toolState.drawingPolygon.vertices.length === 0;
    if (isHoverPreview) {
      if (
        !state.mouseOnCanvas ||
        toolState.variant === "autoGrass" ||
        toolState.previewAutoGrassAll
      ) {
        return [];
      }

      const target = this.findEditTarget(
        state,
        state.mousePosition,
        modifierPressed,
      );
      if (!target) return [];

      previewState = this.getEditingState(target);
      // Split the hovered edge where the cursor projects onto it, keeping
      // the polygon fixed while previewing the drawing direction.
      const vertices = previewState.drawingPolygon.vertices;
      previewPosition =
        target.type === "edge"
          ? getClosestPointOnLineSegment(
              state.mousePosition,
              vertices[0],
              vertices[vertices.length - 1],
            )
          : previewState.editPivot!;
    }

    const overlays: WorldRenderOverlayItem[] = [];
    const isGrass = previewState.drawingPolygon.grass;
    const strokeColor = isHoverPreview
      ? uiColors.boundsHover
      : isGrass
        ? colors.grass
        : uiColors.boundsSelected;
    const draftPolygonLineWidth =
      (isHoverPreview
        ? uiStrokeWidths.boundsHoverScreen
        : uiStrokeWidths.boundsSelectedScreen) / state.zoom;
    const draftPolygonLineOpacity = 0.75;
    const handleSize = uiSelectionHandle.halfWidthPx / state.zoom;
    const handleStrokeWidth = uiSelectionHandle.strokeWidthPx / state.zoom;

    if (isPolygonVisible(previewState.drawingPolygon, viewportRect)) {
      overlays.push({
        type: "polyline",
        points: previewState.drawingPolygon.vertices,
        color: strokeColor,
        width: draftPolygonLineWidth,
        opacity: draftPolygonLineOpacity,
      });
    }

    overlays.push(
      ...previewState.drawingPolygon.vertices
        .filter((vertex) => isPointVisible(vertex, viewportRect))
        .map((vertex) =>
          createDraftHandleOverlay(vertex, handleSize, handleStrokeWidth),
        ),
    );

    const isEditingExistingPolygon = Boolean(previewState.editingPolygon);
    const startPoint = previewState.drawingPolygon.vertices[0]!;
    const lastPoint =
      previewState.drawingPolygon.vertices[
        previewState.drawingPolygon.vertices.length - 1
      ]!;

    if (
      isPointVisible(
        isEditingExistingPolygon ? startPoint : lastPoint,
        viewportRect,
      ) ||
      isPointVisible(previewPosition, viewportRect)
    ) {
      overlays.push({
        type: "line",
        from: isEditingExistingPolygon ? startPoint : lastPoint,
        to: previewPosition,
        color: strokeColor,
        width: draftPolygonLineWidth,
        opacity: draftPolygonLineOpacity,
      });
    }

    if (previewState.drawingPolygon.vertices.length >= 3) {
      overlays.push(
        ...createDottedLineOverlays({
          from: isEditingExistingPolygon ? lastPoint : startPoint,
          to: previewPosition,
          color: strokeColor,
          opacity: draftPolygonLineOpacity,
          radius: 1.25 / state.zoom,
          spacing: 6 / state.zoom,
        }),
      );
    }

    return overlays;
  }

  private addPolygon(polygon: Polygon): void {
    const { state } = this.getState();
    state.actions.setPolygons([...state.polygons, polygon]);
  }

  private replacePolygon(previousPolygon: Polygon, nextPolygon: Polygon): void {
    const { state } = this.getState();
    const polygonIndex = state.polygons.indexOf(previousPolygon);
    if (polygonIndex === -1) return;

    state.actions.setPolygons(
      state.polygons.map((polygon, index) =>
        index === polygonIndex
          ? preserveRoomId(previousPolygon, nextPolygon)
          : polygon,
      ),
    );
  }

  private finalizeDrawingOrRestore(): boolean {
    const { state, toolState } = this.getState();
    if (!toolState) return false;
    const access = new SelectionVisibility(state);

    if (toolState.variant === "cutConnect") {
      const pending = toolState.drawingPolygon.vertices.length > 0;
      this.clear();
      return pending;
    }

    if (toolState.variant === "draw") {
      const vertices = this.getDrawVertices();
      if (!vertices.length) return false;
      // A straight stroke or a tiny click cannot form a polygon.
      const origin = vertices[0];
      const area = vertices.reduce((sum, a, i) => {
        const b = vertices[(i + 1) % vertices.length];
        return (
          sum +
          (a.x - origin.x) * (b.y - origin.y) -
          (b.x - origin.x) * (a.y - origin.y)
        );
      }, 0);
      this.runEdit(() => {
        if (vertices.length >= 3 && Math.abs(area) > 1e-8) {
          this.addPolygon({ vertices, grass: false });
        }
        this.clear();
      });
      return true;
    }

    if (toolState.variant === "rollerCoaster") {
      const { polygons } = this.getPipeGeometry(false);
      if (!toolState.drawingPolygon.vertices.length) return false;
      if (polygons.length)
        this.runEdit(() => {
          state.actions.setPolygons([...state.polygons, ...polygons]);
          this.clear();
        });
      else this.clear();
      return true;
    }

    if (isPipeVariant(toolState.variant)) {
      const { polygons, connection } = this.getPipeGeometry(false);
      if (polygons.length) {
        const apples = this.getPipeApples(false);
        const start = this.getPipeStart(false);
        const flower = this.getPipeFlower(false);
        const merge = this.getPipeMerge(polygons, connection);
        this.runEdit(() => {
          const { state } = this.getState();
          if (merge) state.actions.setPolygons(merge.polygons);
          else polygons.forEach((polygon) => this.addPolygon(polygon));
          if (start) state.actions.setStart(start);
          if (flower) state.actions.setFlowers([...state.flowers, flower]);
          if (apples.length > 0) {
            const { state } = this.getState();
            state.actions.setApples([...state.apples, ...apples]);
          }
          this.clear();
        });
        return true;
      }
      if (toolState.drawingPolygon.vertices.length > 0) {
        this.clear();
        return true;
      }
      return false;
    }

    if (toolState.drawingPolygon.vertices.length >= 3) {
      const finalizedPolygon = {
        vertices: [...toolState.drawingPolygon.vertices],
        grass: toolState.drawingPolygon.grass,
      };
      if (
        toolState.editingPolygon &&
        !access.polygonSelectable(toolState.editingPolygon)
      ) {
        this.clear();
        return true;
      }
      this.runEdit(() => {
        if (toolState.editingPolygon) {
          this.replacePolygon(toolState.editingPolygon, finalizedPolygon);
        } else {
          this.addPolygon(finalizedPolygon);
        }
        this.clear();
      });
      return true;
    }

    if (toolState.drawingPolygon.vertices.length > 0) {
      this.clear();
      return true;
    }

    return false;
  }

  private getEditingState(
    target: NonNullable<ReturnType<VertexTool["findEditTarget"]>>,
  ): VertexToolState {
    const { polygon } = target.result;
    const pivotVertexIndex =
      target.type === "vertex"
        ? target.result.vertexIndex
        : target.result.pivotVertexIndex;
    // Vertex starts use a consistent canvas direction; edge starts follow
    // the clicked edge from its closest endpoint.
    const side =
      target.type === "vertex"
        ? isPolygonClockwise(polygon.vertices)
          ? "previous"
          : "next"
        : target.result.side;

    return {
      drawingPolygon: {
        vertices: this.buildEditingVertices(
          polygon.vertices,
          pivotVertexIndex,
          side,
        ),
        grass: polygon.grass,
      },
      editingPolygon: polygon,
      editPivot: polygon.vertices[pivotVertexIndex],
      variant: polygon.grass ? "grass" : "normal",
    };
  }

  private buildEditingVertices(
    vertices: Position[],
    pivotVertexIndex: number,
    side: "next" | "previous",
  ): Position[] {
    const result = [vertices[pivotVertexIndex]];
    const totalVertices = vertices.length;

    for (let offset = 1; offset < totalVertices; offset++) {
      const index =
        side === "next"
          ? (pivotVertexIndex + offset) % totalVertices
          : (pivotVertexIndex - offset + totalVertices) % totalVertices;
      result.push(vertices[index]);
    }

    return result;
  }

  private runEdit(mutate: () => void) {
    const { toolState } = this.getState();
    const actions: Record<string, EditorHistoryActionKind> = {
      vertex: "polygon.edit",
      grass: "polygon.edit-grass",
      brush: "polygon.draw",
      draw: "polygon.draw",
      smooth: "polygon.smooth",
      pipe: "polygon.create-pipe",
      rollerCoaster: "polygon.create-roller-coaster",
      cutConnect: "polygon.cut-connect",
      frame: "polygon.create-frame",
      autoGrass: "polygon.generate-grass",
    };
    return this.edit(
      actions[toolState?.variant ?? "vertex"] ?? "polygons.edit",
      mutate,
    );
  }
}

function createDraftHandleOverlay(
  position: Position,
  size: number,
  lineWidth: number,
): WorldRenderOverlayItem {
  const side = size * 2;
  return {
    type: "rect",
    position: {
      x: position.x - size,
      y: position.y - size,
    },
    width: side,
    height: side,
    cornerRadius:
      (uiSelectionHandle.cornerRadiusPx / uiSelectionHandle.halfWidthPx) * size,
    fillColor: uiColors.vertexDraftPointFill,
    strokeColor: uiColors.vertexDraftPointStroke,
    lineWidth,
    layer: "top",
  };
}

function createDottedLineOverlays({
  from,
  to,
  color,
  opacity,
  radius,
  spacing,
}: {
  from: Position;
  to: Position;
  color: string;
  opacity?: number;
  radius: number;
  spacing: number;
}): WorldRenderOverlayItem[] {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const length = Math.hypot(dx, dy);
  if (length === 0) return [];

  const ux = dx / length;
  const uy = dy / length;
  const overlays: WorldRenderOverlayItem[] = [];
  for (let offset = 0; offset < length; offset += spacing) {
    overlays.push({
      type: "circle",
      center: {
        x: from.x + ux * offset,
        y: from.y + uy * offset,
      },
      radius,
      fillColor: color,
      opacity,
    });
  }

  return overlays;
}

// Choose the innermost polygon when multiple nested interiors are hit.
function frameTargetArea(polygon: Polygon): number {
  return Math.abs(
    polygon.vertices.reduce((sum, point, index, all) => {
      const next = all[(index + 1) % all.length];
      return sum + point.x * next.y - next.x * point.y;
    }, 0),
  );
}
