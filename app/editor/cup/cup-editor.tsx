import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useState,
} from "react";
import {
  FileArrowDownIcon,
  ArrowArcLeftIcon,
  ArrowArcRightIcon,
  KeyboardIcon,
  CornersOutIcon,
} from "@phosphor-icons/react/dist/ssr";
import { CupNavigation } from "~/components/cup-navigation";
import { ErrorPage } from "~/components/error-page";
import { ToolButton } from "~/components/tool-button";
import { Toolbar } from "~/components/ui/toolbar";
import { PlayModeControl } from "~/editor/edit-mode/toolbars/play-mode-control";
import { FIT_TO_VIEW_SHORTCUT } from "~/editor/edit-mode/toolbars/keyboard-shortcuts";
import { EditorView, useEditorView } from "~/editor/edit-mode/editor-view";
import {
  useEditor,
  useEditorStore,
  useEditorIsPlayMode,
} from "~/editor/use-editor-store";
import { downloadLevel } from "~/editor/helpers/download-level";
import { elmaLevelFromEditorState } from "~/editor/helpers/level-parser";
import { useModifier } from "~/utils/misc";
import { isUserTyping } from "~/editor/helpers/event-handler";
import {
  assembleLevel,
  loadAssembly,
  loadCupEvent,
  type CupEvent,
} from "./event";
import { CUP_TOOL_ID, createBlockTool } from "./block-tool";
import { ShortcutReferenceDialog } from "~/editor/edit-mode/toolbars/keyboard-shortcuts-dialog";

const PlayModeOverlay = lazy(() =>
  import("~/editor/play-mode/play-mode-overlay").then((module) => ({
    default: module.PlayModeOverlay,
  })),
);

export function CupEditor({ eventId }: { eventId: number }) {
  const [event, setEvent] = useState<CupEvent>();
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    void loadCupEvent(eventId).then(
      (event) => {
        if (!cancelled) setEvent(event);
      },
      (error) => {
        console.error(error);
        if (!cancelled) setFailed(true);
      },
    );
    return () => {
      cancelled = true;
    };
  }, [eventId, attempt]);

  if (failed)
    return (
      <ErrorPage
        heading="Couldn’t load event"
        openEditor
        onRetry={() => {
          setFailed(false);
          setAttempt((value) => value + 1);
        }}
      />
    );
  if (!event)
    return (
      <div className="flex flex-1 items-center justify-center text-sm">
        Warming up…
      </div>
    );
  return <CupCanvas event={event} />;
}

function CupCanvas({ event }: { event: CupEvent }) {
  const store = useEditorStore();
  useEffect(() => {
    store.getState().actions.resetLevelVisibility();
  }, [store]);
  const initial = useMemo(() => {
    const positions = loadAssembly(event);
    return {
      document: {
        status: "done" as const,
        document: {
          level: assembleLevel(event, positions),
          origin: {
            kind: "builtin" as const,
            label: "Bear Cup",
            canOverwrite: false,
          },
          displayName: event.name,
          hasExternalHandle: false,
        },
      },
      tools: [createBlockTool(event, positions)],
    };
  }, [event]);
  const { canvasRef, engineRef, engineReady } = useEditorView({
    initialDocument: initial.document,
    tools: initial.tools,
  });
  const isPlayMode = useEditorIsPlayMode();
  const modifier = useModifier();
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const canUndo = useEditor((state) =>
    Boolean(
      state.actions.getToolState<{ canUndo: boolean }>(CUP_TOOL_ID)?.canUndo,
    ),
  );
  const canRedo = useEditor((state) =>
    Boolean(
      state.actions.getToolState<{ canRedo: boolean }>(CUP_TOOL_ID)?.canRedo,
    ),
  );
  const getBlockTool = () =>
    store
      .getState()
      .actions.getTool<
        InstanceType<ReturnType<typeof createBlockTool>>
      >(CUP_TOOL_ID);
  const saving = useEditor(
    (state) => state.documentSession.saveState === "saving",
  );

  const exportLevel = useCallback(() => {
    if (
      !engineReady ||
      store.getState().actions.getActiveTool()?.isInteracting?.()
    )
      return;
    try {
      downloadLevel(elmaLevelFromEditorState(store.getState()));
    } catch (error) {
      alert(error instanceof Error ? error.message : "Failed to save level.");
    }
  }, [engineReady, store]);

  useEffect(() => {
    function handle(event: KeyboardEvent) {
      if (
        event.defaultPrevented ||
        event.isComposing ||
        isUserTyping(event.target) ||
        isUserTyping() ||
        store.getState().isPlayMode
      )
        return;
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "s") {
        event.preventDefault();
        exportLevel();
      } else if (event.key === "?") {
        event.preventDefault();
        setShortcutsOpen(true);
      }
    }
    window.addEventListener("keydown", handle);
    return () => window.removeEventListener("keydown", handle);
  }, [store, exportLevel]);

  return (
    <div className="relative min-w-0 flex-1">
      <EditorView ref={canvasRef} />
      {isPlayMode ? (
        <Suspense
          fallback={
            <div className="absolute inset-0 flex items-center justify-center bg-black/20 text-sm">
              Starting play mode
            </div>
          }
        >
          <PlayModeOverlay engineRef={engineRef} />
        </Suspense>
      ) : (
        <div className="pointer-events-none absolute inset-4 z-10 flex flex-wrap content-start items-start justify-between gap-2">
          <Toolbar className="pointer-events-auto shrink-0 gap-1">
            <CupNavigation returnToEditor />
            <ToolButton
              name="Download level"
              shortcut={`${modifier} + S`}
              disabled={!engineReady || saving}
              onClick={exportLevel}
            >
              <FileArrowDownIcon />
            </ToolButton>
            <ToolButton
              name="Fit to view"
              shortcut={FIT_TO_VIEW_SHORTCUT}
              disabled={!engineReady}
              onClick={() => engineRef.current?.fitToView()}
            >
              <CornersOutIcon />
            </ToolButton>
            <ToolButton
              name="Shortcuts"
              shortcut="?"
              onClick={() => setShortcutsOpen(true)}
            >
              <KeyboardIcon />
            </ToolButton>
          </Toolbar>
          <Toolbar className="pointer-events-auto order-last gap-1 sm:order-none">
            <ToolButton
              name="Undo"
              shortcut={`${modifier} + Z`}
              disabled={!canUndo}
              onClick={() => getBlockTool()?.undo()}
            >
              <ArrowArcLeftIcon />
            </ToolButton>
            <ToolButton
              name="Redo"
              shortcut={`${modifier} + Shift + Z`}
              disabled={!canRedo}
              onClick={() => getBlockTool()?.redo()}
            >
              <ArrowArcRightIcon />
            </ToolButton>
          </Toolbar>
          <Toolbar className="pointer-events-auto min-w-0 gap-2">
            <span className="min-w-0 truncate px-1 text-sm font-medium sm:px-3">
              Event {event.id} · {event.title}
            </span>
            <PlayModeControl disabled={!engineReady} />
          </Toolbar>
        </div>
      )}
      {shortcutsOpen && (
        <ShortcutReferenceDialog
          open={shortcutsOpen}
          onOpenChange={setShortcutsOpen}
          shortcutGroups={[
            {
              title: "Blocks",
              items: [
                { shortcut: `${modifier} + Z`, label: "Undo" },
                { shortcut: `${modifier} + Shift + Z`, label: "Redo" },
                { shortcut: "Esc", label: "Cancel move" },
              ],
            },
            {
              title: "Canvas",
              items: [
                { shortcut: FIT_TO_VIEW_SHORTCUT, label: "Fit to view" },
                { shortcut: ["+", "-"], label: "Zoom in / out" },
                { shortcut: ["↑", "↓", "←", "→"], label: "Pan canvas" },
              ],
            },
            {
              title: "Level",
              items: [
                { shortcut: "Enter", label: "Play mode" },
                { shortcut: "Esc", label: "Stop play mode" },
                { shortcut: `${modifier} + S`, label: "Download level" },
                { shortcut: "?", label: "Shortcuts" },
              ],
            },
          ]}
        />
      )}
    </div>
  );
}
