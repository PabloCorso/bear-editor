import type { TopologyInspection } from "./helpers/level-topology";
import type { GridSettings } from "./grid";
import type { AxisLock } from "./helpers/axis-lock";
import type { CustomShape, ShapeAnchors } from "./helpers/shapes";
import type { ReferenceImage } from "./reference-images";
import type { Tool, ToolState } from "./edit-mode/tools/tool-interface";
import type {
  Apple,
  EditorLevel,
  Picture,
  Polygon,
  Position,
} from "./elma-types";
import { FileSession } from "./helpers/file-session";
import { LevelFolder } from "./helpers/level-folder";
import type {
  LayerControls,
  LayerControlMode,
  LayerScope,
} from "./layer-controls";
import type { LevelVisibilitySettings } from "./level-visibility";
import type {
  CameraNavigation,
  PictureSelectionMode,
  VertexEdgeClickBehavior,
} from "./editor-preference-types";
import type { FillSpill } from "./helpers/fill-spill";
import type { PlacementAnchor } from "./helpers/placement-anchor";
import type { AutoGrassOptions } from "./helpers/auto-grass";
import type { PlayKeyBindings, PlaySettings } from "./play-mode/play-settings";

type EditorDocumentSnapshot = EditorLevel;

/**
 * The complete undoable editor state. Adding content here makes history
 * capture and restore fail type-checking until they handle the new field.
 */
export type EditorHistoryContent = EditorLevel & {
  testStarts: import("./test-starts").TestStartSession;
  referenceImages: ReferenceImage[];
};

export type EditorDocumentOriginKind =
  | "default"
  | "builtin"
  | "file"
  | "download"
  | "api"
  | "workspace"
  | "recovery";

export type EditorDocumentOrigin = {
  kind: EditorDocumentOriginKind;
  label: string;
  canOverwrite: boolean;
};

export type EditorDocumentSaveState = "clean" | "dirty" | "saving" | "error";

export type EditorDocumentSession = {
  clipboardSessionId: string;
  baselineLevel: EditorLevel;
  origin: EditorDocumentOrigin;
  displayName: string;
  hasExternalHandle: boolean;
  pendingRecovery?: boolean;
  dirty: boolean;
  saveState: EditorDocumentSaveState;
  lastSavedAt?: number;
  lastError?: string;
};

export type EditorDocumentInput = {
  level: EditorLevel;
  origin: EditorDocumentOrigin;
  displayName?: string;
  hasExternalHandle?: boolean;
  pendingRecovery?: boolean;
};

export type EditorState = EditorHistoryContent & {
  collaboration?: import("./collaboration/types").CollaborationState;
  testStartRename: {
    id: string | null;
    name: string;
  } | null;
  testStartMenu: {
    selectionMenu?: boolean;
    x: number;
    y: number;
    position: Position;
    id?: string | null;
  } | null;
  documentSession: EditorDocumentSession;
  // Editor state
  topologyInspection: TopologyInspection | null;
  activeToolId: string;
  lastObjectToolId: string;
  openToolMenuId: string | null;
  mousePosition: Position;
  axisLock?: AxisLock;
  mouseOnCanvas: boolean;

  // Camera state
  viewPortOffset: { x: number; y: number };
  zoom: number;
  playModeZoom: number;

  defaultLevelTitle: string;
  checkTopologyOnSave: boolean;

  grid: GridSettings;
  gridSnapBypassed: boolean;
  customShapes: CustomShape[];
  shapeAnchors: ShapeAnchors;

  // View settings
  animateSprites: boolean;
  showSprites: boolean;
  levelVisibility: LevelVisibilitySettings;
  layerControls: LayerControls;
  playSettings: PlaySettings;
  vertexEdgeClickBehavior: VertexEdgeClickBehavior;
  pictureSelectionMode: PictureSelectionMode;
  experimentalPolygonTools: boolean;
  showLegacyScanlines: boolean;
  cameraNavigation: CameraNavigation;
  autoGrassOptions: AutoGrassOptions;
  artworkAnchor: PlacementAnchor;
  fillSpill: FillSpill;
  isUIVisible: boolean;
  isPlayMode: boolean;

  // Fit to view trigger
  fitToViewTrigger: number;

  // Tools
  toolsMap: Map<string, Tool>;
  toolState: ToolState;

  // File system access
  fileSession: FileSession;
  levelFolder: LevelFolder;

  actions: {
    addTestStart: (
      position: Position,
      ride?: import("./play-mode/engine/game/ride-history").RideMoment,
      options?: { select?: boolean },
    ) => void;
    moveTestStart: (id: string, position: Position) => void;
    clearTestStartRide: (id: string) => void;
    renameTestStart: (id: string | null, name: string) => void;
    activateTestStart: (id: string | null) => void;
    deleteTestStart: (id: string) => void;
    promoteTestStart: (id: string) => void;
    addReferenceImage: (image: ReferenceImage) => void;
    updateReferenceImage: (
      id: string,
      patch: Partial<
        Pick<
          ReferenceImage,
          "position" | "width" | "height" | "rotation" | "opacity"
        >
      >,
    ) => void;
    removeReferenceImage: (id: string) => void;
    // Level data operations
    setTopologyInspection: (inspection: TopologyInspection | null) => void;
    setStart: (position: Position) => void;
    addApple: (apple: Apple) => void;
    updateApple: (apple: Partial<Apple>) => void;
    removeApple: (apple: Apple) => void;
    addKiller: (killer: Position) => void;
    removeKiller: (killer: Position) => void;
    addFlower: (flower: Position) => void;
    removeFlower: (flower: Position) => void;
    addPicture: (picture: Picture) => void;
    removePicture: (picture: Picture) => void;
    setApples: (apples: Apple[]) => void;
    setKillers: (killers: Position[]) => void;
    setFlowers: (flowers: Position[]) => void;
    setPictures: (pictures: Picture[]) => void;

    setCheckTopologyOnSave: (enabled: boolean) => void;
    setCustomShapes: (shapes: CustomShape[]) => void;
    setDefaultLevelTitle: (title: string) => void;
    setLevelName: (name: string) => void;
    setLgr: (lgr: string) => void;
    setGround: (ground: string) => void;
    setSky: (sky: string) => void;
    setMousePosition: (position: Position) => void;
    setMouseOnCanvas: (onCanvas: boolean) => void;
    setCamera: (x: number, y: number) => void;
    setZoom: (zoom: number) => void;
    setPlayModeZoom: (zoom: number) => void;
    setPolygons: (polygons: Polygon[]) => void;

    setToolMenuOpen: (open: boolean, menuId?: string) => void;
    registerTool: (tool: Tool) => void;
    activateTool: (toolId: string, variant?: string) => void;
    getActiveTool: <T extends Tool>(toolId?: string) => T | undefined;
    getTool: <T extends Tool>(toolId: string) => T | undefined;

    // Tools
    getToolState: <T extends ToolState>(toolId: string) => T | undefined;
    setToolState: <T extends ToolState>(
      toolId: string,
      state: Partial<T>,
    ) => void;

    // File system access
    setFileSession: (session?: FileSession) => void;
    setLevelFolder: (folder?: LevelFolder) => void;

    // View operations
    toggleAnimateSprites: () => void;
    toggleShowSprites: () => void;
    setLayerRule: (
      mode: LayerControlMode,
      scope: LayerScope,
      enabled: boolean,
      isolate?: boolean,
      parent?: LayerScope,
    ) => void;
    setFadeLockedLayers: (enabled: boolean) => void;
    setLevelVisibility: (settings: Partial<LevelVisibilitySettings>) => void;
    setPlaySettings: (
      settings: Partial<Omit<PlaySettings, "keyBindings">> & {
        keyBindings?: Partial<PlayKeyBindings>;
      },
    ) => void;
    setVertexEdgeClickBehavior: (behavior: VertexEdgeClickBehavior) => void;
    setExperimentalPolygonTools: (enabled: boolean) => void;
    setShowLegacyScanlines: (visible: boolean) => void;
    setCameraNavigation: (settings: Partial<CameraNavigation>) => void;
    setGrid: (settings: Partial<GridSettings>) => void;
    setGridSnapBypassed: (bypassed: boolean) => void;
    setShapeAnchor: (shapeId: string, anchor: PlacementAnchor) => void;
    setArtworkAnchor: (anchor: PlacementAnchor) => void;
    setPictureSelectionMode: (mode: PictureSelectionMode) => void;
    setFillSpill: (spill: FillSpill) => void;
    setAutoGrassOptions: (options: Partial<AutoGrassOptions>) => void;
    toggleLevelVisibility: (key: keyof LevelVisibilitySettings) => void;
    resetLevelVisibility: () => void;
    setUIVisible: (visible: boolean) => void;
    toggleUIVisibility: () => void;
    startPlayMode: () => void;
    stopPlayMode: () => void;
    togglePlayMode: () => void;
    replaceDocument: (document: EditorDocumentInput) => void;
    markDocumentSaved: (next?: {
      baselineLevel?: EditorDocumentSnapshot;
      origin?: EditorDocumentOrigin;
      displayName?: string;
      hasExternalHandle?: boolean;
      pendingRecovery?: boolean;
    }) => void;
    setDocumentSaveState: (
      saveState: EditorDocumentSaveState,
      lastError?: string,
    ) => void;
    triggerFitToView: () => void;
  };
};
