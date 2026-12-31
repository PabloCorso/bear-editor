import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useState,
} from "react";
import {
  ArrowCounterClockwiseIcon,
  ArrowLeftIcon,
  FileArrowDownIcon,
} from "@phosphor-icons/react/dist/ssr";
import { useNavigate } from "react-router";
import { useLgrAssets } from "~/components/use-lgr-assets";
import { ErrorPage } from "~/components/error-page";
import { Button } from "~/components/ui/button";
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "~/components/ui/dialog";
import {
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuCheckboxItem,
} from "~/components/ui/dropdown-menu";
import { MainMenu } from "~/editor/edit-mode/toolbars/main-menu";
import { HeaderToolbarLayout } from "~/editor/edit-mode/toolbars/header-toolbar-layout";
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
import { defaultLevelVisibility } from "~/editor/level-visibility";
import { isUserTyping } from "~/editor/helpers/event-handler";
import {
  assembleLevel,
  loadAssembly,
  loadCupEvent,
  type CupEvent,
} from "./event";
import { cupEvents } from "./event-definitions";
import { CUP_TOOL_ID, createBlockTool } from "./block-tool";
import {
  CanvasToolbar,
  FitToViewButton,
} from "~/editor/edit-mode/toolbars/canvas-toolbar";

const PlayModeOverlay = lazy(() =>
  import("~/editor/play-mode/play-mode-overlay").then((module) => ({
    default: module.PlayModeOverlay,
  })),
);

export function CupEditor({ eventId }: { eventId: number }) {
  const { lgr } = useLgrAssets();
  const [event, setEvent] = useState<CupEvent>();
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    void loadCupEvent(eventId, lgr).then(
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
  }, [eventId, attempt, lgr]);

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
  const navigate = useNavigate();
  useEffect(() => {
    store.getState().actions.setLevelVisibility({
      ...defaultLevelVisibility,
      showGroundBounds: false,
      showGrassBounds: false,
      showObjectBounds: false,
      showPictureBounds: false,
      showTextureBounds: false,
    });
  }, [store]);
  const initial = useMemo(() => {
    const assembly = loadAssembly(event);
    return {
      document: {
        status: "done" as const,
        document: {
          level: assembleLevel(event, assembly),
          origin: {
            kind: "builtin" as const,
            label: "Bear Cup",
            canOverwrite: false,
          },
          displayName: event.name,
          hasExternalHandle: false,
        },
      },
      tools: [createBlockTool(event, assembly)],
    };
  }, [event]);
  const { canvasRef, engineRef, engineReady } = useEditorView({
    initialDocument: initial.document,
    tools: initial.tools,
  });
  const isPlayMode = useEditorIsPlayMode();
  const [confirmReset, setConfirmReset] = useState(false);
  const modifier = useModifier();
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
            <div className="absolute inset-0 flex items-center justify-center bg-black/20 text-sm text-white">
              Starting play mode
            </div>
          }
        >
          <PlayModeOverlay engineRef={engineRef} />
        </Suspense>
      ) : (
        <div className="pointer-events-none absolute inset-4 z-10 flex flex-col justify-between gap-2">
          <div className="relative z-10">
            <HeaderToolbarLayout
              left={
                <MainMenu>
                  <DropdownMenuItem
                    iconBefore={<FileArrowDownIcon />}
                    shortcut={`${modifier} + S`}
                    disabled={!engineReady || saving}
                    onClick={exportLevel}
                  >
                    Download level
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    iconBefore={<ArrowCounterClockwiseIcon />}
                    onClick={() => setConfirmReset(true)}
                  >
                    Reset event
                  </DropdownMenuItem>
                  <DropdownMenuSub>
                    <DropdownMenuSubTrigger>Events</DropdownMenuSubTrigger>
                    <DropdownMenuSubContent>
                      {cupEvents.map(({ id, title }) => (
                        <DropdownMenuCheckboxItem
                          key={id}
                          checked={event.id === id}
                          closeOnClick
                          onClick={() => void navigate(`/cup/events/${id}`)}
                        >
                          {id}. {title}
                        </DropdownMenuCheckboxItem>
                      ))}
                    </DropdownMenuSubContent>
                  </DropdownMenuSub>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem
                    iconBefore={<ArrowLeftIcon />}
                    onClick={() => void navigate("/")}
                  >
                    Back to Bear Editor
                  </DropdownMenuItem>
                </MainMenu>
              }
              right={<PlayModeControl disabled={!engineReady} />}
            />
          </div>
          <CanvasToolbar
            className="self-end"
            engineRef={engineRef}
            history={{
              canUndo,
              canRedo,
              undo: () => getBlockTool()?.undo(),
              redo: () => getBlockTool()?.redo(),
            }}
            canvasOptions={<FitToViewButton disabled={!engineReady} />}
            shortcutGroups={[
              {
                title: "Blocks",
                items: [
                  { shortcut: "Double-click", label: "Select connected group" },
                  {
                    shortcut: `${modifier} + Drag`,
                    label: "Move connected group",
                  },
                  {
                    shortcut: "Shift + Click",
                    label: "Toggle block in selection",
                  },
                  { shortcut: `${modifier} + Z`, label: "Undo" },
                  {
                    shortcut: `${modifier} + Y / ${modifier} + Shift + Z`,
                    label: "Redo",
                  },
                  { shortcut: "Esc", label: "Cancel move / Clear selection" },
                ],
              },
              {
                title: "Canvas",
                items: [
                  { shortcut: FIT_TO_VIEW_SHORTCUT, label: "Fit to view" },
                  { shortcut: ["+", "-"], label: "Zoom in / out" },
                  { shortcut: ["←", "↑", "→", "↓"], label: "Pan canvas" },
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
        </div>
      )}
      <Dialog open={confirmReset} onOpenChange={setConfirmReset}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>Reset event?</DialogTitle>
          </DialogHeader>
          <DialogBody>
            <DialogDescription>
              Reset all blocks to their initial positions.
            </DialogDescription>
          </DialogBody>
          <DialogFooter>
            <Button
              type="button"
              size="sm"
              onClick={() => setConfirmReset(false)}
            >
              Cancel
            </Button>
            <Button
              type="button"
              size="sm"
              variant="accent"
              onClick={() => {
                setConfirmReset(false);
                getBlockTool()?.reset();
                engineRef.current?.fitToView();
              }}
            >
              Reset
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
