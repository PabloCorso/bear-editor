import { ParticipantStack } from "~/editor/collaboration/participant-controls";
import { buildBikeSceneItem } from "./scene/live-bike";
import { ShareButton } from "~/editor/collaboration/controls";
import {
  RemoteRiders,
  rideLevelRevision,
  setRideView,
} from "~/editor/collaboration/ride-view";
import { RiderNameTags } from "~/editor/collaboration/name-tag";
import { RideApples } from "~/editor/collaboration/ride-apples";
import type { Participant } from "~/editor/collaboration/types";
import { activeTestStart, type TestStartSession } from "~/editor/test-starts";
import { useCallback, useEffect, useRef, useState } from "react";
import { useLocalStorage } from "@mantine/hooks";
import {
  ArrowsClockwiseIcon,
  RewindIcon,
  PushPinIcon,
  ArrowDownIcon,
  ArrowBendUpLeftIcon,
  ArrowBendUpRightIcon,
  ArrowUpIcon,
  GearIcon,
  GameControllerIcon,
  ArrowsLeftRightIcon,
  MinusIcon,
  PlusIcon,
  StopIcon,
  ArrowBendDoubleUpRightIcon,
  XIcon,
} from "@phosphor-icons/react/dist/ssr";
import { Toolbar, ToolbarSeparator } from "~/components/ui/toolbar";
import { useLgrAssets } from "~/components/use-lgr-assets";
import { checkModifierKey, cn } from "~/utils/misc";
import { PlaySettingsDialog } from "~/editor/edit-mode/edit-settings";
import { Button } from "~/components/ui/button";
import {
  useEditorActions,
  useEditor,
  useEditorStore,
  usePlaySettings,
} from "~/editor/use-editor-store";
import {
  DEFAULT_PLAY_MODE_ZOOM,
  PLAY_MODE_MAX_ZOOM,
  PLAY_MODE_PIXELS_PER_METER,
  PLAY_MODE_MIN_ZOOM,
  type PlayRunEndBehavior,
  type PlaySettings,
} from "~/editor/play-mode/play-settings";
import { elmaLevelFromEditorState } from "~/editor/helpers/level-parser";
import { convertLevelToGameData } from "~/editor/play-mode/level-converter";
import {
  createGame,
  formatTime,
  gameFrame,
  getTimeCentiseconds,
  type GameState,
} from "~/editor/play-mode/engine/game/game-loop";
import { Vec2 } from "~/editor/play-mode/engine/core/vec2";
import { correctVertexPrecision } from "~/editor/helpers/polygon-helpers";
import { RideHistory } from "~/editor/play-mode/engine/game/ride-history";
import { formatShortcutCode } from "~/editor/edit-mode/toolbars/keyboard-shortcuts";
import type { LevelData } from "~/editor/play-mode/engine/level";
import {
  DEFAULT_KEYS,
  InputManager,
  RIDE_CONTROL_IDS,
  isRideControlDown,
  virtualControlKey,
} from "~/editor/play-mode/engine/input-manager";
import { PlayModeSceneRenderer } from "~/editor/play-mode/scene/play-mode-scene-renderer";
import { WebGLInitializationError } from "~/editor/render/webgl-render-context";
import { ToolButton } from "~/components/tool-button";
import type { EditorEngine } from "~/editor/edit-mode/engine/editor-engine";

const PLAY_MODE_WHEEL_ZOOM_STEP = 420;
const PLAY_MODE_TOUCHPAD_ZOOM_STEP = 100;
const PLAY_MODE_BUTTON_ZOOM_FACTOR = 1.2;
const PLAY_MODE_DOUBLE_TAP_MAX_DELAY_MS = 300;
const PLAY_MODE_DOUBLE_TAP_MAX_DISTANCE_PX = 32;
const PLAY_MODE_DOUBLE_TAP_TIP_DISMISSED_STORAGE_KEY =
  "elma-web-play-mode-double-tap-tip-dismissed";
const PLAY_MODE_MOBILE_CONTROL_IDS = RIDE_CONTROL_IDS;

type PlayModeMobileControlId = (typeof PLAY_MODE_MOBILE_CONTROL_IDS)[number];
type PlayModeMobileControlState = Record<PlayModeMobileControlId, boolean>;

const INITIAL_PLAY_MODE_MOBILE_CONTROL_STATE: PlayModeMobileControlState = {
  gas: false,
  brake: false,
  turn: false,
  leftVolt: false,
  rightVolt: false,
  alovolt: false,
};

function clamp(value: number, min: number, max: number) {
  return Math.max(min, Math.min(max, value));
}

function getPlayKeyBindings(playSettings: ReturnType<typeof usePlaySettings>) {
  return {
    ...DEFAULT_KEYS,
    gas: playSettings.keyBindings.throttle,
    brake: playSettings.keyBindings.brake,
    brakeAlias: playSettings.keyBindings.brakeAlias,
    turn: playSettings.keyBindings.turn,
    leftVolt: playSettings.keyBindings.voltLeft,
    rightVolt: playSettings.keyBindings.voltRight,
    alovolt: playSettings.keyBindings.aloVolt,
    escape: "Escape",
    escapeAlias: playSettings.keyBindings.escapeAlias,
    zoomIn: playSettings.keyBindings.zoomIn,
    zoomOut: playSettings.keyBindings.zoomOut,
  };
}

function getPlayInputKeys(playSettings: ReturnType<typeof usePlaySettings>) {
  return Object.values(playSettings.keyBindings).filter(Boolean);
}

function getActiveMobileControlState(
  input: InputManager,
  keyBindings: ReturnType<typeof getPlayKeyBindings>,
): PlayModeMobileControlState {
  return {
    gas: isRideControlDown(input, keyBindings, "gas"),
    brake: isRideControlDown(input, keyBindings, "brake"),
    turn: isRideControlDown(input, keyBindings, "turn"),
    leftVolt: isRideControlDown(input, keyBindings, "leftVolt"),
    rightVolt: isRideControlDown(input, keyBindings, "rightVolt"),
    alovolt: isRideControlDown(input, keyBindings, "alovolt"),
  };
}

export function PlayModeOverlay({
  engineRef,
}: {
  engineRef: React.RefObject<EditorEngine | null>;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const activeMobilePointersRef = useRef<Map<number, PlayModeMobileControlId>>(
    new Map(),
  );
  const lastCanvasTapRef = useRef<{
    timestamp: number;
    x: number;
    y: number;
  } | null>(null);
  const store = useEditorStore();
  const { lgr } = useLgrAssets();
  const playModeZoom = useEditor((state) => state.playModeZoom);
  const playSettings = usePlaySettings();
  const gameStateRef = useRef<GameState | null>(null);
  const inputRef = useRef<InputManager | null>(null);
  const keyBindingsRef = useRef(getPlayKeyBindings(playSettings));
  const runEndBehaviorRef = useRef<PlayRunEndBehavior>(
    playSettings.runEndBehavior,
  );
  const restartRequestedRef = useRef(false);
  const captureRequestedRef = useRef(false);
  const rewindPointerRef = useRef(false);
  const settingsOpenRef = useRef(false);
  const [rewindState, setRewindState] = useState({
    available: false,
    active: false,
  });
  const playTimeTextRef = useRef<HTMLSpanElement>(null);
  const fpsTextRef = useRef<HTMLSpanElement>(null);
  const lastPlayTimeRef = useRef("00:00,00");
  const { setPlayModeZoom, stopPlayMode } = useEditorActions();
  const [playSettingsOpen, setPlaySettingsOpen] = useState(false);
  const [mobileControlsOpen, setMobileControlsOpen] = useState(() => {
    if (typeof window === "undefined") return false;
    return window.matchMedia("(pointer: coarse)").matches;
  });
  const [isDoubleTapTipDismissed, setIsDoubleTapTipDismissed] =
    useLocalStorage<boolean>({
      key: PLAY_MODE_DOUBLE_TAP_TIP_DISMISSED_STORAGE_KEY,
      defaultValue: false,
      getInitialValueInEffect: false,
    });
  const [activeMobileControls, setActiveMobileControls] =
    useState<PlayModeMobileControlState>(
      INITIAL_PLAY_MODE_MOBILE_CONTROL_STATE,
    );

  const syncStoredZoom = useCallback(
    (nextZoom: number) => {
      setPlayModeZoom(clamp(nextZoom, PLAY_MODE_MIN_ZOOM, PLAY_MODE_MAX_ZOOM));
    },
    [setPlayModeZoom],
  );

  const updateCameraZoom = useCallback(
    (updateZoom: (currentZoom: number) => number) => {
      const gameState = gameStateRef.current;
      if (!gameState) return;

      gameState.camera.zoom = clamp(
        updateZoom(gameState.camera.zoom),
        PLAY_MODE_MIN_ZOOM,
        PLAY_MODE_MAX_ZOOM,
      );
      syncStoredZoom(gameState.camera.zoom);
    },
    [syncStoredZoom],
  );

  const zoomIn = useCallback(() => {
    updateCameraZoom(
      (currentZoom) => currentZoom * PLAY_MODE_BUTTON_ZOOM_FACTOR,
    );
  }, [updateCameraZoom]);

  const zoomOut = useCallback(() => {
    updateCameraZoom(
      (currentZoom) => currentZoom / PLAY_MODE_BUTTON_ZOOM_FACTOR,
    );
  }, [updateCameraZoom]);

  const releaseMobileControls = useCallback(() => {
    activeMobilePointersRef.current.clear();
    inputRef.current?.releaseKeys(
      PLAY_MODE_MOBILE_CONTROL_IDS.map(virtualControlKey),
    );
    setActiveMobileControls(INITIAL_PLAY_MODE_MOBILE_CONTROL_STATE);
  }, []);

  const setMobileControlPressed = useCallback(
    (controlId: PlayModeMobileControlId, isPressed: boolean) => {
      const input = inputRef.current;
      if (!input) return;

      const keyCode = virtualControlKey(controlId);
      if (isPressed) {
        input.pressKey(keyCode);
      } else {
        input.releaseKey(keyCode);
      }

      setActiveMobileControls((currentState) => {
        if (currentState[controlId] === isPressed) return currentState;
        return { ...currentState, [controlId]: isPressed };
      });
    },
    [],
  );

  const handleMobileControlPointerChange = useCallback(
    (
      controlId: PlayModeMobileControlId,
      pointerId: number,
      isPressed: boolean,
    ) => {
      const activeMobilePointers = activeMobilePointersRef.current;

      if (isPressed) {
        for (const [activePointerId, activeControlId] of activeMobilePointers) {
          if (activeControlId === controlId && activePointerId !== pointerId) {
            activeMobilePointers.delete(activePointerId);
          }
        }

        activeMobilePointers.set(pointerId, controlId);
        setMobileControlPressed(controlId, true);
        return;
      }

      const activeControlId = activeMobilePointers.get(pointerId);
      if (!activeControlId) return;

      activeMobilePointers.delete(pointerId);
      setMobileControlPressed(activeControlId, false);
    },
    [setMobileControlPressed],
  );

  const releaseMobileControlPointer = useCallback(
    (pointerId: number) => {
      const activeControlId = activeMobilePointersRef.current.get(pointerId);
      if (!activeControlId) return;

      activeMobilePointersRef.current.delete(pointerId);
      setMobileControlPressed(activeControlId, false);
    },
    [setMobileControlPressed],
  );

  const toggleMobileControls = useCallback(() => {
    setMobileControlsOpen((isOpen) => {
      if (isOpen) {
        releaseMobileControls();
      }
      return !isOpen;
    });
  }, [releaseMobileControls]);

  const restartPlayMode = useCallback(() => {
    restartRequestedRef.current = true;
  }, []);

  const handlePlaySettingsOpenChange = useCallback(
    (nextOpen: boolean) => {
      if (nextOpen) {
        releaseMobileControls();
      }
      captureRequestedRef.current = false;
      settingsOpenRef.current = nextOpen;
      rewindPointerRef.current = false;
      setPlaySettingsOpen(nextOpen);
    },
    [releaseMobileControls],
  );

  const handleCanvasPointerDown = useCallback(
    (event: React.PointerEvent<HTMLCanvasElement>) => {
      if (
        event.pointerType === "mouse" &&
        (!event.isPrimary || event.button !== 0)
      ) {
        return;
      }

      const now = performance.now();
      const lastTap = lastCanvasTapRef.current;
      const isDoubleTap =
        lastTap !== null &&
        now - lastTap.timestamp <= PLAY_MODE_DOUBLE_TAP_MAX_DELAY_MS &&
        Math.hypot(lastTap.x - event.clientX, lastTap.y - event.clientY) <=
          PLAY_MODE_DOUBLE_TAP_MAX_DISTANCE_PX;

      lastCanvasTapRef.current = {
        timestamp: now,
        x: event.clientX,
        y: event.clientY,
      };

      if (isDoubleTap) {
        restartPlayMode();
        lastCanvasTapRef.current = null;
      }
    },
    [restartPlayMode],
  );

  useEffect(
    function syncMobileControlLifecycle() {
      if (typeof window === "undefined") return;

      const handleWindowPointerUp = (event: PointerEvent) => {
        releaseMobileControlPointer(event.pointerId);
      };

      const handleWindowPointerCancel = (event: PointerEvent) => {
        releaseMobileControlPointer(event.pointerId);
      };

      const handleVisibilityChange = () => {
        if (document.visibilityState === "visible") return;
        releaseMobileControls();
      };

      const handleFocusLoss = () => {
        releaseMobileControls();
      };

      window.addEventListener("pointerup", handleWindowPointerUp);
      window.addEventListener("pointercancel", handleWindowPointerCancel);
      window.addEventListener("blur", handleFocusLoss);
      window.addEventListener("pagehide", handleFocusLoss);
      document.addEventListener("visibilitychange", handleVisibilityChange);

      return () => {
        window.removeEventListener("pointerup", handleWindowPointerUp);
        window.removeEventListener("pointercancel", handleWindowPointerCancel);
        window.removeEventListener("blur", handleFocusLoss);
        window.removeEventListener("pagehide", handleFocusLoss);
        document.removeEventListener(
          "visibilitychange",
          handleVisibilityChange,
        );
      };
    },
    [releaseMobileControlPointer, releaseMobileControls],
  );

  useEffect(
    function syncPlaySettings() {
      const nextKeyBindings = getPlayKeyBindings(playSettings);
      keyBindingsRef.current = nextKeyBindings;
      runEndBehaviorRef.current = playSettings.runEndBehavior;
      if (gameStateRef.current) {
        gameStateRef.current.keys = nextKeyBindings;
      }
      inputRef.current?.setExtraGameKeys(getPlayInputKeys(playSettings));
    },
    [playSettings],
  );

  useEffect(
    function applyStoredPlayModeZoom() {
      const gameState = gameStateRef.current;
      if (!gameState) return;
      gameState.camera.zoom = clamp(
        playModeZoom,
        PLAY_MODE_MIN_ZOOM,
        PLAY_MODE_MAX_ZOOM,
      );
    },
    [playModeZoom],
  );

  useEffect(
    function setupPlayModeOverlay() {
      const canvas = canvasRef.current;
      const container = containerRef.current;
      if (!canvas || !container) return;

      let levelData: LevelData;
      let revision: string | undefined;
      try {
        const state = store.getState();
        if (state.collaboration) revision = rideLevelRevision(state);
        levelData = convertLevelToGameData(
          elmaLevelFromEditorState({
            ...store.getState(),
            start: activeTestStart(store.getState()).position,
          }),
        );
      } catch (error) {
        console.error("Failed to start play mode:", error);
        stopPlayMode();
        return;
      }

      let renderer: PlayModeSceneRenderer;
      try {
        renderer = new PlayModeSceneRenderer(canvas, lgr);
      } catch (error) {
        if (!(error instanceof WebGLInitializationError)) throw error;
        stopPlayMode();
        alert(error.message);
        return;
      }

      const keyBindings = keyBindingsRef.current;
      const rideKeys = new Set([
        ...RIDE_CONTROL_IDS.map((control) => keyBindings[control]),
        keyBindings.brakeAlias,
      ]);
      const heldRideKeys = engineRef.current
        ?.getPressedKeys()
        .filter((code) => code !== "Enter" && rideKeys.has(code));
      const input = new InputManager(
        getPlayInputKeys(store.getState().playSettings),
        heldRideKeys,
      );
      inputRef.current = input;

      let gameState: GameState = createGame(levelData, input, keyBindings);
      let rideApples: RideApples | undefined;
      let history = new RideHistory(
        gameState,
        activeTestStart(store.getState()).ride,
      );
      gameStateRef.current = gameState;
      gameState.lastTimestamp = performance.now();
      gameState.camera.zoom = clamp(
        store.getState().playModeZoom || DEFAULT_PLAY_MODE_ZOOM,
        PLAY_MODE_MIN_ZOOM,
        PLAY_MODE_MAX_ZOOM,
      );
      syncStoredZoom(gameState.camera.zoom);
      updatePlayTimeText(formatTime(getTimeCentiseconds(gameState)));

      let redraw = true;
      const resize = () => {
        renderer.resize();
        redraw = true;
      };

      const observer = new ResizeObserver(() => resize());
      observer.observe(container);
      resize();

      const handleWheel = (event: WheelEvent) => {
        const modifier = checkModifierKey(event);
        const isLikelyPinchWheel =
          event.ctrlKey && event.deltaMode === WheelEvent.DOM_DELTA_PIXEL;
        if (!modifier && !isLikelyPinchWheel) return;

        event.preventDefault();
        const zoomStepValue = isLikelyPinchWheel
          ? PLAY_MODE_TOUCHPAD_ZOOM_STEP
          : PLAY_MODE_WHEEL_ZOOM_STEP;
        const zoomFactor = Math.pow(2, -event.deltaY / zoomStepValue);
        gameState.camera.zoom = clamp(
          gameState.camera.zoom * zoomFactor,
          PLAY_MODE_MIN_ZOOM,
          PLAY_MODE_MAX_ZOOM,
        );
        syncStoredZoom(gameState.camera.zoom);
      };

      canvas.addEventListener("wheel", handleWheel, { passive: false });

      const resetGame = () => {
        if (import.meta.env.DEV) performance.mark("bear:playtest-restart");
        const currentZoom = gameState.camera.zoom;
        const active = activeTestStart(store.getState());
        // The active start can change during this play session after a capture.
        const state = store.getState();
        if (state.collaboration) {
          try {
            revision = rideLevelRevision(state);
            levelData = convertLevelToGameData(
              elmaLevelFromEditorState({
                ...state,
                start: active.position,
              }),
            );
          } catch {
            restartRequestedRef.current = false;
            stopPlayMode();
            return;
          }
        } else {
          const start = correctVertexPrecision(active.position);
          levelData = {
            ...levelData,
            objects: levelData.objects.map((object) =>
              object.type === "start"
                ? {
                    ...object,
                    r: new Vec2(start.x, -start.y),
                  }
                : object,
            ),
          };
        }
        gameState = createGame(
          levelData,
          input,
          keyBindingsRef.current,
          gameState,
        );
        redraw = true;
        rideApples = undefined;
        history = new RideHistory(gameState, active.ride);
        gameStateRef.current = gameState;
        input.update();
        if (!active.ride) {
          input.seedJustPressedKey(keyBindingsRef.current.turn);
          input.seedJustPressedKey(virtualControlKey("turn"));
        }
        gameState.lastTimestamp = performance.now();
        gameState.camera.zoom = clamp(
          currentZoom,
          PLAY_MODE_MIN_ZOOM,
          PLAY_MODE_MAX_ZOOM,
        );
        restartRequestedRef.current = false;
        syncStoredZoom(gameState.camera.zoom);
        updatePlayTimeText(formatTime(getTimeCentiseconds(gameState)));
      };

      const handleRunEnd = () => {
        switch (runEndBehaviorRef.current) {
          case "restart":
            resetGame();
            return false;
          case "exit":
            stopPlayMode();
            return true;
          case "pause":
          default:
            return false;
        }
      };

      let animationFrame = 0;
      let lastFrameTimestamp = performance.now();
      const releaseRewind = () => {
        rewindPointerRef.current = false;
      };
      window.addEventListener("blur", releaseRewind);
      let lastRenderedSettings: PlaySettings | undefined;
      let lastRenderedZoom = gameState.camera.zoom;
      let nextRenderTime = 0;
      let fpsSampleStart: number | undefined;
      let framesDrawn = 0;

      const resetFpsSample = () => {
        fpsSampleStart = undefined;
        framesDrawn = 0;
        if (fpsTextRef.current) fpsTextRef.current.textContent = "";
      };

      const remoteRiders = new RemoteRiders();
      const riderNameTags = new RiderNameTags(canvas);
      let lastRenderedParticipants: Participant[] | undefined;
      let lastRenderedTestStarts: TestStartSession | undefined;
      const render = (timestamp: number, paused: boolean) => {
        const { start, testStarts, playSettings, collaboration } =
          store.getState();
        const viewChanged =
          redraw ||
          playSettings !== lastRenderedSettings ||
          testStarts !== lastRenderedTestStarts ||
          collaboration?.participants !== lastRenderedParticipants ||
          (paused && gameState.camera.zoom !== lastRenderedZoom);

        if (paused && !viewChanged && !remoteRiders.animating) return;

        if (viewChanged) nextRenderTime = timestamp;
        const interval = playSettings.limitFps
          ? 1000 / playSettings.fpsLimit
          : 0;

        // Keep input and simulation on every animation callback. Carry the
        // render deadline forward so limits between refresh rates average out.
        if (timestamp + 0.5 < nextRenderTime) return;
        nextRenderTime = interval
          ? nextRenderTime +
            Math.max(
              1,
              Math.floor((timestamp - nextRenderTime) / interval) + 1,
            ) *
              interval
          : timestamp;

        if (
          playSettings.showFps !== lastRenderedSettings?.showFps ||
          playSettings.limitFps !== lastRenderedSettings?.limitFps ||
          playSettings.fpsLimit !== lastRenderedSettings?.fpsLimit
        ) {
          resetFpsSample();
        }
        const riders = remoteRiders.sample(
          collaboration?.participants,
          timestamp,
        );
        const viewport = renderer.render(
          gameState,
          playSettings,
          { start, testStarts },
          riders.map(({ bike }) => bike),
        );
        if (viewport) {
          riderNameTags.render(riders, viewport);
          if (import.meta.env.DEV) {
            for (const transition of ["enter", "restart"]) {
              const mark = `bear:playtest-${transition}`;
              if (performance.getEntriesByName(mark, "mark").length) {
                performance.measure(`${mark}-to-draw`, mark);
                performance.clearMarks(mark);
              }
            }
          }
        }
        lastRenderedParticipants = collaboration?.participants;
        lastRenderedSettings = playSettings;
        lastRenderedTestStarts = testStarts;
        lastRenderedZoom = gameState.camera.zoom;
        redraw = false;

        const fpsText = fpsTextRef.current;
        if (!paused && fpsText) {
          fpsSampleStart ??= timestamp;
          const elapsed = timestamp - fpsSampleStart;
          if (elapsed >= 500) {
            fpsText.textContent =
              Math.round((framesDrawn * 1000) / elapsed) + " FPS";
            fpsSampleStart = timestamp;
            framesDrawn = 0;
          }
          framesDrawn++;
        }
      };

      const loop = (timestamp: number) => {
        const wallSeconds = Math.min(
          Math.max(0, (timestamp - lastFrameTimestamp) / 1000),
          0.1,
        );
        lastFrameTimestamp = timestamp;
        if (settingsOpenRef.current || document.hidden) {
          if (!document.hidden) render(timestamp, true);
          resetFpsSample();
          gameState.lastTimestamp = timestamp;
          rewindPointerRef.current = false;
          input.update();
          animationFrame = requestAnimationFrame(loop);
          return;
        }
        if (
          input.wasJustPressed(keyBindingsRef.current.escape) ||
          input.wasJustPressed(keyBindingsRef.current.escapeAlias)
        ) {
          stopPlayMode();
          return;
        }
        const bindings = store.getState().playSettings.keyBindings;
        if (
          restartRequestedRef.current ||
          input.wasJustPressed(bindings.restart)
        ) {
          resetGame();
        }

        const rewindHeld =
          rewindPointerRef.current || input.isDown(bindings.rewind);
        if (rewindHeld && (history.canRewind || history.rewinding)) {
          gameFrame(gameState, timestamp, false);
          history.rewind(gameState, wallSeconds);
        } else if (history.rewinding) {
          // Restore the precise physics state behind the visual preview. The
          // release frame does not also advance physics or consume a turn.
          history.resume(gameState, timestamp);
        } else {
          const previousResult = gameState.result;
          gameFrame(gameState, timestamp);
          history.record(gameState);
          // Only new terminal transitions trigger auto restart/exit. A captured
          // dead start must stay frozen so its saved approach can be rewound.
          if (
            previousResult === "playing" &&
            (gameState.result === "dead" || gameState.result === "won") &&
            handleRunEnd()
          )
            return;
        }
        if (
          captureRequestedRef.current ||
          input.wasJustPressed(bindings.captureStart)
        ) {
          const moment = history.captureStart();
          const wheel = moment.snapshot.motor.leftWheel.r;
          store
            .getState()
            .actions.addTestStart({ x: wheel.x, y: -wheel.y }, moment, {
              select: true,
            });
          captureRequestedRef.current = false;
        }
        setRewindState((previous) => {
          const available = history.canRewind || history.rewinding;
          const active = history.rewinding;
          return previous.available === available && previous.active === active
            ? previous
            : { available, active };
        });
        syncStoredZoom(gameState.camera.zoom);
        setActiveMobileControls((currentState) => {
          const nextState = getActiveMobileControlState(
            input,
            keyBindingsRef.current,
          );
          for (const controlId of PLAY_MODE_MOBILE_CONTROL_IDS) {
            if (currentState[controlId] !== nextState[controlId]) {
              return nextState;
            }
          }
          return currentState;
        });
        const rideTime = Math.floor(getTimeCentiseconds(gameState));
        updatePlayTimeText(formatTime(rideTime));
        const editorState = store.getState();
        if (editorState.collaboration && revision) {
          const { coords, fallback } = buildBikeSceneItem(gameState);
          rideApples ??= new RideApples(gameState.level.objects);
          setRideView(store, {
            camera: {
              center: { x: gameState.camera.x, y: -gameState.camera.y },
              zoom: gameState.camera.zoom * PLAY_MODE_PIXELS_PER_METER,
            },
            ride: {
              coords,
              bike: fallback.bike,
              head: fallback.head,
              color: activeTestStart(editorState).color,
            },
            time: rideTime,
            revision,
            apples: rideApples,
          });
        }
        render(timestamp, false);

        if (gameState.result === "escaped") {
          stopPlayMode();
          return;
        }

        input.update();
        animationFrame = requestAnimationFrame(loop);
      };

      animationFrame = requestAnimationFrame(loop);

      return () => {
        if (import.meta.env.DEV) {
          performance.clearMarks("bear:playtest-enter");
          performance.clearMarks("bear:playtest-restart");
        }
        setRideView(store);
        cancelAnimationFrame(animationFrame);
        window.removeEventListener("blur", releaseRewind);
        rewindPointerRef.current = false;
        captureRequestedRef.current = false;
        canvas.removeEventListener("wheel", handleWheel);
        observer.disconnect();
        riderNameTags.destroy();
        renderer.destroy();
        releaseMobileControls();
        lastCanvasTapRef.current = null;
        restartRequestedRef.current = false;
        gameStateRef.current = null;
        inputRef.current = null;
        input.destroy();
      };
    },
    [
      engineRef,
      lgr,
      releaseMobileControls,
      store,
      stopPlayMode,
      syncStoredZoom,
    ],
  );

  return (
    <div
      ref={containerRef}
      className="absolute inset-0 z-20 bg-black/60 backdrop-blur-[1px] select-none"
    >
      <div className="pointer-events-none absolute top-4 right-4 left-4 z-10 flex flex-col items-end gap-3 sm:flex-row sm:items-center sm:justify-end">
        <Toolbar className="pointer-events-auto max-w-full gap-2 overflow-x-auto sm:order-last">
          <ParticipantStack />
          <ShareButton separator />
          <ToolButton
            name="Play settings"
            onClick={() => handlePlaySettingsOpenChange(true)}
          >
            <GearIcon weight="fill" />
          </ToolButton>
          <ToolbarSeparator />
          <ToolButton
            name="Rewind (hold)"
            shortcut={
              playSettings.keyBindings.rewind
                ? formatShortcutCode(playSettings.keyBindings.rewind)
                : undefined
            }
            disabled={!rewindState.available || playSettingsOpen}
            aria-pressed={rewindState.active}
            className={cn(
              "touch-none",
              rewindState.active && "bg-primary-active",
            )}
            onPointerDown={(event) => {
              if (event.button !== 0) return;
              event.preventDefault();
              event.currentTarget.setPointerCapture(event.pointerId);
              rewindPointerRef.current = true;
            }}
            onPointerUp={() => {
              rewindPointerRef.current = false;
            }}
            onPointerCancel={() => {
              rewindPointerRef.current = false;
            }}
            onLostPointerCapture={() => {
              rewindPointerRef.current = false;
            }}
            onKeyDown={(event) => {
              if (event.key === " " || event.key === "Enter") {
                event.preventDefault();
                event.stopPropagation();
                rewindPointerRef.current = true;
              }
            }}
            onKeyUp={(event) => {
              if (event.key === " " || event.key === "Enter") {
                event.preventDefault();
                event.stopPropagation();
                rewindPointerRef.current = false;
              }
            }}
            onBlur={() => {
              rewindPointerRef.current = false;
            }}
          >
            <RewindIcon weight="fill" />
          </ToolButton>
          <ToolButton
            name="Capture test start"
            shortcut={
              playSettings.keyBindings.captureStart
                ? formatShortcutCode(playSettings.keyBindings.captureStart)
                : undefined
            }
            disabled={playSettingsOpen}
            onClick={() => {
              captureRequestedRef.current = true;
            }}
          >
            <PushPinIcon weight="fill" />
          </ToolButton>
          <ToolButton
            name="Restart run"
            shortcut={
              playSettings.keyBindings.restart
                ? formatShortcutCode(playSettings.keyBindings.restart)
                : undefined
            }
            onClick={restartPlayMode}
          >
            <ArrowsClockwiseIcon weight="fill" />
          </ToolButton>
          <ToolButton
            name="Stop play mode"
            shortcut={[
              "Esc",
              playSettings.keyBindings.escapeAlias &&
                formatShortcutCode(playSettings.keyBindings.escapeAlias),
            ]
              .filter(Boolean)
              .join(" / ")}
            onClick={stopPlayMode}
          >
            <StopIcon weight="fill" />
          </ToolButton>
        </Toolbar>
        <div className="flex items-center gap-3">
          <div className="flex items-baseline gap-3 whitespace-nowrap">
            {playSettings.showFps ? (
              <span
                ref={fpsTextRef}
                className="font-mono text-sm text-primary tabular-nums"
              />
            ) : null}
            <span
              ref={playTimeTextRef}
              className="text-right font-mono text-2xl font-bold text-primary tabular-nums"
            >
              {lastPlayTimeRef.current}
            </span>
          </div>
        </div>
      </div>
      <div className="pointer-events-none absolute right-4 bottom-4 z-10 flex items-center gap-2">
        <Toolbar className="pointer-events-auto w-fit gap-2">
          <ToolButton
            name="Zoom In"
            shortcut={
              playSettings.keyBindings.zoomIn
                ? formatShortcutCode(playSettings.keyBindings.zoomIn)
                : undefined
            }
            onClick={zoomIn}
          >
            <PlusIcon />
          </ToolButton>
          <ToolButton
            name="Zoom Out"
            shortcut={
              playSettings.keyBindings.zoomOut
                ? formatShortcutCode(playSettings.keyBindings.zoomOut)
                : undefined
            }
            onClick={zoomOut}
          >
            <MinusIcon />
          </ToolButton>
        </Toolbar>
        <Toolbar className="pointer-events-auto w-fit gap-2">
          <ToolButton
            name={
              mobileControlsOpen
                ? "Hide mobile controls"
                : "Show mobile controls"
            }
            onClick={toggleMobileControls}
          >
            <GameControllerIcon />
          </ToolButton>
        </Toolbar>
      </div>
      {mobileControlsOpen && !isDoubleTapTipDismissed ? (
        <div className="pointer-events-none absolute bottom-4 left-4 z-10">
          <PlayModeDoubleTapTip
            onDismiss={() => setIsDoubleTapTipDismissed(true)}
          />
        </div>
      ) : null}
      {mobileControlsOpen ? (
        <PlayModeMobileControls
          activeControls={activeMobileControls}
          onControlPointerChange={handleMobileControlPointerChange}
        />
      ) : null}
      <canvas
        ref={canvasRef}
        className="block h-full w-full outline-none"
        onPointerDown={handleCanvasPointerDown}
      />
      <PlaySettingsDialog
        open={playSettingsOpen}
        onOpenChange={handlePlaySettingsOpenChange}
      />
    </div>
  );

  function updatePlayTimeText(nextPlayTime: string) {
    if (lastPlayTimeRef.current === nextPlayTime) return;
    lastPlayTimeRef.current = nextPlayTime;
    const element = playTimeTextRef.current;
    if (element) {
      element.textContent = nextPlayTime;
    }
  }
}

function PlayModeDoubleTapTip({ onDismiss }: { onDismiss: () => void }) {
  return (
    <div className="text-muted pointer-events-auto flex h-8 items-center gap-1.5 rounded-full border border-default bg-screen/80 pr-1.5 pl-2.5 text-[11px] font-medium shadow-sm backdrop-blur-[1px] sm:text-xs">
      <span className="text-primary">Tip:</span>
      <span>Double tap to restart</span>
      <Button
        type="button"
        size="sm"
        iconOnly
        aria-label="Dismiss restart tip"
        title="Dismiss tip"
        className="text-muted h-6 w-6 rounded-full bg-transparent hover:bg-primary-hover/40 active:bg-primary-active/40"
        onClick={onDismiss}
      >
        <XIcon />
      </Button>
    </div>
  );
}

type PlayModeMobileControlsProps = {
  activeControls: PlayModeMobileControlState;
  onControlPointerChange: (
    controlId: PlayModeMobileControlId,
    pointerId: number,
    isPressed: boolean,
  ) => void;
};

function PlayModeMobileControls({
  activeControls,
  onControlPointerChange,
}: PlayModeMobileControlsProps) {
  return (
    <div className="pointer-events-none absolute inset-x-0 bottom-14 z-10 flex items-end justify-between px-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
      <div className="pointer-events-auto flex flex-col items-start gap-2 sm:gap-3">
        <MobileDriveButton
          label="Turn"
          icon={<ArrowsLeftRightIcon weight="bold" />}
          isActive={activeControls.turn}
          onPressedChange={(pointerId, isPressed) =>
            onControlPointerChange("turn", pointerId, isPressed)
          }
        />
        <div className="flex items-end gap-2 sm:gap-3">
          <MobileDriveButton
            label="Rotate left"
            icon={<ArrowBendUpLeftIcon weight="bold" />}
            isActive={activeControls.leftVolt}
            onPressedChange={(pointerId, isPressed) =>
              onControlPointerChange("leftVolt", pointerId, isPressed)
            }
          />
          <MobileDriveButton
            label="Rotate right"
            icon={<ArrowBendUpRightIcon weight="bold" />}
            isActive={activeControls.rightVolt}
            onPressedChange={(pointerId, isPressed) =>
              onControlPointerChange("rightVolt", pointerId, isPressed)
            }
          />
          <div className="-translate-y-9 self-start sm:-translate-y-11">
            <MobileDriveButton
              label="Alo volt"
              icon={<ArrowBendDoubleUpRightIcon weight="bold" />}
              isActive={activeControls.alovolt}
              onPressedChange={(pointerId, isPressed) =>
                onControlPointerChange("alovolt", pointerId, isPressed)
              }
            />
          </div>
        </div>
      </div>
      <div className="pointer-events-auto flex items-end gap-2 sm:gap-3">
        <div className="flex flex-col gap-2 sm:gap-3">
          <MobileDriveButton
            label="Throttle"
            icon={<ArrowUpIcon weight="bold" />}
            isActive={activeControls.gas}
            onPressedChange={(pointerId, isPressed) =>
              onControlPointerChange("gas", pointerId, isPressed)
            }
          />
          <MobileDriveButton
            label="Brake"
            icon={<ArrowDownIcon weight="bold" />}
            isActive={activeControls.brake}
            onPressedChange={(pointerId, isPressed) =>
              onControlPointerChange("brake", pointerId, isPressed)
            }
          />
        </div>
      </div>
    </div>
  );
}

type MobileDriveButtonProps = {
  className?: string;
  icon: React.ReactNode;
  isActive: boolean;
  label: string;
  onPressedChange: (pointerId: number, isPressed: boolean) => void;
};

function MobileDriveButton({
  className,
  icon,
  isActive,
  label,
  onPressedChange,
}: MobileDriveButtonProps) {
  return (
    <Button
      type="button"
      iconOnly
      iconSize="lg"
      aria-label={label}
      title={label}
      iconBefore={icon}
      className={cn(
        "h-16 w-16",
        "touch-none rounded-full bg-screen/80",
        "select-none [-webkit-tap-highlight-color:transparent] [-webkit-touch-callout:none] [-webkit-user-select:none]",
        { "bg-primary-active": isActive },
        className,
      )}
      onContextMenu={(event) => event.preventDefault()}
      onPointerDown={(event) => {
        event.preventDefault();
        try {
          event.currentTarget.setPointerCapture(event.pointerId);
        } catch {
          // iOS Safari can reject pointer capture for some touch sequences.
        }
        onPressedChange(event.pointerId, true);
      }}
      onPointerUp={(event) => {
        if (event.currentTarget.hasPointerCapture(event.pointerId)) {
          event.currentTarget.releasePointerCapture(event.pointerId);
        }
        onPressedChange(event.pointerId, false);
      }}
      onPointerCancel={(event) => onPressedChange(event.pointerId, false)}
      onLostPointerCapture={(event) => onPressedChange(event.pointerId, false)}
    />
  );
}
