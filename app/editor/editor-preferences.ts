import { normalizeFillSpill } from "./helpers/fill-spill";
import { normalizePlacementAnchor } from "./helpers/placement-anchor";
import { defaultGridSettings, normalizeGridSettings } from "./grid";
import {
  DEFAULT_LEVEL_TITLE,
  normalizeLevelTitle,
} from "./helpers/level-title";
import { loadCustomShapes, loadShapeAnchors } from "./helpers/shapes";
import fastDeepEqual from "fast-deep-equal";
import { useEffect, useRef } from "react";
import type { EditorState } from "./editor-state";
import { defaultLevelVisibility } from "./level-visibility";
import {
  DEFAULT_PLAY_MODE_ZOOM,
  defaultPlaySettings,
  loadPlayKeyBindings,
  MAX_PLAY_FPS_LIMIT,
  MIN_PLAY_FPS_LIMIT,
} from "./play-mode/play-settings";
import type { EditorStore } from "./editor-store";
import {
  defaultCameraNavigation,
  MAX_WHEEL_ZOOM_SPEED,
  MIN_WHEEL_ZOOM_SPEED,
  type EditorPreferences,
  type VertexEdgeClickBehavior,
} from "./editor-preference-types";
import {
  defaultAutoGrassOptions,
  type AutoGrassOptions,
} from "./helpers/auto-grass";

const EDITOR_PREFERENCES_STORAGE_KEY = "elma-web-editor-preferences";

type PersistedEditorPreferences = {
  version: 1;
  preferences: Omit<EditorPreferences, "playSettings"> & {
    playSettings?: Partial<
      Omit<EditorPreferences["playSettings"], "fpsLimit">
    > & {
      fpsLimit?: number | "off" | "60" | "100" | "144" | "240" | "500";
    };
  };
};

type PersistedLevelVisibilitySettings = Partial<
  EditorPreferences["levelVisibility"]
> & {
  showPolygonBounds?: boolean;
};

type PersistedAutoGrassOptions = Partial<AutoGrassOptions> & {
  cornerTrim?: number;
};

function isClient() {
  return typeof window !== "undefined";
}

function getStoredItem(key: string) {
  if (!isClient()) return null;
  return window.localStorage.getItem(key);
}

function parseStoredItem<T>(key: string): T | null {
  const item = getStoredItem(key);
  if (!item) return null;

  try {
    return JSON.parse(item) as T;
  } catch (error) {
    console.error(`Failed to parse localStorage item "${key}":`, error);
    return null;
  }
}

const defaultEditorPreferences: EditorPreferences = {
  defaultLevelTitle: DEFAULT_LEVEL_TITLE,
  checkTopologyOnSave: false,
  customShapes: [],
  shapeAnchors: {},
  animateSprites: true,
  fadeLockedLayers: true,
  isUIVisible: true,
  levelVisibility: defaultLevelVisibility,
  playModeZoom: DEFAULT_PLAY_MODE_ZOOM,
  playSettings: defaultPlaySettings,
  vertexEdgeClickBehavior: "default",
  pictureSelectionMode: "default",
  experimentalPolygonTools: false,
  autoGrassOptions: defaultAutoGrassOptions,
  artworkAnchor: "center",
  fillSpill: "none",
  grid: defaultGridSettings,
  cameraNavigation: defaultCameraNavigation,
};

function loadVertexEdgeClickBehavior(
  behavior?: VertexEdgeClickBehavior | "smibu",
): VertexEdgeClickBehavior {
  if (behavior === "internal") return "internal";
  return "default";
}

export function loadEditorPreferences(): EditorPreferences {
  const persistedPreferences = parseStoredItem<PersistedEditorPreferences>(
    EDITOR_PREFERENCES_STORAGE_KEY,
  );
  const preferences = persistedPreferences?.preferences;
  const savedPlaySettings = preferences?.playSettings;
  const savedNavigation = preferences?.cameraNavigation;
  const wheelZoomSpeed = savedNavigation?.wheelZoomSpeed;
  const savedFpsLimit = savedPlaySettings?.fpsLimit;
  const fpsLimit = Number(savedFpsLimit);
  const hasValidFpsLimit =
    Number.isInteger(fpsLimit) &&
    fpsLimit >= MIN_PLAY_FPS_LIMIT &&
    fpsLimit <= MAX_PLAY_FPS_LIMIT;

  const customShapes = loadCustomShapes(preferences?.customShapes);
  return {
    checkTopologyOnSave:
      typeof preferences?.checkTopologyOnSave === "boolean"
        ? preferences.checkTopologyOnSave
        : defaultEditorPreferences.checkTopologyOnSave,
    customShapes,
    shapeAnchors: loadShapeAnchors(preferences?.shapeAnchors, customShapes),
    defaultLevelTitle:
      typeof preferences?.defaultLevelTitle === "string"
        ? normalizeLevelTitle(preferences.defaultLevelTitle)
        : defaultEditorPreferences.defaultLevelTitle,
    animateSprites:
      preferences?.animateSprites ?? defaultEditorPreferences.animateSprites,
    fadeLockedLayers:
      typeof preferences?.fadeLockedLayers === "boolean"
        ? preferences.fadeLockedLayers
        : defaultEditorPreferences.fadeLockedLayers,
    isUIVisible:
      preferences?.isUIVisible ?? defaultEditorPreferences.isUIVisible,
    levelVisibility: loadLevelVisibilityPreferences(
      preferences?.levelVisibility,
    ),
    playModeZoom:
      preferences?.playModeZoom ?? defaultEditorPreferences.playModeZoom,
    playSettings: {
      ...defaultPlaySettings,
      ...savedPlaySettings,
      showCollectedApples: savedPlaySettings?.showCollectedApples === true,
      videoDetail: savedPlaySettings?.videoDetail === "low" ? "low" : "high",
      limitFps:
        typeof savedPlaySettings?.limitFps === "boolean"
          ? savedPlaySettings.limitFps
          : typeof savedFpsLimit === "string" && hasValidFpsLimit,
      fpsLimit: hasValidFpsLimit ? fpsLimit : defaultPlaySettings.fpsLimit,
      keyBindings: loadPlayKeyBindings(savedPlaySettings?.keyBindings),
    },
    vertexEdgeClickBehavior: loadVertexEdgeClickBehavior(
      preferences?.vertexEdgeClickBehavior,
    ),
    pictureSelectionMode:
      preferences?.pictureSelectionMode === "border" ||
      preferences?.pictureSelectionMode === "anchor"
        ? preferences.pictureSelectionMode
        : "default",
    experimentalPolygonTools: preferences?.experimentalPolygonTools === true,
    artworkAnchor: normalizePlacementAnchor(preferences?.artworkAnchor),
    fillSpill: normalizeFillSpill(preferences?.fillSpill),
    autoGrassOptions: loadAutoGrassOptions(preferences?.autoGrassOptions),
    grid: normalizeGridSettings(preferences?.grid),
    cameraNavigation: {
      mouseWheel: savedNavigation?.mouseWheel === "pan" ? "pan" : "zoom",
      wheelZoomSpeed:
        typeof wheelZoomSpeed === "number" &&
        wheelZoomSpeed >= MIN_WHEEL_ZOOM_SPEED &&
        wheelZoomSpeed <= MAX_WHEEL_ZOOM_SPEED
          ? wheelZoomSpeed
          : defaultCameraNavigation.wheelZoomSpeed,
    },
  };
}

function loadAutoGrassOptions(
  options?: PersistedAutoGrassOptions,
): AutoGrassOptions {
  return {
    depth: options?.depth ?? defaultAutoGrassOptions.depth,
    endInset:
      options?.endInset ??
      options?.cornerTrim ??
      defaultAutoGrassOptions.endInset,
  };
}

function loadLevelVisibilityPreferences(
  levelVisibility?: PersistedLevelVisibilitySettings,
): EditorPreferences["levelVisibility"] {
  const showLegacyPolygonBounds = levelVisibility?.showPolygonBounds;

  return {
    ...defaultLevelVisibility,
    ...(levelVisibility ?? {}),
    showGroundBounds:
      levelVisibility?.showGroundBounds ??
      showLegacyPolygonBounds ??
      defaultLevelVisibility.showGroundBounds,
    showGrassBounds:
      levelVisibility?.showGrassBounds ??
      showLegacyPolygonBounds ??
      defaultLevelVisibility.showGrassBounds,
  };
}

function getPersistedEditorPreferences(
  state: EditorState,
): PersistedEditorPreferences {
  return {
    version: 1,
    preferences: getComparableEditorPreferences(state),
  };
}

function getComparableEditorPreferences(state: EditorState): EditorPreferences {
  return {
    defaultLevelTitle: state.defaultLevelTitle,
    checkTopologyOnSave: state.checkTopologyOnSave,
    customShapes: state.customShapes,
    shapeAnchors: state.shapeAnchors,
    animateSprites: state.animateSprites,
    fadeLockedLayers: state.layerControls.fadeLockedLayers ?? true,
    isUIVisible: state.isUIVisible,
    levelVisibility: state.levelVisibility,
    playModeZoom: state.playModeZoom,
    playSettings: state.playSettings,
    vertexEdgeClickBehavior: state.vertexEdgeClickBehavior,
    pictureSelectionMode: state.pictureSelectionMode,
    experimentalPolygonTools: state.experimentalPolygonTools,
    autoGrassOptions: state.autoGrassOptions,
    artworkAnchor: state.artworkAnchor,
    fillSpill: state.fillSpill,
    grid: state.grid,
    cameraNavigation: state.cameraNavigation,
  };
}

export function useEditorPreferencesSync(
  store: EditorStore,
  key = EDITOR_PREFERENCES_STORAGE_KEY,
) {
  const lastSavedValueRef = useRef<string | null>(null);
  const lastSavedPreferencesRef = useRef<EditorPreferences | null>(null);

  useEffect(
    function primeSavedPreferencesSnapshot() {
      lastSavedValueRef.current = getStoredItem(key);
      lastSavedPreferencesRef.current = getComparableEditorPreferences(
        store.getState(),
      );
    },
    [store, key],
  );

  useEffect(
    function syncEditorPreferencesToLocalStorage() {
      const unsubscribe = store.subscribe((state) => {
        if (!isClient()) return;

        const nextPreferences = getComparableEditorPreferences(state);
        if (
          lastSavedPreferencesRef.current &&
          fastDeepEqual(lastSavedPreferencesRef.current, nextPreferences)
        ) {
          return;
        }

        const nextValue = JSON.stringify(getPersistedEditorPreferences(state));
        if (lastSavedValueRef.current === nextValue) return;

        try {
          window.localStorage.setItem(key, nextValue);
          lastSavedValueRef.current = nextValue;
          lastSavedPreferencesRef.current = nextPreferences;
        } catch (error) {
          console.error(
            "Failed to save editor preferences to localStorage:",
            error,
          );
        }
      });

      return unsubscribe;
    },
    [store, key],
  );
}
