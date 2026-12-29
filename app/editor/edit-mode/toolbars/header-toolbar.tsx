import { HeaderToolbarLayout } from "./header-layout";
import { useNavigate } from "react-router";
import type { SelectToolState } from "../tools/select-tool";
import { trackEvent } from "~/analytics";
import { ShareButton } from "~/editor/collaboration/controls";
import { canEditRoom } from "~/editor/collaboration/types";
import { ParticipantStack } from "~/editor/collaboration/participant-controls";
import { TestStartPicker } from "../test-start-controls";
import { useLgrAssets } from "~/components/use-lgr-assets";
import { getLevelTopology } from "~/editor/helpers/level-topology";
import { importReferenceImage } from "~/editor/reference-images";
import {
  DEFAULT_LEVEL_TITLE,
  LEVEL_TITLE_MAX_LENGTH,
} from "~/editor/helpers/level-title";
import { Input } from "~/components/ui/input";
import {
  useEditorIsPlayMode,
  useEditorActions,
  useEditorActiveTool,
  useEditorDocumentSession,
  useEditorStore,
  useEditor,
  useLevelName,
} from "~/editor/use-editor-store";
import { useEditorDocumentGuard } from "~/editor/session/document-guard";
import { getLevelSnapshot } from "~/editor/editor-store";
import { ToolbarButton, type ToolbarProps } from "~/components/ui/toolbar";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "~/components/ui/dropdown-menu";
import {
  LaptopIcon,
  CaretRightIcon,
  CaretLeftIcon,
  CaretDownIcon,
  FileArrowDownIcon,
  FilePlusIcon,
  FloppyDiskIcon,
  FolderOpenIcon,
  ImageIcon,
  GearIcon,
  XIcon,
} from "@phosphor-icons/react/dist/ssr";
import {
  getDefaultLevel,
  getBuiltinLevel,
  getElmaOnlineLevel,
  editorLevelFromFile,
  elmaLevelFromEditorState,
} from "~/editor/helpers/level-parser";
import {
  useCustomDefaultLevelTemplate,
  useDefaultLevelPreset,
} from "~/editor/edit-mode/default-level-preset";
import React, {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { supportsFilePickers } from "~/editor/helpers/file-session";
import type { SettingsTab } from "~/editor/edit-mode/edit-settings";
import { IconButton } from "~/components/ui/button";
import { Icon } from "~/components/ui/icon";
import { checkModifierKey, cn, getModifier, useModifier } from "~/utils/misc";
import { LayersControl } from "./layers-panel";
import { LevelVisibilityControl } from "./level-visibility-control";
import { LevelPropertiesControl } from "./level-properties-control";
import type { EditorDocumentOrigin } from "~/editor/editor-state";
import { TopologyCheck } from "./topology-check-button";
import { Logo } from "~/components/logo";
import { ToolButton } from "~/components/tool-button";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "~/components/ui/tooltip.js";

import {
  getNewLevelShortcut,
  isNewLevelShortcut,
  PREVIOUS_LEVEL_SHORTCUT,
  NEXT_LEVEL_SHORTCUT,
  TOPOLOGY_CHECK_SHORTCUT,
  LEVEL_PROPERTIES_SHORTCUT,
  matchesKeyboardShortcut,
} from "./keyboard-shortcuts";
import { isUserTyping } from "~/editor/helpers/event-handler";
import { LevelFolderTip } from "./level-folder-tip";
import { ToolInfo } from "./tool-info";
import { CanvasTipSections, CanvasTips } from "./canvas-tip";
import "./level-file-name.css";
import type { EditorEngine } from "~/editor/edit-mode/engine/editor-engine";
import type { ImageExport } from "~/editor/helpers/image-export";

import { DesktopUpdate } from "~/editor/desktop-update";
import type { EditorLevel } from "~/editor/elma-types";
import { internalLevels } from "~/levels/internal-levels";

const DesktopDownloadDialog = lazy(() =>
  import("./desktop-download-dialog").then((module) => ({
    default: module.DesktopDownloadDialog,
  })),
);
const LevelPropertiesDialog = lazy(() =>
  import("./level-properties-dialog").then((module) => ({
    default: module.LevelPropertiesDialog,
  })),
);
const SettingsDialog = lazy(() =>
  import("~/editor/edit-mode/edit-settings").then((module) => ({
    default: module.SettingsDialog,
  })),
);
const ElmaOnlineImportDialog = lazy(() =>
  import("./elma-online-import-dialog").then((module) => ({
    default: module.ElmaOnlineImportDialog,
  })),
);
const AiGuideDialog = lazy(() =>
  import("./ai-guide-dialog").then((module) => ({
    default: module.AiGuideDialog,
  })),
);
const ExportImageDialog = lazy(() =>
  import("./export-image-dialog").then((module) => ({
    default: module.ExportImageDialog,
  })),
);

const TopologyResultPanel = lazy(() =>
  import("./topology-check").then((module) => ({
    default: module.TopologyResultPanel,
  })),
);

const HEADER_DROPDOWN_COLLISION_PADDING = 16;

type HeaderToolbarProps = ToolbarProps & {
  extraActions?: React.ReactNode;
  isLoading?: boolean;
  engineRef: React.RefObject<EditorEngine | null>;
  fileNameEntrance: ReturnType<typeof useLevelFileNameEntrance>;
};

// Keep this state above the toolbars that unmount in play mode or with hidden UI.
export function useLevelFileNameEntrance(isVisible: boolean) {
  const store = useEditorStore();
  const documentSession = useEditorDocumentSession();
  const sessionId = documentSession.clipboardSessionId;
  const [entrance, setEntrance] = useState({
    sessionId,
    isEntering: isVisible && documentSession.hasExternalHandle,
  });

  if (entrance.sessionId !== sessionId) {
    setEntrance({
      sessionId,
      isEntering: isVisible && documentSession.hasExternalHandle,
    });
  } else if (!isVisible && entrance.isEntering) {
    setEntrance({ sessionId, isEntering: false });
  }

  return {
    sessionId,
    isEntering: entrance.isEntering,
    onEnd() {
      setEntrance((current) => ({ ...current, isEntering: false }));
    },
    onNavigate() {
      // Folder carets replace the document too, but should keep the label still.
      setEntrance({
        sessionId: store.getState().documentSession.clipboardSessionId,
        isEntering: false,
      });
    },
  };
}

export function HeaderToolbar({
  className,
  isLoading,
  fileNameEntrance,
  engineRef,
  extraActions,
  ...props
}: HeaderToolbarProps) {
  const [downloadOpen, setDownloadOpen] = useState(false);
  const [downloadRequested, setDownloadRequested] = useState(false);
  if (downloadOpen && !downloadRequested) setDownloadRequested(true);
  const [isDesktop, setIsDesktop] = useState(true);
  useEffect(() => setIsDesktop(Boolean(window.bearDesktop)), []);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settingsRequested, setSettingsRequested] = useState(false);
  if (settingsOpen && !settingsRequested) setSettingsRequested(true);
  const [settingsTab, setSettingsTab] = useState<SettingsTab>("general");
  const [propertiesOpen, setPropertiesOpen] = useState(false);
  const mobilePropertiesTrigger = useRef<HTMLButtonElement>(null);
  const desktopPropertiesTrigger = useRef<HTMLButtonElement>(null);
  const [propertiesRequested, setPropertiesRequested] = useState(false);
  if (propertiesOpen && !propertiesRequested) setPropertiesRequested(true);
  const [highlightLevelFolder, setHighlightLevelFolder] = useState(false);
  const topologyOpen = useEditor((state) => state.topologyInspection !== null);
  const { setTopologyInspection } = useEditorActions();
  const openTopologyCheck = useCallback(() => {
    setTopologyInspection({
      activeIssueId: null,
      activeCheckId: null,
      previewIssueId: null,
      showBounds: false,
    });
  }, [setTopologyInspection]);
  const levelImportInput = useRef<HTMLInputElement>(null);
  const importSessionId = useRef<string | null>(null);
  const importRequestId = useRef(0);
  const [onlineImportOpen, setOnlineImportOpen] = useState(false);
  const imageInput = useRef<HTMLInputElement>(null);
  const [imageTraceOpen, setImageTraceOpen] = useState(false);
  const [imageTraceRequested, setImageTraceRequested] = useState(false);
  if (imageTraceOpen && !imageTraceRequested) setImageTraceRequested(true);
  const menuActions = useMainMenuActions();
  const { handleNew, handleOpenFile, handleSave } = menuActions;
  const store = useEditorStore();
  const openLevelImportPicker = () => {
    importSessionId.current =
      store.getState().documentSession.clipboardSessionId;
    levelImportInput.current?.click();
  };

  const importLevelContent = async (
    load: () => Promise<EditorLevel>,
    sessionId: string | null = store.getState().documentSession
      .clipboardSessionId,
    signal?: AbortSignal,
  ) => {
    const requestId = ++importRequestId.current;
    const engine = engineRef.current;
    if (!engine) return false;
    const level = await load();
    if (
      signal?.aborted ||
      requestId !== importRequestId.current ||
      engineRef.current !== engine ||
      store.getState().documentSession.clipboardSessionId !== sessionId ||
      store.getState().isPlayMode
    )
      return false;
    engine.importLevel(level);
    return true;
  };

  const handleImportInternalLevel = (assetName: string) => {
    void importLevelContent(() => getBuiltinLevel(`${assetName}.lev`)).catch(
      (error: unknown) => {
        alert(
          error instanceof Error
            ? error.message
            : "Could not import this level.",
        );
      },
    );
  };

  const [imageExport, setImageExport] = useState<{
    snapshot: ImageExport;
    fileName?: string;
  } | null>(null);
  const handleExportImage = () => {
    try {
      const engine = engineRef.current;
      if (!engine)
        throw new Error("The level is still loading. Please try again.");
      const { fileSession, documentSession } = store.getState();
      setImageExport({
        snapshot: engine.createImageExport(),
        fileName: fileSession.fileName ?? documentSession.displayName,
      });
    } catch (error) {
      alert(error instanceof Error ? error.message : "Failed to export image.");
    }
  };

  useEffect(
    function registerMainMenuHotkeys() {
      const handleKeyDown = (event: KeyboardEvent) => {
        if (event.key === "Escape" && topologyOpen) {
          event.preventDefault();
          setTopologyInspection(null);
          return;
        }

        const topologyShortcut = matchesKeyboardShortcut(
          event,
          TOPOLOGY_CHECK_SHORTCUT,
        );
        const propertiesShortcut = matchesKeyboardShortcut(
          event,
          LEVEL_PROPERTIES_SHORTCUT,
        );
        if (topologyShortcut || propertiesShortcut) {
          if (
            event.defaultPrevented ||
            isUserTyping(event.target) ||
            isUserTyping() ||
            (event.target instanceof Element &&
              event.target.closest('[role="dialog"], [role="menu"]')) ||
            isLoading ||
            store.getState().isPlayMode
          )
            return;

          event.preventDefault();
          if (!event.repeat) {
            if (topologyShortcut) {
              openTopologyCheck();
            } else {
              const trigger = [
                desktopPropertiesTrigger.current,
                mobilePropertiesTrigger.current,
              ].find((button) => button && button.getClientRects().length > 0);
              trigger?.click();
            }
          }
          return;
        }

        const isModifierPressed = checkModifierKey(event);
        if (!isModifierPressed) return;

        const key = event.key.toLowerCase();
        if (key === "s") {
          event.preventDefault();
          void handleSave();
          return;
        }

        if (key === "o") {
          event.preventDefault();
          void handleOpenFile();
          return;
        }

        if (key === ",") {
          event.preventDefault();
          setSettingsTab("general");
          setSettingsOpen(true);
        }
      };

      const handleNewLevelKeyDown = (event: KeyboardEvent) => {
        if (!isNewLevelShortcut(event, getModifier() === "⌘")) return;
        if (
          event.target instanceof Element &&
          event.target.closest('[role="dialog"]')
        )
          return;
        if (event.repeat) return;

        event.preventDefault();
        event.stopPropagation();
        void handleNew();
      };

      // Claim New before canvas tools can interpret N as a tool action.
      window.addEventListener("keydown", handleNewLevelKeyDown, true);
      window.addEventListener("keydown", handleKeyDown);
      return () => {
        window.removeEventListener("keydown", handleNewLevelKeyDown, true);
        window.removeEventListener("keydown", handleKeyDown);
      };
    },
    [
      handleNew,
      handleOpenFile,
      handleSave,
      topologyOpen,
      setTopologyInspection,
      openTopologyCheck,
      isLoading,
      store,
    ],
  );

  return (
    <>
      <input
        ref={levelImportInput}
        type="file"
        accept=".lev"
        hidden
        onChange={async (event) => {
          const file = event.currentTarget.files?.[0];
          event.currentTarget.value = "";
          if (!file) return;
          const sessionId = importSessionId.current;
          try {
            await importLevelContent(
              () => editorLevelFromFile(file),
              sessionId,
            );
          } catch (error) {
            alert(
              error instanceof Error
                ? error.message
                : "Could not import this level.",
            );
          }
        }}
      />
      <input
        ref={imageInput}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        hidden
        onChange={async (event) => {
          const file = event.currentTarget.files?.[0];
          event.currentTarget.value = "";
          if (!file) return;
          const canvas = document.querySelector("canvas");
          if (!canvas) return;
          try {
            await importReferenceImage(store, file, {
              width: canvas.clientWidth,
              height: canvas.clientHeight,
            });
          } catch (error) {
            alert(
              error instanceof Error
                ? error.message
                : "Could not import this image.",
            );
          }
        }}
      />
      {onlineImportOpen && (
        <Suspense fallback={null}>
          <ElmaOnlineImportDialog
            onClose={() => setOnlineImportOpen(false)}
            onImport={(id, signal) =>
              importLevelContent(
                () => getElmaOnlineLevel(id, signal),
                undefined,
                signal,
              )
            }
          />
        </Suspense>
      )}
      {(imageTraceRequested || imageTraceOpen) && (
        <Suspense fallback={null}>
          <AiGuideDialog
            mode="image-to-polygons"
            open={imageTraceOpen}
            onOpenChange={setImageTraceOpen}
          />
        </Suspense>
      )}
      {imageExport && (
        <Suspense fallback={null}>
          <ExportImageDialog
            snapshot={imageExport.snapshot}
            initialFileName={imageExport.fileName}
            onClose={() => setImageExport(null)}
          />
        </Suspense>
      )}
      <div className={cn("relative z-10 col-span-full", className)} {...props}>
        <HeaderToolbarLayout
          mobile={
            <>
              <MainDropdownMenu
                onImportLevel={openLevelImportPicker}
                onImportInternalLevel={handleImportInternalLevel}
                onImportElmaOnline={() => setOnlineImportOpen(true)}
                onImportImage={() => imageInput.current?.click()}
                onTraceImage={() => setImageTraceOpen(true)}
                actions={menuActions}
                onDownloadDesktop={
                  isDesktop ? undefined : () => setDownloadOpen(true)
                }
                onExportImage={handleExportImage}
                isLoading={isLoading}
                onOpenSettings={() => {
                  setSettingsTab("general");
                  setSettingsOpen(true);
                }}
              />
              <LevelVisibilityControl />
              <LayersControl />
              <LevelPropertiesControl
                triggerRef={mobilePropertiesTrigger}
                detailsOpen={propertiesOpen}
                onOpenDetails={() => setPropertiesOpen(true)}
              />
              <LevelNameControl isLoading={isLoading} />
              <TopologyCheck
                isLoading={isLoading}
                onClick={openTopologyCheck}
              />
              <ParticipantStack />
              <ShareButton separator />
              <TestStartPicker mobile />
              <PlayModeControl />
              {extraActions}
            </>
          }
          left={
            <>
              <MainDropdownMenu
                onImportLevel={openLevelImportPicker}
                onImportInternalLevel={handleImportInternalLevel}
                onImportElmaOnline={() => setOnlineImportOpen(true)}
                onImportImage={() => imageInput.current?.click()}
                onTraceImage={() => setImageTraceOpen(true)}
                actions={menuActions}
                onDownloadDesktop={
                  isDesktop ? undefined : () => setDownloadOpen(true)
                }
                onExportImage={handleExportImage}
                isLoading={isLoading}
                onOpenSettings={() => {
                  setSettingsTab("general");
                  setSettingsOpen(true);
                }}
              />
              <LevelVisibilityControl />
              <LayersControl />
            </>
          }
          center={
            <>
              <LevelPropertiesControl
                triggerRef={desktopPropertiesTrigger}
                detailsOpen={propertiesOpen}
                onOpenDetails={() => setPropertiesOpen(true)}
              />
              <LevelNameControl isLoading={isLoading} />
              <TopologyCheck
                isLoading={isLoading}
                onClick={openTopologyCheck}
              />
            </>
          }
          right={
            <>
              <ParticipantStack />
              <ShareButton separator />
              <TestStartPicker />
              <PlayModeControl />
              {extraActions}
            </>
          }
          fileName={
            <LevelFileName
              key={fileNameEntrance.sessionId}
              className="justify-center"
              isLoading={isLoading}
              entrance={fileNameEntrance}
            />
          }
        />
        <div className="absolute inset-x-0 top-full mt-2 flex justify-center">
          {topologyOpen && (
            <Suspense fallback={null}>
              <TopologyResultPanel />
            </Suspense>
          )}
        </div>
      </div>
      <CanvasTips className="row-start-3 self-end">
        <CanvasTipSections>
          <DesktopUpdate />
          <LevelFolderTip
            onOpenSettings={() => {
              setSettingsTab("general");
              setHighlightLevelFolder(true);
              setSettingsOpen(true);
            }}
          />
        </CanvasTipSections>
        <ToolInfo />
      </CanvasTips>
      {(downloadRequested || downloadOpen) && (
        <Suspense fallback={null}>
          <DesktopDownloadDialog
            open={downloadOpen}
            onOpenChange={setDownloadOpen}
          />
        </Suspense>
      )}
      {(propertiesRequested || propertiesOpen) && (
        <Suspense fallback={null}>
          <LevelPropertiesDialog
            open={propertiesOpen}
            onOpenChange={setPropertiesOpen}
          />
        </Suspense>
      )}
      {(settingsRequested || settingsOpen) && (
        <Suspense fallback={null}>
          <SettingsDialog
            open={settingsOpen}
            initialTab={settingsTab}
            highlightLevelFolder={highlightLevelFolder}
            onOpenChange={(open) => {
              setSettingsOpen(open);
              if (!open) setHighlightLevelFolder(false);
            }}
          />
        </Suspense>
      )}
    </>
  );
}

function PlayModeControl() {
  const { startPlayMode, stopPlayMode } = useEditorActions();
  const isPlayMode = useEditorIsPlayMode();

  return (
    <ToolButton
      name={isPlayMode ? "Stop play mode" : "Play mode"}
      shortcut={isPlayMode ? "Escape" : "Enter"}
      onClick={isPlayMode ? stopPlayMode : () => startPlayMode()}
    >
      {isPlayMode ? <XIcon /> : <CaretRightIcon weight="fill" />}
    </ToolButton>
  );
}

function useMainMenuActions() {
  const {
    replaceDocument,
    triggerFitToView,
    markDocumentSaved,
    setDocumentSaveState,
  } = useEditorActions();

  const store = useEditorStore();
  const activeTool = useEditorActiveTool();
  const { lgr } = useLgrAssets();
  const { confirmDiscardChanges } = useEditorDocumentGuard();
  const defaultLevelPreset = useDefaultLevelPreset();
  const customDefaultLevelTemplate = useCustomDefaultLevelTemplate();
  const isPickerActionRunningRef = useRef(false);

  const runWithPickerGuard = useCallback(
    async <T,>(action: () => Promise<T>) => {
      if (isPickerActionRunningRef.current) {
        return undefined;
      }

      isPickerActionRunningRef.current = true;
      try {
        return await action();
      } finally {
        isPickerActionRunningRef.current = false;
      }
    },
    [],
  );

  const handleOpenFile = useCallback(async () => {
    if (store.getState().collaboration) {
      alert("Leave the session before opening another level.");
      return;
    }
    if (store.getState().documentSession.saveState === "saving") return;
    await runWithPickerGuard(async () => {
      const shouldContinue = await confirmDiscardChanges();
      if (!shouldContinue) return;

      const fileSession = store.getState().fileSession;
      const openResult = await fileSession.open();
      if (!openResult) return;

      const fileName = openResult.fileName.endsWith(".lev")
        ? openResult.fileName
        : `${openResult.fileName}.lev`;
      const file =
        openResult.contents instanceof ArrayBuffer
          ? new File([new Uint8Array(openResult.contents)], fileName)
          : new File([openResult.contents], fileName);

      try {
        const level = await editorLevelFromFile(file);
        activeTool?.clear?.();
        replaceDocument({
          level,
          origin: { kind: "file", label: "File", canOverwrite: true },
          displayName: fileName,
          hasExternalHandle: true,
        });
        trackEvent("level_opened");
        triggerFitToView();
      } catch (error) {
        alert(
          `Import failed: ${error instanceof Error ? error.message : error}`,
        );
      }
    });
  }, [
    activeTool,
    confirmDiscardChanges,
    replaceDocument,
    runWithPickerGuard,
    store,
    triggerFitToView,
  ]);

  const handleNew = useCallback(async () => {
    if (store.getState().collaboration) {
      alert("Leave the session before creating another level.");
      return;
    }
    if (store.getState().documentSession.saveState === "saving") return;
    const shouldContinue = await confirmDiscardChanges();
    if (!shouldContinue) return;

    activeTool?.clear?.();
    await store.getState().fileSession.clear();
    const title = store.getState().defaultLevelTitle || DEFAULT_LEVEL_TITLE;
    const defaultLevel = getDefaultLevel(
      defaultLevelPreset,
      customDefaultLevelTemplate,
      title,
    );
    replaceDocument({
      level: defaultLevel,
      origin: { kind: "default", label: title, canOverwrite: false },
      displayName: title,
      hasExternalHandle: false,
    });
    trackEvent("level_created");
    triggerFitToView();
  }, [
    activeTool,
    confirmDiscardChanges,
    customDefaultLevelTemplate,
    defaultLevelPreset,
    replaceDocument,
    store,
    triggerFitToView,
  ]);

  const getSavedOrigin = (hasExternalHandle: boolean): EditorDocumentOrigin =>
    hasExternalHandle
      ? { kind: "file", label: "File", canOverwrite: true }
      : { kind: "download", label: "Downloaded file", canOverwrite: false };

  const resetSaveState = useCallback(() => {
    const dirty = store.getState().documentSession.dirty;
    setDocumentSaveState(dirty ? "dirty" : "clean");
  }, [setDocumentSaveState, store]);

  const checkSavedLevel = useCallback(() => {
    const state = store.getState();
    if (!state.checkTopologyOnSave) return;
    // A diagnostic failure must not turn an already completed save into a
    // reported save failure. Inspection never mutates the document.
    try {
      const result = getLevelTopology(state, lgr);
      if (result.checks.some((check) => check.status !== "passed")) {
        state.actions.setTopologyInspection(
          state.topologyInspection ?? {
            activeIssueId: null,
            activeCheckId: null,
            previewIssueId: null,
            showBounds: false,
          },
        );
      }
    } catch (error) {
      console.error("Topology check failed after saving:", error);
    }
  }, [store, lgr]);

  const handleSaveAs = useCallback(async () => {
    if (store.getState().documentSession.saveState === "saving") return;
    await runWithPickerGuard(async () => {
      try {
        const state = store.getState();
        const fileSession = state.fileSession;
        const baselineLevel = getLevelSnapshot(state);
        const level = elmaLevelFromEditorState(state);
        setDocumentSaveState("saving");

        const result = await fileSession.saveAs(level);
        if (!result) {
          resetSaveState();
          return;
        }

        const hasExternalHandle = result.mode === "file";
        markDocumentSaved({
          baselineLevel,
          origin: getSavedOrigin(hasExternalHandle),
          displayName:
            (hasExternalHandle ? result.fileName : undefined) ||
            `${level.name}.lev`,
          hasExternalHandle,
        });
        checkSavedLevel();
      } catch (error) {
        const message =
          error instanceof Error ? error.message : "Failed to save level.";
        setDocumentSaveState("error", message);
        alert(message);
      }
    });
  }, [
    checkSavedLevel,
    markDocumentSaved,
    resetSaveState,
    runWithPickerGuard,
    setDocumentSaveState,
    store,
  ]);

  const handleSave = useCallback(async () => {
    if (store.getState().documentSession.saveState === "saving") return;
    try {
      const state = store.getState();
      const fileSession = state.fileSession;
      const baselineLevel = getLevelSnapshot(state);
      if (!fileSession.hasFile) {
        return handleSaveAs();
      }
      setDocumentSaveState("saving");

      const result = await fileSession.save();
      if (!result) {
        resetSaveState();
        return;
      }

      const hasExternalHandle = result.mode === "file";
      markDocumentSaved({
        baselineLevel,
        origin: getSavedOrigin(hasExternalHandle),
        displayName:
          (hasExternalHandle ? result.fileName : undefined) ||
          `${store.getState().levelName || "Untitled"}.lev`,
        hasExternalHandle,
      });
      checkSavedLevel();
    } catch (error) {
      const message =
        error instanceof Error ? error.message : "Failed to save level.";
      setDocumentSaveState("error", message);
      alert(message);
    }
  }, [
    checkSavedLevel,
    handleSaveAs,
    markDocumentSaved,
    resetSaveState,
    setDocumentSaveState,
    store,
  ]);

  return { handleNew, handleOpenFile, handleSave, handleSaveAs };
}

function MainDropdownMenu({
  onImportLevel,
  onImportInternalLevel,
  onImportElmaOnline,
  onImportImage,
  onTraceImage,
  onDownloadDesktop,
  onOpenSettings,
  actions,
  onExportImage,
  isLoading,
}: {
  onImportLevel: () => void;
  onImportInternalLevel: (assetName: string) => void;
  onImportElmaOnline: () => void;
  onImportImage: () => void;
  onTraceImage: () => void;
  onDownloadDesktop?: () => void;
  onOpenSettings: () => void;
  actions: ReturnType<typeof useMainMenuActions>;
  onExportImage: () => void;
  isLoading?: boolean;
}) {
  const { handleNew, handleOpenFile, handleSave, handleSaveAs } = actions;
  const modifier = useModifier();
  const navigate = useNavigate();
  const store = useEditorStore();
  function openTemplates(fromLevel: boolean) {
    const state = store.getState();
    const level = getLevelSnapshot(state);
    const selection = state.actions.getToolState<SelectToolState>("select");
    let includeStart = true;
    if (
      fromLevel &&
      selection &&
      (selection.selectedVertices.length ||
        selection.selectedObjects.length ||
        selection.selectedPictures.length)
    ) {
      includeStart = selection.selectedObjects.includes(state.start);
      const polygons = new Set(
        selection.selectedVertices.map((v) => v.polygon),
      );
      level.polygons = level.polygons.filter((p) => polygons.has(p));
      level.apples = level.apples.filter((a) =>
        selection.selectedObjects.includes(a.position),
      );
      level.killers = level.killers.filter((p) =>
        selection.selectedObjects.includes(p),
      );
      level.flowers = level.flowers.filter((p) =>
        selection.selectedObjects.includes(p),
      );
      level.pictures = level.pictures.filter((p) =>
        selection.selectedPictures.includes(p.position),
      );
    }
    // The existing route guard handles unsaved level changes.
    void navigate("/templates", {
      state: fromLevel ? { level, includeStart } : undefined,
    });
  }

  return (
    <DropdownMenu>
      <Tooltip>
        <TooltipTrigger>
          <DropdownMenuTrigger>
            <ToolbarButton
              className="relative w-14 gap-0"
              aria-label="Main menu"
            >
              <Logo className="isolate h-8 w-8" />
              <Icon size="xs">
                <CaretDownIcon />
              </Icon>
            </ToolbarButton>
          </DropdownMenuTrigger>
        </TooltipTrigger>
        <TooltipContent side="bottom">Main menu</TooltipContent>
      </Tooltip>
      <DropdownMenuContent collisionPadding={HEADER_DROPDOWN_COLLISION_PADDING}>
        <DropdownMenuGroup>
          <DropdownMenuItem
            iconBefore={<FilePlusIcon />}
            shortcut={getNewLevelShortcut(modifier === "⌘")}
            onClick={() => {
              void handleNew();
            }}
          >
            New level
          </DropdownMenuItem>
          <DropdownMenuItem
            iconBefore={<FolderOpenIcon />}
            shortcut={`${modifier} + O`}
            onClick={() => {
              void handleOpenFile();
            }}
          >
            Open…
          </DropdownMenuItem>
          <DropdownMenuItem
            iconBefore={<FloppyDiskIcon />}
            shortcut={`${modifier} + S`}
            onClick={() => {
              void handleSave();
            }}
          >
            Save
          </DropdownMenuItem>
          {supportsFilePickers() && (
            <DropdownMenuItem
              iconBefore={<FilePlusIcon />}
              onClick={() => {
                void handleSaveAs();
              }}
            >
              Save as…
            </DropdownMenuItem>
          )}
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        <DropdownMenuGroup>
          <DropdownMenuSub>
            <DropdownMenuSubTrigger iconBefore={<FilePlusIcon />}>
              Templates
            </DropdownMenuSubTrigger>
            <DropdownMenuSubContent>
              <DropdownMenuItem onClick={() => openTemplates(false)}>
                New or open template
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => openTemplates(true)}>
                Create from level or selection
              </DropdownMenuItem>
            </DropdownMenuSubContent>
          </DropdownMenuSub>
          <DropdownMenuSub>
            <DropdownMenuSubTrigger
              iconBefore={<FileArrowDownIcon />}
              disabled={isLoading}
            >
              Import level
            </DropdownMenuSubTrigger>
            <DropdownMenuSubContent
              collisionPadding={HEADER_DROPDOWN_COLLISION_PADDING}
            >
              <DropdownMenuItem onClick={onImportLevel}>
                From file…
              </DropdownMenuItem>
              <DropdownMenuSub>
                <DropdownMenuSubTrigger>Internal levels</DropdownMenuSubTrigger>
                <DropdownMenuSubContent
                  className="max-h-[min(20rem,var(--available-height))]"
                  collisionPadding={HEADER_DROPDOWN_COLLISION_PADDING}
                >
                  {internalLevels.map(({ number, title, assetName }) => (
                    <DropdownMenuItem
                      key={number}
                      onClick={() => onImportInternalLevel(assetName)}
                    >
                      {number}. {title}
                    </DropdownMenuItem>
                  ))}
                </DropdownMenuSubContent>
              </DropdownMenuSub>
              <DropdownMenuItem onClick={onImportElmaOnline}>
                Elma Online
              </DropdownMenuItem>
            </DropdownMenuSubContent>
          </DropdownMenuSub>
          <DropdownMenuSub>
            <DropdownMenuSubTrigger
              iconBefore={<ImageIcon />}
              disabled={isLoading}
            >
              Images
            </DropdownMenuSubTrigger>
            <DropdownMenuSubContent
              collisionPadding={HEADER_DROPDOWN_COLLISION_PADDING}
            >
              <DropdownMenuItem onClick={onImportImage}>
                Import image…
              </DropdownMenuItem>
              <DropdownMenuItem onClick={onExportImage}>
                Export image
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem onClick={onTraceImage}>
                Image to polygons
              </DropdownMenuItem>
            </DropdownMenuSubContent>
          </DropdownMenuSub>
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        {onDownloadDesktop && (
          <>
            <DropdownMenuGroup>
              <DropdownMenuItem
                iconBefore={<LaptopIcon />}
                onClick={onDownloadDesktop}
              >
                Get desktop app
              </DropdownMenuItem>
            </DropdownMenuGroup>
            <DropdownMenuSeparator />
          </>
        )}
        <DropdownMenuGroup>
          <DropdownMenuItem
            iconBefore={<GearIcon />}
            shortcut={`${modifier} + ,`}
            onClick={onOpenSettings}
          >
            Settings
          </DropdownMenuItem>
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function LevelTitleInput({
  className,
  isLoading,
  ...props
}: React.ComponentProps<typeof Input> & { isLoading?: boolean }) {
  const { setLevelName } = useEditorActions();
  const levelName = useLevelName();
  const roomEditingPaused = useEditor(
    ({ collaboration }) =>
      !!collaboration && !canEditRoom(collaboration.status),
  );
  const [draft, setDraft] = useState<string | null>(null);
  const cancelled = useRef(false);
  if (roomEditingPaused && draft !== null) setDraft(null);
  return (
    <Input
      type="text"
      name="level-name"
      autoComplete="off"
      autoCorrect="off"
      autoCapitalize="none"
      spellCheck={false}
      maxLength={LEVEL_TITLE_MAX_LENGTH}
      value={isLoading ? "" : (draft ?? levelName)}
      onFocus={() => {
        cancelled.current = false;
      }}
      onBlur={() => {
        if (draft !== null && !cancelled.current && !roomEditingPaused)
          setLevelName(draft);
        setDraft(null);
        cancelled.current = false;
      }}
      onKeyDown={(event) => {
        if (event.nativeEvent.isComposing) return;
        if (event.key !== "Escape" && event.key !== "Enter") return;
        event.preventDefault();
        event.stopPropagation();
        cancelled.current = event.key === "Escape";
        event.currentTarget.blur();
      }}
      onChange={(event) => setDraft(event.target.value)}
      className={cn(
        "w-full min-w-0 flex-1 px-3",
        { "animate-pulse": isLoading },
        className,
      )}
      placeholder={isLoading ? "" : "Enter level name…"}
      disabled={isLoading || roomEditingPaused}
      {...props}
    />
  );
}

function LevelNameControl({ isLoading }: { isLoading?: boolean }) {
  const documentId = useEditor(
    (state) => state.documentSession.clipboardSessionId,
  );
  return (
    <div className="relative flex w-48 min-w-0 flex-1 basis-auto">
      <LevelTitleInput
        key={documentId}
        isLoading={isLoading}
        className="pr-5"
      />
      <LevelSaveStateIndicator className="top-0 right-0 translate-x-1/2 -translate-y-1/2" />
    </div>
  );
}

function LevelFileName({
  className,
  isLoading,
  entrance,
  ...props
}: React.ComponentPropsWithRef<"div"> & {
  isLoading?: boolean;
  entrance: ReturnType<typeof useLevelFileNameEntrance>;
}) {
  const store = useEditorStore();
  const levelFolder = useEditor((state) => state.levelFolder);
  const folderRevision = useSyncExternalStore(
    levelFolder.subscribe,
    levelFolder.getSnapshot,
    () => 0,
  );
  const { replaceDocument, triggerFitToView } = useEditorActions();
  const { confirmDiscardChanges } = useEditorDocumentGuard();
  const documentSession = useEditorDocumentSession();
  const [folderLevels, setFolderLevels] = useState<string[]>([]);
  const [isNavigating, setIsNavigating] = useState(false);
  const navigatingRef = useRef(false);
  const fileName = documentSession.hasExternalHandle
    ? documentSession.displayName
    : null;
  useEffect(
    function syncLevelFolderFiles() {
      let cancelled = false;

      async function refreshLevels() {
        try {
          const names = (await levelFolder.hasAccess())
            ? await levelFolder.listLevels()
            : [];
          names.sort((a, b) =>
            a.localeCompare(b, undefined, {
              numeric: true,
              sensitivity: "base",
            }),
          );
          if (!cancelled) setFolderLevels(names);
        } catch {
          if (!cancelled) setFolderLevels([]);
        }
      }

      void refreshLevels();
      window.addEventListener("focus", refreshLevels);
      return function cleanupLevelFolderFiles() {
        cancelled = true;
        window.removeEventListener("focus", refreshLevels);
      };
    },
    [levelFolder, folderRevision, fileName],
  );

  const currentIndex = fileName ? folderLevels.indexOf(fileName) : -1;
  const canNavigateFolder = currentIndex >= 0 && folderLevels.length > 1;
  const previousFile = canNavigateFolder
    ? folderLevels[
        (currentIndex - 1 + folderLevels.length) % folderLevels.length
      ]
    : null;
  const nextFile = canNavigateFolder
    ? folderLevels[(currentIndex + 1) % folderLevels.length]
    : null;
  const navigationDisabled =
    isLoading || isNavigating || documentSession.saveState === "saving";

  const navigateToLevel = useCallback(
    async (name: string) => {
      if (store.getState().collaboration) {
        alert("Leave the session before opening another level.");
        return;
      }
      if (navigatingRef.current || navigationDisabled) return;
      navigatingRef.current = true;
      setIsNavigating(true);
      try {
        if (!(await confirmDiscardChanges())) return;
        if (!(await levelFolder.hasAccess())) {
          setFolderLevels([]);
          return;
        }
        const handle = await levelFolder.getLevelFileHandle(name);
        const level = await editorLevelFromFile(await handle.getFile());
        const result = await store.getState().fileSession.open(handle);
        if (!result) return;
        store.getState().actions.getActiveTool()?.clear?.();
        replaceDocument({
          level,
          origin: { kind: "file", label: "File", canOverwrite: true },
          displayName: result.fileName,
          hasExternalHandle: true,
        });
        trackEvent("level_opened");
        entrance.onNavigate();
        triggerFitToView();
      } catch (error) {
        alert(
          `Import failed: ${error instanceof Error ? error.message : error}`,
        );
      } finally {
        navigatingRef.current = false;
        setIsNavigating(false);
      }
    },
    [
      store,
      navigationDisabled,
      confirmDiscardChanges,
      levelFolder,
      replaceDocument,
      entrance,
      triggerFitToView,
    ],
  );

  useEffect(() => {
    if (!canNavigateFolder) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (
        event.defaultPrevented ||
        event.isComposing ||
        event.ctrlKey ||
        event.metaKey ||
        event.altKey ||
        event.shiftKey ||
        isUserTyping(event.target) ||
        isUserTyping() ||
        (event.target instanceof Element &&
          event.target.closest('[role="dialog"], [role="menu"]')) ||
        store.getState().isPlayMode
      )
        return;

      const name =
        event.key === PREVIOUS_LEVEL_SHORTCUT
          ? previousFile
          : event.key === NEXT_LEVEL_SHORTCUT
            ? nextFile
            : null;
      if (!name) return;

      event.preventDefault();
      if (!event.repeat && !navigationDisabled) void navigateToLevel(name);
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [
    canNavigateFolder,
    previousFile,
    nextFile,
    navigationDisabled,
    navigateToLevel,
    store,
  ]);

  if (!fileName) return null;

  return (
    <div
      className={cn(
        "level-file-name pointer-events-auto mx-auto flex w-fit max-w-[20rem] items-center font-mono text-xs tracking-wide text-white/70",
        entrance.isEntering && "level-file-name-entering",
        className,
      )}
      onAnimationEnd={(event) => {
        if (event.animationName !== "level-file-name-flip") return;
        const target = event.target as HTMLElement;
        const isLastPiece = target.classList.contains(
          currentIndex >= 0 ? "level-file-name-next" : "level-file-name-label",
        );
        if (isLastPiece) {
          entrance.onEnd();
        }
      }}
      {...props}
    >
      {currentIndex >= 0 && (
        <Tooltip>
          <TooltipTrigger delay={1000}>
            <IconButton
              type="button"
              size="sm"
              className="level-file-name-piece level-file-name-previous size-7 rounded-none rounded-bl-xs bg-screen/80 shadow-[0_1px_2px_rgb(0_0_0/0.12)] disabled:opacity-100"
              aria-label={
                previousFile
                  ? `Previous level: ${previousFile}`
                  : "Previous level"
              }
              aria-keyshortcuts={PREVIOUS_LEVEL_SHORTCUT}
              disabled={navigationDisabled || !previousFile}
              onClick={() => previousFile && void navigateToLevel(previousFile)}
            >
              <CaretLeftIcon
                aria-hidden
                className={!previousFile ? "opacity-40" : undefined}
              />
            </IconButton>
          </TooltipTrigger>
          <TooltipContent side="left" className="font-mono text-xs">
            {previousFile ?? "No previous level"}
          </TooltipContent>
        </Tooltip>
      )}
      <span
        className={cn(
          "level-file-name-piece level-file-name-label h-7 w-[calc(12ch+1rem)] shrink-0 cursor-text truncate bg-screen/80 px-1 text-center leading-7 shadow-[0_1px_2px_rgb(0_0_0/0.12)] select-text",
          currentIndex < 0 && "rounded-b-xs",
        )}
      >
        {fileName}
      </span>
      {currentIndex >= 0 && (
        <Tooltip>
          <TooltipTrigger delay={1000}>
            <IconButton
              type="button"
              size="sm"
              className="level-file-name-piece level-file-name-next size-7 rounded-none rounded-br-xs bg-screen/80 shadow-[0_1px_2px_rgb(0_0_0/0.12)] disabled:opacity-100"
              aria-label={nextFile ? `Next level: ${nextFile}` : "Next level"}
              aria-keyshortcuts={NEXT_LEVEL_SHORTCUT}
              disabled={navigationDisabled || !nextFile}
              onClick={() => nextFile && void navigateToLevel(nextFile)}
            >
              <CaretRightIcon
                aria-hidden
                className={!nextFile ? "opacity-40" : undefined}
              />
            </IconButton>
          </TooltipTrigger>
          <TooltipContent side="right" className="font-mono text-xs">
            {nextFile ?? "No next level"}
          </TooltipContent>
        </Tooltip>
      )}
    </div>
  );
}

function LevelSaveStateIndicator({
  className,
  ...props
}: React.ComponentPropsWithRef<"span">) {
  const documentSession = useEditorDocumentSession();
  const saveStateLabel =
    documentSession.saveState === "saving"
      ? "Saving..."
      : documentSession.saveState === "error"
        ? "Save failed"
        : documentSession.dirty
          ? "Unsaved"
          : null;

  if (!saveStateLabel) return null;

  return (
    <span
      title={saveStateLabel}
      aria-label={saveStateLabel}
      className={cn(
        "absolute size-2 shrink-0 rounded-full bg-white",
        {
          "bg-red-400": documentSession.saveState === "error",
          "animate-pulse": documentSession.saveState === "saving",
        },

        className,
      )}
      {...props}
    />
  );
}
