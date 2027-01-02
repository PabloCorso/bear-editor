import { layerKindVisible, layerKindOpacity } from "~/editor/layer-controls";
import {
  chooseAxisLock,
  constrainToAxis,
  getAxisLockGuide,
} from "~/editor/helpers/axis-lock";
import { SelectionVisibility } from "../tools/selection-visibility";
import { createPictureAnchorOverlay } from "../tools/selection-overlays";
import { ArtworkPlacementTool } from "../tools/artwork-placement-tool";
import { activeTestStart } from "~/editor/test-starts";
import { goToTestStart } from "~/editor/helpers/test-start-navigation";
import {
  getSessionArtifacts,
  findSessionArtifact,
} from "~/editor/session-artifacts";
import { calculateBoundingBox } from "~/editor/helpers/level-helpers";
import {
  ImageExport,
  type ImageExportOptions,
} from "~/editor/helpers/image-export";
import { getTopologyOverlays } from "../scene/topology-overlays";
import {
  getPictureSelectionSegments,
  hitsPictureSelectionHandle,
  resolvePictureAtPosition,
  usesRectangularPictureBounds,
} from "~/editor/helpers/picture-selection";
import { TextureFillTool } from "../tools/texture-fill-tool";
import { SceneryFillTool } from "../tools/scenery-fill-tool";
import { DEFAULT_LEVEL_TITLE } from "~/editor/helpers/level-title";
import { type EditorState } from "~/editor/editor-state";
import {
  getEventContext,
  isUserTyping,
  type EventContext,
} from "~/editor/helpers/event-handler";
import {
  updateCamera,
  updateZoom,
  fitToView,
} from "~/editor/helpers/camera-helpers";
import {
  OBJECT_DIAMETER,
  OBJECT_FRAME_PX,
  colors,
  uiColors,
  uiSelectionHandle,
  uiStrokeWidths,
  selectionThresholds,
} from "~/editor/constants";
import type {
  Tool,
  PlacementPropertiesMenuState,
} from "~/editor/edit-mode/tools/tool-interface";
import { createEditorStore, type EditorStore } from "~/editor/editor-store";
import type { DefaultLevelPreset } from "~/editor/helpers/level-parser";
import { LgrAssets } from "~/components/lgr-assets";
import {
  screenToWorld,
  worldToScreen,
} from "~/editor/helpers/coordinate-helpers";
import {
  Clip,
  type EditorLevel,
  type Picture,
  type Position,
} from "~/editor/elma-types";
import { getDefaultLevel } from "~/editor/helpers/level-parser";
import { checkModifierKey } from "~/utils/misc";
import { ShapeTool } from "../tools/shape-tool";
import {
  SelectTool,
  type SelectToolState,
} from "~/editor/edit-mode/tools/select-tool";
import {
  VertexTool,
  type VertexToolState,
  type VertexToolVariant,
} from "~/editor/edit-mode/tools/vertex-tool";
import {
  defaultTools,
  objectToolIds,
  objectToolGroup,
} from "~/editor/edit-mode/tools/default-tools";
import type { EditorDocumentInput } from "~/editor/editor-state";
import { getObjectSprite } from "~/editor/render/object-assets";
import { buildEditorWorldScene } from "~/editor/edit-mode/scene/editor-scene-builder";
import { getSpectatedRider } from "~/editor/collaboration/follow-camera";
import { RemoteRiders } from "~/editor/collaboration/ride-view";
import { RiderNameTags } from "~/editor/collaboration/name-tag";
import { addRemoteDrafts } from "~/editor/collaboration/drafts";
import { withRemoteMoves } from "~/editor/collaboration/room-moves";
import type { WorldRenderOverlayItem } from "~/editor/render/world-scene";
import {
  getPictureWorldDimensions,
  isWorldPointInPictureVisiblePixel,
} from "~/editor/render/picture-metrics";
import {
  createWorldSceneRenderer,
  type WorldSceneRendererBackend,
  type WorldSceneRenderer,
} from "~/editor/render/world-scene-renderer";
import {
  isPictureVisible,
  isPointVisible,
} from "~/editor/render/world-derived-data-cache";
import { getViewportWorldRectFromOffset } from "~/editor/render/world-geometry";
import {
  findObjectNearPosition,
  findPolygonEdgeNearPosition,
  findVertexNearPosition,
  isStartObjectHit,
  isPointInRect,
} from "~/editor/helpers/selection-helpers";
import { isWorldPointInGroundRegion } from "~/editor/helpers/polygon-helpers";
import type { Polygon } from "~/editor/elma-types";
import { comparePictureLayers } from "~/editor/render/picture-layering";
import { DEFAULT_OBJECT_RENDER_DISTANCE } from "~/editor/render/render-constants";
import {
  AXIS_LOCK_SHORTCUT,
  FIT_TO_VIEW_SHORTCUT,
  TOGGLE_BOUNDS_SHORTCUT,
  isGoToPlayStartShortcut,
  isLevelGrassShortcut,
  getAdjustmentDelta,
  matchesKeyboardShortcut,
} from "../toolbars/keyboard-shortcuts";

type EditorEngineOptions = {
  initialDocument?: EditorDocumentInput;
  initialToolId?: string;
  defaultLevelPreset?: DefaultLevelPreset;
  readOnly?: boolean;
  tools?: Array<new (store: EditorStore) => Tool>;
  minZoom?: number;
  maxZoom?: number;
  panSpeed?: number;
  zoomStep?: number;
  wheelStep?: number;
  pinchPower?: number;
  store?: EditorStore;
  lgrAssets?: LgrAssets;
  rendererBackend?: WorldSceneRendererBackend;
};

const KEYBOARD_PAN_VIEWPORTS_PER_SECOND = 1.5;
const KEYBOARD_PAN_DIRECTIONS = new Map([
  ["ArrowLeft", { x: 1, y: 0 }],
  ["ArrowRight", { x: -1, y: 0 }],
  ["ArrowUp", { x: 0, y: 1 }],
  ["ArrowDown", { x: 0, y: -1 }],
]);
const MOUSE_PAN_THRESHOLD_PX = 4;
const LEFT_BUTTON_MASK = 1;
const RIGHT_BUTTON_MASK = 2;
const MIDDLE_BUTTON_MASK = 4;
const KEYBOARD_ZOOM_STEP_DIVISOR = 100;
const WHEEL_PAN_MULTIPLIER = 0.5;
const TOUCH_CONTEXT_MENU_DELAY_MS = 500;
const TOUCH_CONTEXT_MENU_MOVE_TOLERANCE_PX = 8;

export function settleLostPointerCapture(
  event: Pick<PointerEvent, "buttons">,
  interaction: {
    active: () => boolean;
    complete: () => void;
    cancel: () => void;
  },
) {
  if (!interaction.active()) return;
  if (event.buttons === 0) interaction.complete();
  if (interaction.active()) interaction.cancel();
}

type CachedLongestGrassEdge = {
  vertices: Polygon["vertices"];
  edgeIndex: number;
};

const longestGrassEdgeCache = new WeakMap<Polygon, CachedLongestGrassEdge>();

function getLongestGrassEdgeIndex(polygon: Polygon): number {
  const cached = longestGrassEdgeCache.get(polygon);
  if (cached && cached.vertices === polygon.vertices) {
    return cached.edgeIndex;
  }

  const n = polygon.vertices.length;
  if (n < 2) {
    return -1;
  }

  let longestEdgeIndex = -1;
  let longestEdgeLengthSquared = -1;
  for (let i = 0; i < n; i += 1) {
    const from = polygon.vertices[i];
    const to = polygon.vertices[(i + 1) % n];
    const deltaX = to.x - from.x;
    const deltaY = to.y - from.y;
    const lengthSquared = deltaX * deltaX + deltaY * deltaY;
    if (lengthSquared > longestEdgeLengthSquared) {
      longestEdgeLengthSquared = lengthSquared;
      longestEdgeIndex = i;
    }
  }

  longestGrassEdgeCache.set(polygon, {
    vertices: polygon.vertices,
    edgeIndex: longestEdgeIndex,
  });
  return longestEdgeIndex;
}

export class EditorEngine {
  private remoteRiders = new RemoteRiders();
  private riderNameTags: RiderNameTags;
  private canvas: HTMLCanvasElement;
  private worldRenderer: WorldSceneRenderer | undefined;
  private readonly rendererBackend: WorldSceneRendererBackend;
  private animationId: number | null = null;
  private needsRender = true;
  private hasAnimatedObjects = false;
  private debugMode = false;
  private store: EditorStore;
  private lgrAssets: LgrAssets;
  private currentCursor: string | null = null;
  private unsubscribeStore?: () => void;

  // Camera system
  private minZoom;
  private maxZoom;
  private panSpeed;
  private zoomStep;
  private wheelStep;
  private pinchPower;

  // Navigation state
  private mousePan: {
    pointerId: number;
    button: 1 | 2;
    x: number;
    y: number;
    panning: boolean;
  } | null = null;
  private panGesturePointerId: number | null = null;
  private activePrimaryPointerId: number | null = null;
  private keyboardPanKeys = new Set<string>();
  private keyboardPanFrame: number | null = null;
  private keyboardPanTime = 0;
  private pinchDistance: number | null = null;
  private pinchCenter: { x: number; y: number } | null = null;
  private activeTouchToolPointerId: number | null = null;
  private pendingSelectTouch: PointerEvent | null = null;
  private touchPointers = new Map<number, { x: number; y: number }>();
  private touchContextMenuTimer: number | null = null;
  private touchContextMenuPointerId: number | null = null;
  private touchContextMenuStart: { x: number; y: number } | null = null;
  private modifierPressed = false;
  private boundsHidden = false;
  private pressedKeys = new Set<string>();
  private axisLockHeld = false;
  private axisLockOrigin?: Position;
  private rawMousePosition?: Position;
  private handleWindowBlur = () => {
    this.store.getState().actions.setGridSnapBypassed(false);
    this.pressedKeys.clear();
    this.clearAxisLock();
    this.updateModifierPressed(false);
    this.cancelTouchContextMenuTimer();
    this.pendingSelectTouch = null;
    const tool = this.store.getState().actions.getActiveTool();
    tool?.cancelInteraction();
    if (this.store.history.state.getState().active?.toolId === tool?.meta.id)
      this.store.history.cancelActive();
    this.cancelKeyboardPan();
    this.mousePan = null;
    this.activePrimaryPointerId = null;
    this.updateCanvasCursor();
  };

  constructor(
    canvas: HTMLCanvasElement,
    {
      initialDocument,
      initialToolId = "select",
      defaultLevelPreset = "default",
      readOnly = false,
      tools = [],
      minZoom = 0.2,
      maxZoom = 10000,
      panSpeed = 1.0,
      zoomStep = 20,
      wheelStep = 420,
      pinchPower = 1,
      store,
      lgrAssets,
      rendererBackend = "webgl",
    }: EditorEngineOptions = {},
  ) {
    this.lgrAssets = lgrAssets || new LgrAssets();
    const worldRenderer = createWorldSceneRenderer({
      canvas,
      lgrAssets: this.lgrAssets,
      backend: rendererBackend,
    });

    this.canvas = canvas;
    this.riderNameTags = new RiderNameTags(canvas);
    this.worldRenderer = worldRenderer;
    this.rendererBackend = rendererBackend;
    canvas.addEventListener("webglcontextlost", this.handleContextLost);
    canvas.addEventListener("webglcontextrestored", this.handleContextRestored);

    this.minZoom = minZoom;
    this.maxZoom = maxZoom;
    this.panSpeed = panSpeed;
    this.zoomStep = zoomStep;
    this.wheelStep = wheelStep;
    this.pinchPower = pinchPower;

    if (!this.lgrAssets.isReady()) {
      void this.lgrAssets.load().then(() => {
        this.requestRender();
      });
    }

    this.store = store || createEditorStore();
    const state = this.store.getState();
    const title = state.defaultLevelTitle || DEFAULT_LEVEL_TITLE;
    const resolvedInitialDocument = initialDocument ?? {
      level: getDefaultLevel(defaultLevelPreset, undefined, title),
      origin: { kind: "default", label: title, canOverwrite: false },
      displayName: title,
      hasExternalHandle: false,
    };

    tools.forEach((ToolConstructor) => {
      const tool = new ToolConstructor(this.store);
      if (
        tool instanceof SelectTool ||
        tool instanceof ArtworkPlacementTool ||
        tool instanceof ShapeTool
      ) {
        tool.setPictureDimensionsResolver((picture) =>
          getPictureWorldDimensions(picture, this.lgrAssets),
        );
      }
      if (tool instanceof TextureFillTool || tool instanceof SceneryFillTool) {
        tool.setAssetsResolver(() => this.lgrAssets);
        tool.setPreviewListener(() => this.updateCanvasCursor());
      }
      state.actions.registerTool(tool);
    });
    if (tools.length > 0) {
      state.actions.activateTool(initialToolId);
    }

    if (!readOnly) {
      this.setupEventListeners();
    }
    this.setupStoreListeners();

    // Initialize with level data
    state.actions.replaceDocument(resolvedInitialDocument);
    this.startRenderLoop();
    this.fitToView();
    this.updateCanvasCursor();
  }

  // Expose store for React integration
  getStore(): EditorStore {
    return this.store;
  }

  private setupEventListeners() {
    this.canvas.addEventListener("pointerdown", this.handlePointerDown, {
      passive: false,
    });
    this.canvas.addEventListener("pointermove", this.handlePointerMove, {
      passive: false,
    });
    this.canvas.addEventListener("pointerup", this.handlePointerUp, {
      passive: false,
    });
    this.canvas.addEventListener(
      "lostpointercapture",
      this.handleLostPointerCapture,
    );
    this.canvas.addEventListener("pointercancel", this.handlePointerCancel, {
      passive: false,
    });
    this.canvas.addEventListener("pointerleave", this.handlePointerLeave);
    this.canvas.addEventListener("contextmenu", this.handleRightClick);
    this.canvas.addEventListener("mousedown", this.preventMiddleMouseDefault);
    this.canvas.addEventListener("wheel", this.handleWheel, { passive: false });
    document.addEventListener("keydown", this.handleKeyDown);
    document.addEventListener("keyup", this.handleKeyUp);
    window.addEventListener("blur", this.handleWindowBlur);
    window.addEventListener("resize", this.handleResize);
  }

  private trySetPointerCapture(pointerId: number) {
    if (this.canvas.hasPointerCapture(pointerId)) return;
    try {
      this.canvas.setPointerCapture(pointerId);
    } catch {
      // Pointer may already be released by the browser.
    }
  }

  private tryReleasePointerCapture(pointerId: number) {
    if (!this.canvas.hasPointerCapture(pointerId)) return;
    try {
      this.canvas.releasePointerCapture(pointerId);
    } catch {
      // Ignore release races.
    }
  }

  private getAxisLockOrigin(state: EditorState): Position | undefined {
    if (state.activeToolId === "select") {
      const select = state.actions.getToolState<SelectToolState>("select");
      if (!select?.isDragging || select.transformMode) return;
      return this.rawMousePosition ?? state.mousePosition;
    }
    if (state.activeToolId === "vertex") {
      const vertex = state.actions.getToolState<VertexToolState>("vertex");
      if (
        !vertex?.drawingPolygon.vertices.length ||
        vertex.previewAutoGrassAll ||
        !["normal", "grass", "both", "pipe", "cutConnect"].includes(
          vertex.variant ?? "normal",
        )
      ) {
        return;
      }
      return vertex.editPivot ?? vertex.drawingPolygon.vertices.at(-1);
    }
    if (objectToolIds.includes(state.activeToolId)) {
      return this.rawMousePosition ?? state.mousePosition;
    }
  }

  private clearAxisLock(keepHeld = false) {
    if (!keepHeld) this.axisLockHeld = false;
    this.axisLockOrigin = undefined;
    if (this.store.getState().axisLock) {
      this.store.setState({
        axisLock: undefined,
        ...(this.rawMousePosition ? { mousePosition: this.rawMousePosition } : {}),
      });
    }
  }

  private constrainPointerPosition(state: EditorState, position: Position) {
    const previous = this.rawMousePosition;
    this.rawMousePosition = position;
    if (!this.axisLockHeld) return position;
    const availableOrigin = this.getAxisLockOrigin(state);
    if (!availableOrigin) {
      if (state.axisLock) this.clearAxisLock(true);
      this.axisLockOrigin = undefined;
      return position;
    }
    this.axisLockOrigin ??=
      state.activeToolId === "select" || objectToolIds.includes(state.activeToolId)
        ? previous ?? availableOrigin
        : availableOrigin;
    const origin = this.axisLockOrigin;
    let lock = state.axisLock;
    if (!lock) {
      if (
        Math.hypot(position.x - origin.x, position.y - origin.y) * state.zoom < 2
      ) {
        return origin;
      }
      lock = chooseAxisLock(origin, position);
      this.store.setState({ axisLock: lock });
    }
    return constrainToAxis(position, lock);
  }

  private dispatchToolPointerEvent(
    phase: "down" | "move" | "up",
    event: PointerEvent,
  ) {
    const state = this.store.getState();
    const context = getEventContext(
      event as unknown as MouseEvent,
      this.canvas,
      state.viewPortOffset,
      state.zoom,
    );
    if (event.pointerType !== "touch") {
      context.worldPos = this.constrainPointerPosition(state, context.worldPos);
    } else {
      this.clearAxisLock();
    }
    this.store.getState().actions.setGridSnapBypassed(event.altKey);
    this.updateModifierPressed(checkModifierKey(event));
    const forceObjectSelection = event.shiftKey;
    const activeTool = state.actions.getActiveTool();
    this.updateSelectHoverState(
      state,
      context.worldPos,
      forceObjectSelection,
      event.altKey,
    );

    if (phase === "down") {
      activeTool?.onPointerDown?.(event, context);
      const next = this.store.getState();
      if (next.axisLock && !this.getAxisLockOrigin(next)) {
        this.clearAxisLock(true);
      }
      state.actions.setMousePosition(
        next.axisLock && !this.store.getState().axisLock
          ? this.rawMousePosition ?? context.worldPos
          : context.worldPos,
      );
      state.actions.setMouseOnCanvas(true);
      this.updateCanvasCursor(context);
      return;
    }

    if (phase === "move") {
      activeTool?.onPointerMove?.(event, context);
      state.actions.setMousePosition(context.worldPos);
      state.actions.setMouseOnCanvas(true);
      this.updateCanvasCursor(context);
      return;
    }

    const hadAxisLock = Boolean(this.store.getState().axisLock);
    activeTool?.onPointerUp?.(event, context);
    if (event.type === "pointercancel") {
      this.clearAxisLock();
    } else if (state.activeToolId === "select") {
      this.clearAxisLock(true);
    }
    const nextState = this.store.getState();
    if (
      nextState.pictureSelectionMode === "border" ||
      nextState.pictureSelectionMode === "anchor"
    ) {
      const position = hadAxisLock && state.activeToolId === "select"
        ? this.rawMousePosition ?? context.worldPos
        : context.worldPos;
      nextState.actions.setMousePosition(position);
      this.updateSelectHoverState(
        nextState,
        position,
        forceObjectSelection,
        event.altKey,
      );
    }
    this.updateCanvasCursor(context);
  }

  private setCanvasCursor(cursor: string) {
    if (this.currentCursor === cursor) return;
    this.currentCursor = cursor;
    this.canvas.style.cursor = cursor;
  }

  private getMouseEventContext(state: EditorState): EventContext {
    const screenPos = worldToScreen(
      state.mousePosition,
      state.viewPortOffset,
      state.zoom,
    );
    return {
      worldPos: state.mousePosition,
      screenX: screenPos.x,
      screenY: screenPos.y,
    };
  }

  private updateCanvasCursor(context?: EventContext): void {
    if (this.mousePan?.panning) {
      this.setCanvasCursor("grabbing");
      return;
    }
    const state = this.store.getState();
    if (!state.mouseOnCanvas) {
      this.setCanvasCursor("");
      return;
    }

    const activeTool = state.actions.getActiveTool();
    if (!activeTool) {
      this.setCanvasCursor("");
      return;
    }

    const resolvedContext = context ?? this.getMouseEventContext(state);
    const cursor = activeTool.getCursor?.(resolvedContext)?.trim();
    this.setCanvasCursor(cursor || "");
  }

  private getTouchPinchState() {
    if (this.touchPointers.size < 2) return null;

    const [first, second] = Array.from(this.touchPointers.values());
    const pointA = this.getCanvasPoint(first.x, first.y);
    const pointB = this.getCanvasPoint(second.x, second.y);

    return {
      center: {
        x: (pointA.x + pointB.x) / 2,
        y: (pointA.y + pointB.y) / 2,
      },
      distance: Math.hypot(pointB.x - pointA.x, pointB.y - pointA.y),
    };
  }

  private createSyntheticTouchPointerEvent(
    pointerId: number,
    clientX: number,
    clientY: number,
  ): PointerEvent {
    return {
      pointerId,
      pointerType: "touch",
      isPrimary: true,
      button: 0,
      buttons: 0,
      clientX,
      clientY,
      ctrlKey: false,
      shiftKey: false,
      altKey: false,
      metaKey: false,
      preventDefault() {},
      stopPropagation() {},
    } as PointerEvent;
  }

  private beginPendingSelectTouch(pointerId: number) {
    const pending = this.pendingSelectTouch;
    if (pending?.pointerId !== pointerId) return;
    this.pendingSelectTouch = null;
    if (this.store.getState().activeToolId !== "select") return;
    this.activeTouchToolPointerId = pointerId;
    this.dispatchToolPointerEvent("down", pending);
  }

  private endActiveTouchToolInteraction() {
    if (this.activeTouchToolPointerId === null) return;

    const state = this.store.getState();
    if (
      state.activeToolId === "vertex" &&
      state.actions.getToolState<VertexToolState>("vertex")?.variant ===
        "cutConnect"
    ) {
      // A second finger begins a camera gesture, rather than applying a stroke.
      state.actions.getActiveTool()?.clear?.();
      this.activeTouchToolPointerId = null;
      return;
    }

    const pointerPos = this.touchPointers.get(this.activeTouchToolPointerId);
    if (pointerPos) {
      const syntheticEvent = this.createSyntheticTouchPointerEvent(
        this.activeTouchToolPointerId,
        pointerPos.x,
        pointerPos.y,
      );
      if (this.store.getState().activeToolId === "shape") {
        this.store.getState().actions.getActiveTool()?.clear?.();
      } else {
        this.dispatchToolPointerEvent("up", syntheticEvent);
      }
    }

    this.activeTouchToolPointerId = null;
  }

  private cancelTouchContextMenuTimer() {
    if (this.touchContextMenuTimer !== null) {
      window.clearTimeout(this.touchContextMenuTimer);
    }
    this.touchContextMenuTimer = null;
    this.touchContextMenuPointerId = null;
    this.touchContextMenuStart = null;
  }

  private scheduleTouchContextMenu(event: PointerEvent) {
    this.cancelTouchContextMenuTimer();

    this.touchContextMenuPointerId = event.pointerId;
    this.touchContextMenuStart = { x: event.clientX, y: event.clientY };
    this.touchContextMenuTimer = window.setTimeout(() => {
      if (this.touchContextMenuPointerId !== event.pointerId) return;
      if (!this.touchPointers.has(event.pointerId)) return;

      this.pendingSelectTouch = null;
      this.endActiveTouchToolInteraction();
      this.cancelTouchContextMenuTimer();

      const contextMenuEvent = new MouseEvent("contextmenu", {
        bubbles: true,
        cancelable: true,
        clientX: event.clientX,
        clientY: event.clientY,
        screenX: event.screenX,
        screenY: event.screenY,
        ctrlKey: event.ctrlKey,
        shiftKey: event.shiftKey,
        altKey: event.altKey,
        metaKey: event.metaKey,
      });
      this.openActiveToolContextMenu(contextMenuEvent);
    }, TOUCH_CONTEXT_MENU_DELAY_MS);
  }

  private cancelTouchContextMenuIfMoved(event: PointerEvent) {
    if (
      this.touchContextMenuPointerId !== event.pointerId ||
      !this.touchContextMenuStart
    ) {
      return;
    }

    const deltaX = event.clientX - this.touchContextMenuStart.x;
    const deltaY = event.clientY - this.touchContextMenuStart.y;
    if (Math.hypot(deltaX, deltaY) > TOUCH_CONTEXT_MENU_MOVE_TOLERANCE_PX) {
      this.cancelTouchContextMenuTimer();
    }
  }

  private handlePointerDown = (event: PointerEvent) => {
    this.panGesturePointerId = null;
    this.store.setState({ testStartMenu: null, openToolMenuId: null });
    if (event.pointerType === "touch") {
      event.preventDefault();
      this.trySetPointerCapture(event.pointerId);
      this.touchPointers.set(event.pointerId, {
        x: event.clientX,
        y: event.clientY,
      });

      const pinch = this.getTouchPinchState();
      if (pinch) {
        this.cancelTouchContextMenuTimer();
        this.pendingSelectTouch = null;
        this.endActiveTouchToolInteraction();
        this.pinchDistance = pinch.distance;
        this.pinchCenter = pinch.center;
        return;
      }

      this.resetPinchState();
      if (this.store.getState().activeToolId === "select") {
        // Wait until a tap or drag is confirmed. A long press must not change
        // the selection before opening its context menu.
        this.pendingSelectTouch = event;
      } else {
        this.activeTouchToolPointerId = event.pointerId;
        this.dispatchToolPointerEvent("down", event);
      }
      this.scheduleTouchContextMenu(event);
      return;
    }

    this.handlePointerButton(event, true);
  };

  private preventMiddleMouseDefault = (event: MouseEvent) => {
    if (event.button === 1) event.preventDefault();
  };

  private handlePointerButton(event: PointerEvent, pressed: boolean) {
    if (event.button === 1 || event.button === 2) {
      if (pressed) {
        if (this.mousePan) return;
        this.mousePan = {
          pointerId: event.pointerId,
          button: event.button,
          x: event.clientX,
          y: event.clientY,
          panning: false,
        };
        this.panGesturePointerId = event.pointerId;
        this.trySetPointerCapture(event.pointerId);
        this.store.getState().actions.setMouseOnCanvas(true);
      } else if (
        this.mousePan?.pointerId === event.pointerId &&
        this.mousePan.button === event.button
      ) {
        const drag = this.mousePan;
        this.updateMousePan(event);
        // Context actions can change the selection or tool state. Complete
        // any overlapping primary edit before allowing that to happen.
        if (drag.button === 2) this.endPrimaryInteraction(event);
        this.endMousePan(event.pointerId, event.buttons === 0);
        if (drag.button === 2 && !drag.panning)
          this.openActiveToolContextMenu(event);
      }
    } else if (event.button === 0) {
      if (pressed && !this.mousePan?.panning) {
        this.activePrimaryPointerId = event.pointerId;
        this.trySetPointerCapture(event.pointerId);
        this.dispatchToolPointerEvent("down", event);
      } else if (!pressed) {
        this.endPrimaryInteraction(event);
        if (event.buttons === 0) this.tryReleasePointerCapture(event.pointerId);
      }
    }
  }

  private endPrimaryInteraction(event: PointerEvent) {
    if (this.activePrimaryPointerId !== event.pointerId) return;
    this.activePrimaryPointerId = null;
    this.dispatchToolPointerEvent("up", event);
  }

  private handlePointerMove = (event: PointerEvent) => {
    if (event.pointerType === "touch") {
      if (!this.touchPointers.has(event.pointerId)) return;

      event.preventDefault();
      this.touchPointers.set(event.pointerId, {
        x: event.clientX,
        y: event.clientY,
      });
      this.cancelTouchContextMenuIfMoved(event);

      const pinch = this.getTouchPinchState();
      if (pinch) {
        this.cancelTouchContextMenuTimer();
        this.pendingSelectTouch = null;
        this.endActiveTouchToolInteraction();
        const previousCenter = this.pinchCenter;
        const previousDistance = this.pinchDistance;

        if (previousCenter) {
          const state = this.store.getState();
          updateCamera({
            deltaX: pinch.center.x - previousCenter.x,
            deltaY: pinch.center.y - previousCenter.y,
            currentOffset: state.viewPortOffset,
            setCamera: state.actions.setCamera,
            panSpeed: this.panSpeed,
          });
        }

        if (previousDistance && previousDistance > 0) {
          const state = this.store.getState();
          const rawZoomFactor = pinch.distance / previousDistance;
          const zoomFactor = Math.pow(rawZoomFactor, this.pinchPower);
          this.zoomAtAnchor(state.zoom * zoomFactor, pinch.center);
        }

        this.pinchDistance = pinch.distance;
        this.pinchCenter = pinch.center;
        return;
      }

      this.resetPinchState();
      const pending = this.pendingSelectTouch;
      if (
        pending?.pointerId === event.pointerId &&
        Math.hypot(
          event.clientX - pending.clientX,
          event.clientY - pending.clientY,
        ) > TOUCH_CONTEXT_MENU_MOVE_TOLERANCE_PX
      ) {
        this.cancelTouchContextMenuTimer();
        this.beginPendingSelectTouch(event.pointerId);
      }
      if (this.activeTouchToolPointerId === event.pointerId) {
        this.dispatchToolPointerEvent("move", event);
      }
      return;
    }

    // With a mouse, additional button presses/releases arrive as pointermove
    // while another button is held. Route them through the same button handler.
    if (
      event.pointerType === "mouse" &&
      (event.button === 0 || event.button === 1 || event.button === 2)
    ) {
      const mask =
        event.button === 0
          ? LEFT_BUTTON_MASK
          : event.button === 1
            ? MIDDLE_BUTTON_MASK
            : RIGHT_BUTTON_MASK;
      const pressed = (event.buttons & mask) !== 0;
      if (pressed)
        this.store.setState({ testStartMenu: null, openToolMenuId: null });
      this.handlePointerButton(event, pressed);
      return;
    }

    if (this.mousePan?.pointerId === event.pointerId) {
      const mask =
        this.mousePan.button === 1 ? MIDDLE_BUTTON_MASK : RIGHT_BUTTON_MASK;
      if (event.buttons & mask) {
        this.updateMousePan(event);
      } else {
        this.endMousePan(event.pointerId, event.buttons === 0);
      }
      return;
    }

    this.dispatchToolPointerEvent("move", event);
  };

  private updateMousePan(event: PointerEvent) {
    const drag = this.mousePan;
    if (!drag) return;

    const deltaX = event.clientX - drag.x;
    const deltaY = event.clientY - drag.y;
    if (!drag.panning && Math.hypot(deltaX, deltaY) < MOUSE_PAN_THRESHOLD_PX) {
      return;
    }

    // Finish a primary edit before moving the camera, never move geometry and
    // the camera as part of the same drag.
    if (!drag.panning) {
      this.endPrimaryInteraction(event);
      this.clearAxisLock();
    }
    drag.panning = true;
    drag.x = event.clientX;
    drag.y = event.clientY;
    this.panCamera(
      deltaX,
      deltaY,
      this.getCanvasPoint(event.clientX, event.clientY),
    );
    this.updateCanvasCursor();
  }

  private endMousePan(pointerId: number, releaseCapture = true) {
    this.mousePan = null;
    if (releaseCapture) this.tryReleasePointerCapture(pointerId);
    this.updateCanvasCursor();
  }

  private handlePointerUp = (event: PointerEvent) => {
    if (event.pointerType === "touch") {
      event.preventDefault();
      this.cancelTouchContextMenuTimer();
      this.touchPointers.delete(event.pointerId);
      this.beginPendingSelectTouch(event.pointerId);

      if (this.activeTouchToolPointerId === event.pointerId) {
        this.dispatchToolPointerEvent("up", event);
        this.activeTouchToolPointerId = null;
      }

      if (this.touchPointers.size < 2) {
        this.resetPinchState();
      }
      if (this.touchPointers.size === 0) {
        this.store.getState().actions.setMouseOnCanvas(false);
        this.updateCanvasCursor();
      }

      this.tryReleasePointerCapture(event.pointerId);
      return;
    }

    this.handlePointerButton(event, false);
    // pointerup ends the pointer's button sequence, even if a prior chord
    // transition was missed. Do not leave a gesture or tool edit active.
    if (this.mousePan?.pointerId === event.pointerId) {
      this.endMousePan(event.pointerId);
    }
    this.endPrimaryInteraction(event);
  };

  private handleLostPointerCapture = (event: PointerEvent) => {
    if (this.pendingSelectTouch?.pointerId === event.pointerId) {
      this.pendingSelectTouch = null;
      this.cancelTouchContextMenuTimer();
      this.touchPointers.delete(event.pointerId);
      return;
    }
    const hadPrimaryInteraction =
      this.activePrimaryPointerId === event.pointerId;
    if (hadPrimaryInteraction) this.activePrimaryPointerId = null;
    if (this.mousePan?.pointerId === event.pointerId) {
      this.endMousePan(event.pointerId);
    }
    // Releasing a camera-only gesture does not finish a tool's edit.
    if (!hadPrimaryInteraction && this.panGesturePointerId === event.pointerId)
      return;

    let primaryInteractionPending = hadPrimaryInteraction;
    settleLostPointerCapture(event, {
      active: () =>
        primaryInteractionPending ||
        Boolean(this.store.history.state.getState().active),
      complete: () => {
        primaryInteractionPending = false;
        this.dispatchToolPointerEvent("up", event);
      },
      cancel: () => {
        this.clearAxisLock();
        this.store.getState().actions.getActiveTool()?.cancelInteraction();
        this.store.history.cancelActive();
      },
    });
  };

  private handlePointerCancel = (event: PointerEvent) => {
    this.clearAxisLock();
    const hadPrimaryInteraction =
      this.activePrimaryPointerId === event.pointerId;
    if (hadPrimaryInteraction) this.activePrimaryPointerId = null;
    if (this.mousePan?.pointerId === event.pointerId) {
      this.endMousePan(event.pointerId);
    }
    if (!hadPrimaryInteraction && this.panGesturePointerId === event.pointerId)
      return;

    const activeTool = this.store.getState().actions.getActiveTool();
    if (
      activeTool instanceof VertexTool &&
      this.store.getState().actions.getToolState<VertexToolState>("vertex")
        ?.variant === "cutConnect"
    ) {
      activeTool.clear();
    }
    if (event.pointerType === "touch") {
      this.cancelTouchContextMenuTimer();
      this.touchPointers.delete(event.pointerId);
      if (this.pendingSelectTouch?.pointerId === event.pointerId) {
        this.pendingSelectTouch = null;
      }

      if (this.activeTouchToolPointerId === event.pointerId) {
        this.dispatchToolPointerEvent("up", event);
        this.activeTouchToolPointerId = null;
      }

      if (this.touchPointers.size < 2) {
        this.resetPinchState();
      }
      if (this.touchPointers.size === 0) {
        this.store.getState().actions.setMouseOnCanvas(false);
        this.updateCanvasCursor();
      }
    } else if (
      hadPrimaryInteraction ||
      this.store.getState().actions.getActiveTool() instanceof SelectTool ||
      this.store.getState().activeToolId === "shape" ||
      activeTool instanceof ArtworkPlacementTool ||
      this.store.getState().actions.getActiveTool() instanceof VertexTool
    ) {
      this.dispatchToolPointerEvent("up", event);
    }

    this.tryReleasePointerCapture(event.pointerId);
    this.updateCanvasCursor();
  };

  private handlePointerLeave = () => {
    this.cancelTouchContextMenuTimer();
    if (this.activePrimaryPointerId === null) this.clearAxisLock();
    const state = this.store.getState();
    state.actions.setMouseOnCanvas(false);
    this.clearSelectHoverState(state);
    this.updateCanvasCursor();
  };

  private handleRightClick = (event: MouseEvent) => {
    event.preventDefault();
    // Touch menus are resolved by the long-press timer, not by the browser.
    if (
      this.touchPointers.size ||
      ("pointerType" in event && event.pointerType === "touch")
    )
      return;
    // Native menus may fire on either pointer-down or pointer-up. The
    // right-button gesture resolves click versus drag on pointer-up.
    if (event.button === 2 && this.panGesturePointerId !== null) return;
    this.openActiveToolContextMenu(event);
  };

  private openActiveToolContextMenu(event: MouseEvent) {
    const state = this.store.getState();
    const context = getEventContext(
      event,
      this.canvas,
      state.viewPortOffset,
      state.zoom,
    );
    const openTestStartMenu = (id?: string | null, selectionMenu = false) => {
      if (!selectionMenu)
        state.actions.getTool<SelectTool>("select")?.closeContextMenu();
      this.store.setState({
        testStartMenu: {
          x: event.clientX,
          y: event.clientY,
          position: context.worldPos,
          selectionMenu,
          ...(id !== undefined ? { id } : {}),
        },
      });
    };
    this.updateSelectHoverState(state, context.worldPos);
    const hoveredObject = this.store
      .getState()
      .actions.getToolState<SelectToolState>("select")?.hoveredObject;
    const test = state.testStarts.items.find(
      (item) => item.position === hoveredObject,
    );
    const testStartId =
      test?.id ?? (hoveredObject === state.start ? null : undefined);

    const activeTool = this.store.getState().actions.getActiveTool();
    if (activeTool?.onRightClick) {
      const consumed = activeTool.onRightClick(event, context);
      if (consumed) {
        if (state.activeToolId === "select")
          openTestStartMenu(testStartId, true);
        return;
      }
    }
    // Let selection resolve objects, pictures, and terrain before treating the
    // canvas as empty space for a new test start.
    if (state.activeToolId === "select") openTestStartMenu(testStartId);
  }

  private getCanvasPoint(clientX: number, clientY: number) {
    const rect = this.canvas.getBoundingClientRect();
    return {
      x: clientX - rect.left,
      y: clientY - rect.top,
    };
  }

  private getCurrentMouseScreenPoint(state: EditorState) {
    return worldToScreen(state.mousePosition, state.viewPortOffset, state.zoom);
  }

  private getKeyboardEventContext(state: EditorState): EventContext {
    const screenPoint = {
      x: this.canvas.width / 2,
      y: this.canvas.height / 2,
    };
    const worldPos = screenToWorld(
      screenPoint,
      state.viewPortOffset,
      state.zoom,
    );

    return {
      worldPos,
      screenX: screenPoint.x,
      screenY: screenPoint.y,
    };
  }

  private syncMousePositionFromScreenPoint(screenPoint: Position) {
    const state = this.store.getState();
    const worldPos = screenToWorld(
      screenPoint,
      state.viewPortOffset,
      state.zoom,
    );

    this.clearAxisLock();
    this.rawMousePosition = worldPos;
    state.actions.setMousePosition(worldPos);
    state.actions.setMouseOnCanvas(true);
    this.updateSelectHoverState(state, worldPos);
    this.updateCanvasCursor({
      worldPos,
      screenX: screenPoint.x,
      screenY: screenPoint.y,
    });
  }

  private zoomAtAnchor(newZoom: number, anchor: { x: number; y: number }) {
    const state = this.store.getState();
    updateZoom({
      newZoom,
      minZoom: this.minZoom,
      maxZoom: this.maxZoom,
      currentZoom: state.zoom,
      setZoom: state.actions.setZoom,
      anchor,
      currentOffset: state.viewPortOffset,
      setCamera: state.actions.setCamera,
    });
  }

  private resetPinchState() {
    this.pinchDistance = null;
    this.pinchCenter = null;
  }

  private panCamera(
    deltaX: number,
    deltaY: number,
    screenPoint = this.getCurrentMouseScreenPoint(this.store.getState()),
  ) {
    const state = this.store.getState();
    updateCamera({
      deltaX,
      deltaY,
      currentOffset: state.viewPortOffset,
      setCamera: state.actions.setCamera,
      panSpeed: this.panSpeed,
    });
    this.syncMousePositionFromScreenPoint(screenPoint);
  }

  private handleWheel = (event: WheelEvent) => {
    event.preventDefault();
    const state = this.store.getState();
    const screenPoint = this.getCanvasPoint(event.clientX, event.clientY);
    const { mouseWheel, wheelZoomSpeed } = state.cameraNavigation;

    // Mouse wheels and trackpad scrolling share the same preference.
    // Browsers report trackpad pinch gestures as Ctrl + wheel.
    const { deltaMode, deltaX, deltaY } = event;
    const scale =
      deltaMode === WheelEvent.DOM_DELTA_LINE
        ? 100 / 3
        : deltaMode === WheelEvent.DOM_DELTA_PAGE
          ? this.canvas.clientHeight
          : 1;
    const x = deltaX * scale;
    const y = deltaY * scale;
    const modifierZoom = event.ctrlKey || event.metaKey;
    const scrollZoom = mouseWheel === "zoom" && !event.shiftKey;

    if (modifierZoom || scrollZoom) {
      const zoomDelta = (y * wheelZoomSpeed) / this.wheelStep;
      this.zoomAtAnchor(state.zoom * Math.pow(2, -zoomDelta), screenPoint);
      this.syncMousePositionFromScreenPoint(screenPoint);
      return;
    }

    if (event.shiftKey) {
      this.panCamera(-(x || y) * WHEEL_PAN_MULTIPLIER, 0, screenPoint);
      return;
    }

    this.panCamera(
      -x * WHEEL_PAN_MULTIPLIER,
      -y * WHEEL_PAN_MULTIPLIER,
      screenPoint,
    );
  };

  private updateModifierPressed(pressed: boolean) {
    if (this.modifierPressed === pressed) return;
    this.modifierPressed = pressed;
    this.store
      .getState()
      .actions.getTool<VertexTool>("vertex")
      ?.setAutoGrassSurfaceOnly(pressed);
    this.requestRender();
  }

  private setBoundsHidden(hidden: boolean) {
    if (this.boundsHidden === hidden) return;
    this.boundsHidden = hidden;
    this.requestRender();
  }

  private handleKeyDown = (event: KeyboardEvent) => {
    this.store.getState().actions.setGridSnapBypassed(event.altKey);
    this.updateModifierPressed(checkModifierKey(event));
    this.pressedKeys.add(event.code);
    const state = this.store.getState();
    if (state.isPlayMode) {
      // Escape must also work before the play renderer has finished loading.
      // Dialogs and menus handle their own Escape key.
      if (
        event.code === "Escape" &&
        !event.defaultPrevented &&
        !isUserTyping(event.target) &&
        !isUserTyping() &&
        !(
          event.target instanceof Element &&
          event.target.closest('[role="dialog"], [role="menu"]')
        )
      ) {
        state.actions.stopPlayMode();
        event.preventDefault();
      }
      return;
    }
    const placementState =
      state.actions.getToolState<PlacementPropertiesMenuState>(
        state.activeToolId,
      );
    if (event.key === "Escape" && placementState?.propertiesMenu) {
      state.actions.setToolState(state.activeToolId, {
        propertiesMenu: undefined,
      });
      event.preventDefault();
      return;
    }
    if (isUserTyping(event.target) || isUserTyping()) return;
    if (
      event.target instanceof Element &&
      (event.target.closest('[role="menu"]') ||
        (event.target.closest('[aria-haspopup="menu"]') &&
          ["Enter", " ", "ArrowUp", "ArrowDown"].includes(event.key)))
    ) {
      return;
    }

    if (getSpectatedRider(state.collaboration)) return;

    const keyboardContext = this.getKeyboardEventContext(state);
    const key = event.key.toUpperCase();
    const modifier = checkModifierKey(event);
    if (key === "ESCAPE") this.clearAxisLock();

    if (
      key === TOGGLE_BOUNDS_SHORTCUT &&
      !event.ctrlKey &&
      !event.metaKey &&
      !event.altKey &&
      !event.shiftKey &&
      !event.isComposing &&
      !event.defaultPrevented &&
      !(
        event.target instanceof Element &&
        event.target.closest('[role="dialog"]')
      )
    ) {
      if (!event.repeat) this.setBoundsHidden(!this.boundsHidden);
      event.preventDefault();
      return;
    }

    if (
      isLevelGrassShortcut(event) &&
      !event.defaultPrevented &&
      !(
        event.target instanceof Element &&
        event.target.closest('[role="dialog"]')
      )
    ) {
      if (!event.repeat) {
        const vertex = state.actions.getTool<VertexTool>("vertex");
        if (event.shiftKey) vertex?.clearGrass();
        else vertex?.autoGrassAll();
      }
      event.preventDefault();
      return;
    }

    if (
      key === AXIS_LOCK_SHORTCUT &&
      !event.shiftKey &&
      !event.ctrlKey &&
      !event.metaKey &&
      !event.altKey &&
      !event.isComposing &&
      !event.defaultPrevented &&
      !(
        event.target instanceof Element &&
        event.target.closest('[role="dialog"]')
      )
    ) {
      if (!event.repeat && state.mouseOnCanvas && !state.openToolMenuId) {
        this.axisLockHeld = true;
        this.axisLockOrigin = this.getAxisLockOrigin(state);
        this.requestRender();
      }
      event.preventDefault();
      return;
    }

    const vertexVariantShortcuts: Partial<Record<string, VertexToolVariant>> =
      event.shiftKey
        ? {
            B: "brush",
            D: "draw",
            P: "pipe",
            F: "frame",
            G: "autoGrass",
            S: "smooth",
            X: "cutConnect",
          }
        : {};
    const variant = vertexVariantShortcuts[key];
    if (
      variant &&
      !event.metaKey &&
      !event.ctrlKey &&
      !event.altKey &&
      !event.isComposing
    ) {
      const vertexState = state.actions.getToolState<VertexToolState>(
        defaultTools.vertex.id,
      );
      if (
        !event.repeat &&
        (state.activeToolId !== defaultTools.vertex.id ||
          vertexState?.variant !== variant)
      ) {
        state.actions.activateTool(defaultTools.vertex.id, variant);
      }
      event.preventDefault();
      return;
    }

    // Panel navigation takes priority over drawing and play-mode shortcuts.
    if (state.openToolMenuId && (key === "ENTER" || key === "ESCAPE")) {
      state.actions.setToolMenuOpen(false);
      event.preventDefault();
      return;
    }
    if (event.repeat && key === "ENTER") return;

    if (
      isGoToPlayStartShortcut(
        event,
        state.playSettings.keyBindings,
        this.pressedKeys,
      )
    ) {
      const screenPoint = this.getCurrentMouseScreenPoint(state);
      goToTestStart(this.store, activeTestStart(state).position, this.canvas);
      this.syncMousePositionFromScreenPoint(screenPoint);
      event.preventDefault();
      return;
    }

    if (matchesKeyboardShortcut(event, objectToolGroup.shortcut)) {
      if (!event.repeat) {
        const isObjectToolActive = objectToolIds.includes(state.activeToolId);
        if (!isObjectToolActive) {
          state.actions.activateTool(state.lastObjectToolId);
        }
        state.actions.setToolMenuOpen(
          !isObjectToolActive || state.openToolMenuId !== defaultTools.apple.id,
          defaultTools.apple.id,
        );
      }
      event.preventDefault();
      return;
    }

    const currentTool = state.actions.getActiveTool();
    if (
      currentTool?.meta.menuBehavior === "options" &&
      matchesKeyboardShortcut(event, currentTool.meta.shortcut)
    ) {
      if (!event.repeat) {
        state.actions.setToolMenuOpen(
          state.openToolMenuId !== state.activeToolId,
        );
      }
      event.preventDefault();
      return;
    }

    if (
      !event.metaKey &&
      !event.ctrlKey &&
      !event.altKey &&
      !event.isComposing
    ) {
      if (
        event.key === " " &&
        !event.shiftKey &&
        objectToolIds.includes(state.activeToolId)
      ) {
        if (!event.repeat) {
          const index = objectToolIds.indexOf(state.activeToolId);
          state.actions.activateTool(
            objectToolIds[(index + 1) % objectToolIds.length],
          );
        }
        event.preventDefault();
        return;
      }
    }

    const panDirection = KEYBOARD_PAN_DIRECTIONS.get(event.key);
    if (
      panDirection &&
      event.target instanceof Element &&
      event.target.closest('[role="dialog"]')
    ) {
      return;
    }

    // Let active tool handle the key first
    const activeTool = state.actions.getActiveTool();
    if (activeTool?.onKeyDown) {
      const consumed = activeTool.onKeyDown(event, keyboardContext);
      if (consumed) {
        this.refreshSelectionHoverForModifierKeys(state, event);
        return;
      }
    }

    this.refreshSelectionHoverForModifierKeys(state, event);

    if (modifier && key === "A") {
      if (state.activeToolId !== "select") {
        state.actions.activateTool("select");
      }
      this.selectAllVisible();
      event.preventDefault();
      return;
    }

    for (const tool of state.toolsMap.values()) {
      if (matchesKeyboardShortcut(event, tool.meta.shortcut)) {
        if (
          !event.repeat &&
          (tool.meta.id !== defaultTools.select.id ||
            state.activeToolId !== tool.meta.id)
        ) {
          state.actions.activateTool(
            tool.meta.id,
            tool.meta.menuBehavior === "toolGroup" ? "normal" : undefined,
          );
          if (tool.meta.menuBehavior === "options") {
            state.actions.setToolMenuOpen(true);
          }
        }
        event.preventDefault();
        return;
      }

      for (const [variantKey, variantMeta] of Object.entries(
        tool.meta.variants || {},
      )) {
        // These variants are handled above with explicit modifier checks.
        if (
          ["cutConnect", "brush", "draw", "autoGrass", "smooth"].includes(
            variantKey,
          )
        )
          continue;
        if (variantMeta.shortcut.toUpperCase() === key) {
          // If tool is already active, let onKeyDown handle it (toggle)
          if (state.activeToolId === tool.meta.id) {
            return; // Falls through to tool's onKeyDown
          }
          state.actions.activateTool(tool.meta.id, variantKey);
          return;
        }
      }
    }

    if (modifier) {
      if (event.key === "y" || (key === "Z" && event.shiftKey)) {
        this.redo();
        event.preventDefault();
        return;
      }
      if (event.key === "z") {
        this.undo();
        event.preventDefault();
        return;
      }
      if (event.key === "d" && event.shiftKey) {
        this.toggleDebugMode();
        event.preventDefault();
        return;
      }
    }

    if (panDirection) {
      event.preventDefault();
      if (!event.repeat) {
        this.keyboardPanKeys.add(event.key);
        if (this.keyboardPanFrame === null) {
          this.keyboardPanTime = performance.now();
          this.keyboardPanFrame = requestAnimationFrame(this.stepKeyboardPan);
        }
      }
      return;
    }

    if (
      key === FIT_TO_VIEW_SHORTCUT &&
      !event.metaKey &&
      !event.ctrlKey &&
      !event.altKey &&
      !event.shiftKey &&
      !event.isComposing &&
      !event.defaultPrevented &&
      !(
        event.target instanceof Element &&
        event.target.closest('[role="dialog"]')
      )
    ) {
      if (!event.repeat) this.fitToView();
      event.preventDefault();
      return;
    }

    // Handle other shortcuts
    const shortcuts: Record<string, () => void> = {
      Enter: () => {
        if (
          state.activeToolId === "select" &&
          !event.metaKey &&
          !event.ctrlKey &&
          !event.altKey &&
          !event.shiftKey &&
          !event.isComposing
        ) {
          const selection =
            state.actions.getToolState<SelectToolState>("select");
          if (
            selection &&
            !selection.selectedVertices.length &&
            !selection.selectedPictures.length &&
            !selection.isDragging &&
            !selection.isMarqueeSelecting &&
            !selection.transformMode
          ) {
            const selectedTestStart = state.testStarts.items.find(
              (item) =>
                selection.selectedObjects.length === 1 &&
                item.position === selection.selectedObjects[0],
            );
            if (selectedTestStart) {
              state.actions.activateTestStart(selectedTestStart.id);
            } else if (
              selection.selectedObjects.length === 1 &&
              selection.selectedObjects[0] === state.start
            ) {
              state.actions.activateTestStart(null);
            }
          }
        }
        state.actions.startPlayMode();
        event.preventDefault();
      },
      Escape: () => state.actions.activateTool("select"),
    };
    const zoomDelta = getAdjustmentDelta(event.key, "primary");
    if (zoomDelta) this.zoomInOut(zoomDelta * this.zoomStep);
    else shortcuts[event.key]?.();
  };

  private stepKeyboardPan = (time: number) => {
    const state = this.store.getState();
    if (
      state.isPlayMode ||
      getSpectatedRider(state.collaboration) ||
      (state.activeToolId === "select" &&
        state.actions.getTool<SelectTool>("select")?.hasSelection()) ||
      isUserTyping() ||
      document.activeElement?.closest('[role="dialog"], [role="menu"]')
    ) {
      this.cancelKeyboardPan();
      return;
    }

    let x = 0;
    let y = 0;
    for (const [key, direction] of KEYBOARD_PAN_DIRECTIONS) {
      if (!this.keyboardPanKeys.has(key)) continue;
      x += direction.x;
      y += direction.y;
    }

    const elapsed = Math.min(Math.max(0, time - this.keyboardPanTime), 32);
    if (x || y) {
      const distance =
        (KEYBOARD_PAN_VIEWPORTS_PER_SECOND *
          this.canvas.clientHeight *
          elapsed) /
        (1000 * Math.hypot(x, y));
      this.panCamera(x * distance, y * distance);
    }
    this.keyboardPanTime = time;
    this.keyboardPanFrame = requestAnimationFrame(this.stepKeyboardPan);
  };

  private cancelKeyboardPan() {
    if (this.keyboardPanFrame !== null)
      cancelAnimationFrame(this.keyboardPanFrame);
    this.keyboardPanFrame = null;
    this.keyboardPanKeys.clear();
  }

  // Read the live key state when the lazy play overlay actually initializes,
  // rather than the snapshot from the Enter keydown.
  public getPressedKeys(): string[] {
    return Array.from(this.pressedKeys);
  }

  private handleKeyUp = (event: KeyboardEvent) => {
    if (
      this.keyboardPanKeys.delete(event.key) &&
      this.keyboardPanKeys.size === 0
    ) {
      this.cancelKeyboardPan();
    }
    this.store.getState().actions.setGridSnapBypassed(event.altKey);
    this.updateModifierPressed(checkModifierKey(event));
    this.pressedKeys.delete(event.code);
    if (event.code === "KeyX" || event.key.toUpperCase() === AXIS_LOCK_SHORTCUT)
      this.clearAxisLock();
    const state = this.store.getState();
    if (!state.isPlayMode && !isUserTyping())
      state.actions
        .getActiveTool()
        ?.onKeyUp?.(event, this.getKeyboardEventContext(state));
    this.refreshSelectionHoverForModifierKeys(state, event);
  };

  private zoomInOut(step: number) {
    const state = this.store.getState();
    const anchor = { x: this.canvas.width / 2, y: this.canvas.height / 2 };
    const stepSize = Math.max(0, Math.abs(step));
    const stepFactor = 1 + stepSize / KEYBOARD_ZOOM_STEP_DIVISOR;
    const zoomFactor = step >= 0 ? stepFactor : 1 / stepFactor;

    this.zoomAtAnchor(state.zoom * zoomFactor, anchor);
  }

  public zoomIn(step = this.zoomStep) {
    this.zoomInOut(step);
  }

  public zoomOut(step = this.zoomStep) {
    this.zoomInOut(-step);
  }

  public undo() {
    this.store.history.undo();
  }

  public redo() {
    this.store.history.redo();
  }

  public importLevel(level: EditorLevel): void {
    const state = this.store.getState();
    if (state.isPlayMode) return;

    state.actions
      .getTool<SelectTool>("select")
      ?.importLevelContent(level, this.getKeyboardEventContext(state).worldPos);
  }

  private selectAllVisible(): boolean {
    const state = this.store.getState();
    const selectTool = state.actions.getTool<SelectTool>("select");
    if (!selectTool) return false;

    return selectTool.selectAllVisible((picture) =>
      Boolean(this.getPictureWorldDimensions(picture)),
    );
  }

  private handleResize = () => {
    const rect = this.canvas.parentElement?.getBoundingClientRect();
    if (rect) {
      this.resize(Math.floor(rect.width), Math.floor(rect.height));
    }
  };

  public fitToView() {
    const state = this.store.getState();
    fitToView({
      canvas: this.canvas,
      polygons: state.polygons,
      apples: state.apples,
      killers: state.killers,
      flowers: state.flowers,
      start: state.start,
      minZoom: this.minZoom,
      maxZoom: this.maxZoom,
      setCamera: state.actions.setCamera,
      setZoom: state.actions.setZoom,
    });
  }

  private startRenderLoop() {
    this.requestRender();
  }

  private handleContextLost = (event: Event) => {
    // Allow the browser to restore the context. Its GPU resources are invalid.
    event.preventDefault();
    this.riderNameTags.destroy();
    this.worldRenderer?.destroy();
    this.worldRenderer = undefined;
    if (this.animationId !== null) {
      cancelAnimationFrame(this.animationId);
      this.animationId = null;
    }
  };

  private handleContextRestored = () => {
    this.worldRenderer = createWorldSceneRenderer({
      canvas: this.canvas,
      lgrAssets: this.lgrAssets,
      backend: this.rendererBackend,
    });
    this.requestRender();
  };

  private requestRender() {
    if (!this.worldRenderer) return;
    this.needsRender = true;
    // The ride has its own opaque canvas. Keep the editor dirty so that
    // exiting play mode redraws the latest document, camera and overlays.
    if (this.store.getState().isPlayMode) {
      if (this.animationId !== null) {
        cancelAnimationFrame(this.animationId);
        this.animationId = null;
      }
      return;
    }
    if (this.animationId !== null) return;

    this.animationId = requestAnimationFrame(() => {
      this.animationId = null;
      this.flushRender();
    });
  }

  public setLgrAssets(lgrAssets: LgrAssets) {
    this.lgrAssets = lgrAssets;
    this.worldRenderer?.setLgrAssets(lgrAssets);
    this.requestRender();
  }

  public createImageExport({
    includeStart = true,
    flat = false,
  } = {}): ImageExport {
    const state = this.store.getState();
    const start = includeStart ? state.start : undefined;
    const scenes = new Map<string, ReturnType<typeof this.buildScene>>();
    for (const area of ["view", "level"] as const) {
      let cameraState = state;
      let viewportSize = {
        width: this.canvas.width,
        height: this.canvas.height,
      };
      if (area === "level") {
        let zoom = state.zoom;
        let offset = state.viewPortOffset;
        const pictureBounds = state.pictures.flatMap((picture) => {
          const size = getPictureWorldDimensions(picture, this.lgrAssets);
          return size
            ? [
                picture.position,
                {
                  x: picture.position.x + size.width,
                  y: picture.position.y + size.height,
                },
              ]
            : [picture.position];
        });
        fitToView({
          canvas: this.canvas,
          polygons: state.polygons,
          apples: state.apples,
          killers: [...state.killers, ...pictureBounds],
          flowers: state.flowers,
          start,
          minZoom: this.minZoom,
          maxZoom: this.maxZoom,
          setCamera: (x, y) => {
            offset = { x, y };
          },
          setZoom: (value) => {
            zoom = value;
          },
        });
        const bounds = calculateBoundingBox({
          polygons: state.polygons,
          apples: state.apples,
          killers: [...state.killers, ...pictureBounds],
          flowers: state.flowers,
          start,
        });
        // Frame the level itself instead of retaining the editor window's aspect ratio.
        const padding = 2;
        viewportSize = {
          width: Math.max(
            1,
            Math.ceil((bounds.maxX - bounds.minX + padding * 2) * zoom),
          ),
          height: Math.max(
            1,
            Math.ceil((bounds.maxY - bounds.minY + padding * 2) * zoom),
          ),
        };
        offset = {
          x: -(bounds.minX - padding) * zoom,
          y: -(bounds.minY - padding) * zoom,
        };
        cameraState = { ...state, zoom, viewPortOffset: offset };
      }
      for (const appearance of ["shown", "game"] as const) {
        const game = appearance === "game";
        const exportState = game
          ? {
              ...cameraState,
              levelVisibility: {
                ...cameraState.levelVisibility,
                useGroundSkyTextures: true,
                useGrassTextures: true,
                zoomTextures: true,
                showObjects: true,
                showPictures: true,
                showTextures: true,
                showPolygons: true,
                showGroundBounds: false,
                showGrassBounds: false,
                showObjectBounds: false,
                showPictureBounds: false,
                showTextureBounds: false,
              },
            }
          : cameraState;
        const scene = this.buildScene(exportState, !game, viewportSize);
        if (flat) {
          scene.ground = "ground";
          scene.sky = "sky";
          scene.polygons = scene.polygons.filter((polygon) => !polygon.isGrass);
          scene.visibility = {
            ...scene.visibility,
            useGroundSkyTextures: false,
            useGrassTextures: false,
            showGroundBounds: false,
            showGrassBounds: false,
            showPolygons: true,
            showGroundFill: true,
            groundOpacity: 1,
            showGrassFill: true,
          };
          scene.drawItems = [];
          scene.backgroundOverlays = [];
          scene.referenceImages = [];
          scene.overlays = [
            ...state.apples.map(({ position }) => ({
              center: position,
              fillColor: colors.apple,
            })),
            ...state.flowers.map((center) => ({
              center,
              fillColor: colors.flower,
            })),
            ...state.killers.map((center) => ({
              center,
              fillColor: colors.killer,
            })),
            ...(start ? [{ center: start, fillColor: colors.start }] : []),
          ].map((marker) => ({
            type: "circle" as const,
            radius: 0.4,
            ...marker,
          }));
        }
        if (!includeStart) {
          scene.drawItems = scene.drawItems.filter(
            (item) => item.type !== "start",
          );
        }
        scenes.set(`${area}-${appearance}`, scene);
      }
    }
    return new ImageExport(
      this.lgrAssets,
      (options: ImageExportOptions) =>
        scenes.get(`${options.area}-${options.appearance}`)!,
    );
  }

  private flushRender() {
    if (this.store.getState().isPlayMode) return;
    const shouldAnimate = this.shouldAnimate();
    if (!this.needsRender && !shouldAnimate) {
      return;
    }

    this.needsRender = false;
    this.render();
    if (
      import.meta.env.DEV &&
      performance.getEntriesByName("bear:playtest-exit", "mark").length
    ) {
      performance.measure("bear:playtest-exit-to-draw", "bear:playtest-exit");
      performance.clearMarks("bear:playtest-exit");
    }

    if (this.needsRender || this.shouldAnimate()) {
      this.requestRender();
    }
  }

  private shouldAnimate() {
    const state = this.store.getState();
    if (this.debugMode) return true;
    if (this.remoteRiders.animating) return true;
    if (!state.animateSprites) return false;
    if (!state.levelVisibility.showObjectAnimations) return false;
    return (
      state.levelVisibility.showObjects &&
      (!this.lgrAssets.isReady() || this.hasAnimatedObjects)
    );
  }

  private setupStoreListeners() {
    // Subscribe directly to fitToViewTrigger changes
    const state = this.store.getState();
    let lastFitToViewTrigger = state.fitToViewTrigger;
    let lastCurrentTool = state.activeToolId;

    this.unsubscribeStore = this.store.subscribe((state, previous) => {
      const currentTrigger = state.fitToViewTrigger;
      if (currentTrigger !== lastFitToViewTrigger) {
        lastFitToViewTrigger = currentTrigger;
        this.fitToView();
      }

      // Subscribe to tool changes
      const currentTool = state.activeToolId;
      if (currentTool !== lastCurrentTool) {
        lastCurrentTool = currentTool;
        this.clearAxisLock();
        if (this.pendingSelectTouch) {
          this.pendingSelectTouch = null;
          this.cancelTouchContextMenuTimer();
        }
        this.updateCanvasCursor();
        if (currentTool !== "select") {
          this.clearSelectHoverState(state);
        } else if (state.mouseOnCanvas) {
          this.updateSelectHoverState(state, state.mousePosition);
        }
      }

      const vertex = state.toolState.vertex as VertexToolState | undefined;
      const previousVertex = previous.toolState.vertex as VertexToolState | undefined;
      if (
        (state.isPlayMode && !previous.isPlayMode) ||
        (currentTool === "vertex" && vertex?.variant !== previousVertex?.variant)
      ) {
        this.clearAxisLock();
      }
      if (
        state.pictureSelectionMode !== previous.pictureSelectionMode &&
        state.activeToolId === "select" &&
        state.mouseOnCanvas
      ) {
        this.updateSelectHoverState(state, state.mousePosition);
      }
      this.requestRender();
    });
  }

  private buildScene(
    state = this.store.getState(),
    includeEditor = true,
    viewportSize = { width: this.canvas.width, height: this.canvas.height },
    hideBounds = false,
  ) {
    const viewportRect = getViewportWorldRectFromOffset({
      width: viewportSize.width,
      height: viewportSize.height,
      offsetX: state.viewPortOffset.x,
      offsetY: state.viewPortOffset.y,
      zoom: state.zoom,
    });
    const scene = buildEditorWorldScene({
      state,
      includeDrafts: includeEditor,
      viewportSize,
      viewportRect,
      resolvePictureDimensions: (picture) =>
        getPictureWorldDimensions(picture, this.lgrAssets),
    });
    const activeTool = state.actions.getActiveTool();
    if (hideBounds) {
      // Only change the render scene, not visibility preferences or hit testing.
      scene.visibility.showGroundBounds = false;
      scene.visibility.showGrassBounds = false;
      for (const item of scene.drawItems) item.showBounds = false;
    }
    const pictureAnchorOverlays =
      includeEditor && !hideBounds && state.pictureSelectionMode === "anchor"
        ? scene.drawItems.flatMap((item) =>
            item.type === "picture" &&
            item.showBounds &&
            item.selectionMode === "anchor"
              ? [
                  createPictureAnchorOverlay(
                    item.position,
                    state.zoom,
                    item.boundsColor ?? uiColors.boundsIdle,
                    item.boundsOpacity,
                  ),
                ]
              : [],
          )
        : [];
    const overlays = includeEditor
      ? [
          ...pictureAnchorOverlays,
          ...(hideBounds ? [] : this.getEditorOverlays(state, viewportRect)),
          ...getTopologyOverlays(state, this.lgrAssets),
          ...(state.axisLock && state.mouseOnCanvas && this.getAxisLockOrigin(state)
            ? getAxisLockGuide(
                state.axisLock,
                viewportRect,
                state.zoom,
                uiColors.boundsSelected,
              )
            : []),
          ...(!hideBounds || state.activeToolId === "select"
            ? (activeTool?.getWorldOverlays?.({
                viewportRect,
                modifierPressed: this.modifierPressed,
                hideBounds,
              }) ?? [])
            : []),
        ]
      : [];
    scene.overlays = [
      ...overlays.filter((overlay) => overlay.layer !== "top"),
      ...overlays.filter((overlay) => overlay.layer === "top"),
    ];
    return scene;
  }

  private render() {
    const state = this.store.getState();
    const scene = this.buildScene(
      withRemoteMoves(state),
      true,
      undefined,
      this.boundsHidden &&
        !state.isPlayMode &&
        !getSpectatedRider(state.collaboration),
    );
    addRemoteDrafts(scene, state);
    const riders = this.remoteRiders.sample(
      state.collaboration?.participants,
      performance.now(),
    );
    for (const { bike } of riders) scene.drawItems.push(bike);
    this.worldRenderer?.render(scene);
    this.riderNameTags.render(riders, scene.viewport);
    // Use the actual culled draw queue, including previews and remote drafts.
    // Static sprites and offscreen/hidden objects do not need animation frames.
    this.hasAnimatedObjects =
      scene.animateSprites &&
      scene.visibility.showObjectAnimations &&
      scene.visibility.showObjects &&
      scene.drawItems.some(
        (item) =>
          item.type === "object" &&
          (getObjectSprite(this.lgrAssets, {
            kind: item.objectKind,
            animation: item.animation,
          })?.width ?? 0) >=
            2 * OBJECT_FRAME_PX,
      );
  }

  private refreshSelectionHoverForModifierKeys(
    state: EditorState,
    event: KeyboardEvent,
  ) {
    if (
      state.activeToolId !== "select" ||
      !state.mouseOnCanvas ||
      !this.isSelectionModifierKey(event.code)
    ) {
      return;
    }

    this.updateSelectHoverState(
      state,
      state.mousePosition,
      event.shiftKey,
      event.altKey,
    );
  }

  private isSelectionModifierKey(code: string): boolean {
    return (
      code === "ShiftLeft" ||
      code === "ShiftRight" ||
      code === "AltLeft" ||
      code === "AltRight" ||
      code === "AltGraph"
    );
  }

  private updateSelectHoverState(
    state: EditorState,
    worldPos: Position,
    forceObjectSelection = false,
    selectPolygonContents = false,
  ) {
    const activeTool = state.actions.getActiveTool();
    if (activeTool?.meta.id !== "select") {
      this.clearSelectHoverState(state);
      return;
    }

    const selectState = state.actions.getToolState<SelectToolState>("select");
    if (selectState?.isDragging || selectState?.isMarqueeSelecting) {
      return;
    }

    const nextHover =
      selectPolygonContents &&
      activeTool instanceof SelectTool &&
      !selectState?.transformMode &&
      activeTool.findPolygonContentsTarget(worldPos)
        ? { hoveredObject: undefined, hoveredPictureBounds: undefined }
        : this.resolveSelectHoverTarget(state, worldPos, forceObjectSelection);
    const currentHover = selectState;
    const currentPictureBounds = currentHover?.hoveredPictureBounds;
    const nextPictureBounds = nextHover.hoveredPictureBounds;

    const isSameHover =
      currentHover?.hoveredObject === nextHover.hoveredObject &&
      currentPictureBounds?.position === nextPictureBounds?.position &&
      currentPictureBounds?.width === nextPictureBounds?.width &&
      currentPictureBounds?.height === nextPictureBounds?.height &&
      currentPictureBounds?.distance === nextPictureBounds?.distance;
    if (isSameHover) return;

    state.actions.setToolState<SelectToolState>("select", nextHover);
  }

  private clearSelectHoverState(state: EditorState) {
    const selectState = state.actions.getToolState<SelectToolState>("select");
    if (!selectState?.hoveredObject && !selectState?.hoveredPictureBounds) {
      return;
    }

    state.actions.setToolState<SelectToolState>("select", {
      hoveredObject: undefined,
      hoveredPictureBounds: undefined,
    });
  }

  private resolveSelectHoverTarget(
    state: EditorState,
    worldPos: Position,
    forceObjectSelection = false,
  ): Pick<SelectToolState, "hoveredObject" | "hoveredPictureBounds"> {
    const visibility = new SelectionVisibility(state);
    const viewportRect = getViewportWorldRectFromOffset({
      width: this.canvas.width,
      height: this.canvas.height,
      offsetX: state.viewPortOffset.x,
      offsetY: state.viewPortOffset.y,
      zoom: state.zoom,
    });

    // Selection priority:
    // 1) Active selected objects (for bikes/players we intentionally use bounds-only).
    // 2) Objects behind/under visible pictures/textures unless forced.
    // 3) Visible picture/texture pixels, then selectable bounds.
    const toolState = state.actions.getToolState<SelectToolState>("select");
    const pictureCandidates: Array<{
      picture: Picture;
      width: number;
      height: number;
      isVisible: boolean;
    }> = [];

    for (let index = 0; index < state.pictures.length; index++) {
      const picture = state.pictures[index]!;
      if (!visibility.pictureSelectable(picture)) continue;
      if (
        !isPictureVisible(picture, viewportRect, (candidate) =>
          getPictureWorldDimensions(candidate, this.lgrAssets),
        )
      ) {
        continue;
      }
      const mode = state.pictureSelectionMode;
      const pictureDimensions =
        this.getPictureWorldDimensions(picture) ??
        (mode === "anchor" ? { width: 0, height: 0 } : null);
      if (!pictureDimensions) continue;

      const { width, height } = pictureDimensions;
      const { x, y } = picture.position;
      const restricted = mode === "border" || mode === "anchor";
      if (
        restricted
          ? !hitsPictureSelectionHandle(
              worldPos,
              picture.position,
              pictureDimensions,
              mode,
              state.zoom,
            )
          : !isPointInRect(worldPos, {
              minX: x,
              minY: y,
              maxX: x + width,
              maxY: y + height,
            })
      ) {
        continue;
      }

      const hitsSilhouette = isWorldPointInPictureVisiblePixel(
        worldPos,
        picture,
        this.lgrAssets,
      );
      const isVisible =
        hitsSilhouette &&
        this.isPicturePixelVisibleInRegion(state, picture, worldPos);
      const isSelected = toolState?.selectedPictures.includes(picture.position);
      // Outlines are independent of clipping. Once selected, the clipped part
      // of the picture's bounds is also a drag target, even over transparent
      // pixels where grabbing the silhouette precisely is difficult on touch.
      const hitsPictureBounds = hitsSilhouette
        ? state.levelVisibility.showPictureBounds || isSelected
        : isSelected &&
          !this.isPicturePixelVisibleInRegion(state, picture, worldPos);
      if (
        !restricted &&
        !isVisible &&
        !usesRectangularPictureBounds(picture) &&
        !hitsPictureBounds
      ) {
        continue;
      }

      pictureCandidates.push({
        picture,
        width,
        height,
        isVisible,
      });
    }

    pictureCandidates.sort((a, b) =>
      comparePictureLayers(a.picture, b.picture),
    );

    const frontmostVisiblePicture = pictureCandidates.find(
      (entry) => entry.isVisible,
    );
    const isObjectSelectionBlockedByPicture =
      frontmostVisiblePicture !== undefined &&
      frontmostVisiblePicture.picture.distance < DEFAULT_OBJECT_RENDER_DISTANCE;

    if (
      toolState?.selectedObjects.length &&
      (visibility.objectsSelectable() ||
        toolState.selectedObjects.some((object) =>
          Boolean(findSessionArtifact(state, object)),
        ))
    ) {
      const selectedObject = this.findObjectNearSelectedPosition(
        worldPos,
        toolState.selectedObjects,
        Math.max(selectionThresholds.object / state.zoom, OBJECT_DIAMETER / 2),
        {
          // For already-selected objects, prefer visual bounds over full image hit-area
          // so textures/pictures can win on non-bounds overlap regions.
          allowStartImageSelection: false,
        },
      );
      if (selectedObject) {
        return {
          hoveredObject: selectedObject,
          hoveredPictureBounds: undefined,
        };
      }
    }

    if (forceObjectSelection || !isObjectSelectionBlockedByPicture) {
      const useImageStartSelection =
        state.levelVisibility.showObjects &&
        this.isStartObjectImageSelectionReady();
      const artifact = [...getSessionArtifacts(state)]
        .reverse()
        .find(
          (item) =>
            visibility.artifactSelectable(item) &&
            item.hitTest(worldPos, useImageStartSelection),
        );
      if (artifact)
        return {
          hoveredObject: artifact.position,
          hoveredPictureBounds: undefined,
        };
    }

    if (
      visibility.objectsSelectable() &&
      (forceObjectSelection || !isObjectSelectionBlockedByPicture)
    ) {
      const useImageStartSelection =
        state.levelVisibility.showObjects &&
        this.isStartObjectImageSelectionReady();
      if (
        visibility.kindEnabled("start") &&
        isPointVisible(state.start, viewportRect) &&
        isStartObjectHit(
          worldPos,
          state.start,
          useImageStartSelection ? "boundsWithImage" : "boundsOnly",
          useImageStartSelection,
        )
      ) {
        return {
          hoveredObject: state.start,
          hoveredPictureBounds: undefined,
        };
      }

      const objectGroups = [
        visibility.kindEnabled("flowers") ? state.flowers : [],
        visibility.kindEnabled("killers") ? state.killers : [],
        visibility.kindEnabled("apples")
          ? state.apples.map((apple) => apple.position)
          : [],
      ];
      for (const objects of objectGroups) {
        for (let index = objects.length - 1; index >= 0; index--) {
          const object = objects[index]!;
          if (!isPointVisible(object, viewportRect)) continue;
          const isHovered =
            Math.hypot(worldPos.x - object.x, worldPos.y - object.y) <=
            OBJECT_DIAMETER / 2;
          if (!isHovered) continue;
          return {
            hoveredObject: object,
            hoveredPictureBounds: undefined,
          };
        }
      }
    }

    if (visibility.polygonsSelectable()) {
      const hoveredVertex = findVertexNearPosition(
        worldPos,
        visibility.selectablePolygons(),
        selectionThresholds.vertex / state.zoom,
      );
      if (hoveredVertex) {
        return {
          hoveredObject: undefined,
          hoveredPictureBounds: undefined,
        };
      }

      const hoveredEdge = findPolygonEdgeNearPosition(
        worldPos,
        visibility.selectablePolygons(),
        selectionThresholds.polygonEdge / state.zoom,
        (polygon, edgeIndex) =>
          this.isSelectablePolygonEdge(state, polygon, edgeIndex),
      );
      if (hoveredEdge) {
        return {
          hoveredObject: undefined,
          hoveredPictureBounds: undefined,
        };
      }
    }

    const hoveredPicture = frontmostVisiblePicture ?? pictureCandidates[0];
    if (hoveredPicture) {
      return {
        hoveredObject: undefined,
        hoveredPictureBounds: {
          position: hoveredPicture.picture.position,
          width: hoveredPicture.width,
          height: hoveredPicture.height,
          distance: hoveredPicture.picture.distance,
        },
      };
    }

    return {
      hoveredObject: undefined,
      hoveredPictureBounds: undefined,
    };
  }

  private findObjectNearSelectedPosition(
    position: Position,
    objects: Position[],
    threshold: number,
    options?: {
      allowStartImageSelection?: boolean;
    },
  ) {
    const state = this.store.getState();
    const visibility = new SelectionVisibility(state);
    const useImageStartSelection =
      options?.allowStartImageSelection === true &&
      state.levelVisibility.showObjects &&
      this.isStartObjectImageSelectionReady();
    const startSelectionMode = options?.allowStartImageSelection
      ? "boundsWithImage"
      : "boundsOnly";

    for (const object of objects) {
      if (!visibility.objectSelectable(object)) continue;
      const artifact = findSessionArtifact(state, object);
      if (artifact) {
        if (artifact.hitTest(position, useImageStartSelection)) return object;
        continue;
      }
      if (object === state.start) {
        const isHovered = isStartObjectHit(
          position,
          state.start,
          startSelectionMode,
          useImageStartSelection,
        );
        if (isHovered) return object;
        continue;
      }

      if (findObjectNearPosition(position, [object], threshold)) return object;
    }

    return null;
  }

  private isStartObjectImageSelectionReady(): boolean {
    const requiredSprites = [
      "q1wheel",
      "q1susp1",
      "q1susp2",
      "q1bike",
      "q1body",
      "q1head",
      "q1thigh",
      "q1leg",
      "q1up_arm",
      "q1forarm",
    ];
    return requiredSprites.every((spriteName) =>
      Boolean(this.lgrAssets.getSprite(spriteName)),
    );
  }

  private isSelectablePolygonEdge(
    state: EditorState,
    polygon: Polygon,
    edgeIndex: number,
  ) {
    const toolState = state.actions.getToolState<SelectToolState>("select");
    const polygonSelectionCount =
      toolState?.selectedVertices.filter((sv) => sv.polygon === polygon)
        .length ?? 0;
    const isPolygonFullySelected =
      polygonSelectionCount === polygon.vertices.length &&
      polygonSelectionCount > 0;
    if (isPolygonFullySelected) return true;
    if (!polygon.grass) return true;

    const longestEdgeIndex = getLongestGrassEdgeIndex(polygon);
    if (longestEdgeIndex === -1) return false;
    return edgeIndex !== longestEdgeIndex;
  }

  private isPicturePixelVisibleInRegion(
    state: EditorState,
    picture: Picture,
    point: Position,
  ): boolean {
    if (
      picture.clip === Clip.Unclipped ||
      (picture.clip === Clip.Ground && !state.levelVisibility.showPolygons)
    ) {
      return true;
    }
    const isInGround = isWorldPointInGroundRegion(point, state.polygons);
    return picture.clip === Clip.Ground ? isInGround : !isInGround;
  }

  private getPictureWorldDimensions(picture: Picture) {
    return getPictureWorldDimensions(picture, this.lgrAssets);
  }

  private getEditorOverlays(
    state: EditorState,
    viewportRect: ReturnType<typeof getViewportWorldRectFromOffset>,
  ): WorldRenderOverlayItem[] {
    const overlays: WorldRenderOverlayItem[] = [];
    const selectState = state.actions.getToolState<SelectToolState>("select");
    if (state.activeToolId !== "select") return overlays;

    const hover = selectState?.hoveredPictureBounds;
    const mode = state.pictureSelectionMode;
    const hoverHitsHandle =
      !hover ||
      (mode !== "border" && mode !== "anchor") ||
      hitsPictureSelectionHandle(
        state.mousePosition,
        hover.position,
        hover,
        mode,
        state.zoom,
      );
    const hoveredPicture =
      selectState?.isMarqueeSelecting || !hoverHitsHandle ? undefined : hover;
    const hoveredPictureIsSelected =
      hoveredPicture &&
      selectState?.selectedPictures.includes(hoveredPicture.position);

    if (hoveredPicture && !hoveredPictureIsSelected && state.mouseOnCanvas) {
      const picture = resolvePictureAtPosition(
        state.pictures,
        hoveredPicture.position,
        hoveredPicture.distance,
      );
      if (picture && mode === "anchor") {
        overlays.push(
          createPictureAnchorOverlay(
            picture.position,
            state.zoom,
            uiColors.boundsHover,
          ),
        );
      } else if (picture) {
        const hoveredDimensions = this.getPictureWorldDimensions(picture);
        if (hoveredDimensions) {
          const rect = {
            minX: hoveredPicture.position.x,
            minY: hoveredPicture.position.y,
            maxX: hoveredPicture.position.x + hoveredDimensions.width,
            maxY: hoveredPicture.position.y + hoveredDimensions.height,
          };
          if (
            !(
              rect.maxX < viewportRect.minX ||
              rect.minX > viewportRect.maxX ||
              rect.maxY < viewportRect.minY ||
              rect.minY > viewportRect.maxY
            )
          ) {
            const outlineSegments = getPictureSelectionSegments(
              picture,
              this.lgrAssets,
              mode,
            );
            if (outlineSegments && outlineSegments.length > 0) {
              overlays.push(
                ...outlineSegments.map((segment) => ({
                  type: "polyline" as const,
                  points: segment,
                  color: uiColors.boundsHover,
                  width: uiStrokeWidths.boundsHoverScreen / state.zoom,
                })),
              );
            }
          }
        }
      }
    }

    for (const position of selectState?.selectedPictures ?? []) {
      const picture = resolvePictureAtPosition(state.pictures, position);
      if (!picture) continue;
      if (mode === "anchor") {
        if (isPointVisible(picture.position, viewportRect)) {
          overlays.push(
            createPictureAnchorOverlay(
              picture.position,
              state.zoom,
              uiColors.boundsSelected,
            ),
          );
        }
        continue;
      }

      const dimensions = this.getPictureWorldDimensions(picture);
      if (!dimensions) continue;
      const rect = {
        minX: picture.position.x,
        minY: picture.position.y,
        maxX: picture.position.x + dimensions.width,
        maxY: picture.position.y + dimensions.height,
      };
      if (
        rect.maxX < viewportRect.minX ||
        rect.minX > viewportRect.maxX ||
        rect.maxY < viewportRect.minY ||
        rect.minY > viewportRect.maxY
      ) {
        continue;
      }

      const outlineSegments = getPictureSelectionSegments(
        picture,
        this.lgrAssets,
        mode,
      );
      if (outlineSegments && outlineSegments.length > 0) {
        overlays.push(
          ...outlineSegments.map((segment) => ({
            type: "polyline" as const,
            points: segment,
            color: uiColors.boundsSelected,
            width: uiStrokeWidths.boundsSelectedScreen / state.zoom,
          })),
        );
      }
    }

    if (
      !state.levelVisibility.showPolygonHandles ||
      state.polygons.length === 0
    ) {
      return overlays;
    }

    const size = uiSelectionHandle.halfWidthPx / state.zoom;
    const side = size * 2;
    const lineWidth = uiSelectionHandle.strokeWidthPx / state.zoom;

    overlays.push(
      ...state.polygons
        .filter((polygon) =>
          layerKindVisible(
            state.layerControls,
            polygon.grass ? "grassVertices" : "groundVertices",
          ),
        )
        .flatMap((polygon) =>
          polygon.vertices
            .filter(
              (vertex) =>
                vertex.x >= viewportRect.minX &&
                vertex.x <= viewportRect.maxX &&
                vertex.y >= viewportRect.minY &&
                vertex.y <= viewportRect.maxY,
            )
            .map((vertex) => ({
              type: "rect" as const,
              position: {
                x: vertex.x - size,
                y: vertex.y - size,
              },
              width: side,
              height: side,
              cornerRadius:
                (uiSelectionHandle.cornerRadiusPx /
                  uiSelectionHandle.halfWidthPx) *
                size,
              fillColor: uiColors.selectionHandleFill,
              strokeColor: uiColors.selectionHandleStroke,
              lineWidth,
              opacity: layerKindOpacity(
                state.layerControls,
                polygon.grass ? "grassVertices" : "groundVertices",
              ),
              layer: "top" as const,
            })),
        ),
    );

    return overlays;
  }

  public destroy() {
    this.cancelKeyboardPan();
    this.riderNameTags.destroy();
    this.store.getState().actions.getActiveTool()?.cancelInteraction();
    this.store.history.cancelActive();
    if (this.animationId) {
      cancelAnimationFrame(this.animationId);
    }
    this.cancelTouchContextMenuTimer();

    this.unsubscribeStore?.();

    this.canvas.removeEventListener("pointerdown", this.handlePointerDown);
    this.canvas.removeEventListener("pointermove", this.handlePointerMove);
    this.canvas.removeEventListener("pointerup", this.handlePointerUp);
    this.canvas.removeEventListener("pointercancel", this.handlePointerCancel);
    this.canvas.removeEventListener(
      "lostpointercapture",
      this.handleLostPointerCapture,
    );
    this.canvas.removeEventListener("pointerleave", this.handlePointerLeave);
    this.canvas.removeEventListener("contextmenu", this.handleRightClick);
    this.canvas.removeEventListener(
      "mousedown",
      this.preventMiddleMouseDefault,
    );
    this.canvas.removeEventListener("wheel", this.handleWheel);
    document.removeEventListener("keydown", this.handleKeyDown);
    document.removeEventListener("keyup", this.handleKeyUp);
    window.removeEventListener("blur", this.handleWindowBlur);
    window.removeEventListener("resize", this.handleResize);
    this.canvas.removeEventListener("webglcontextlost", this.handleContextLost);
    this.canvas.removeEventListener(
      "webglcontextrestored",
      this.handleContextRestored,
    );
    this.worldRenderer?.destroy();
    this.worldRenderer = undefined;
  }

  public resize(width: number, height: number) {
    this.canvas.width = width;
    this.canvas.height = height;
    this.worldRenderer?.resize({ width, height });
    this.requestRender();
  }

  public toggleDebugMode() {
    this.debugMode = !this.debugMode;
    this.requestRender();
  }
}
