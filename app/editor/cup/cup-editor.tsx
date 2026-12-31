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
  ListNumbersIcon,
} from "@phosphor-icons/react/dist/ssr";
import { useNavigate } from "react-router";
import { useLgrAssets } from "~/components/use-lgr-assets";
import { ErrorPage } from "~/components/error-page";
import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import { ToolButton } from "~/components/tool-button";
import { LevelNavigation } from "~/editor/edit-mode/toolbars/level-navigation";
import { TopologyCheck } from "~/editor/edit-mode/toolbars/topology-check-button";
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
import { downloadLevel, prepareLevelForDownload } from "~/editor/helpers/download-level";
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

const TopologyResultPanel = lazy(() =>
  import("~/editor/edit-mode/toolbars/topology-check").then((module) => ({
    default: module.TopologyResultPanel,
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
  const variation = useEditor((state) =>
    state.actions.getToolState<{ variation?: string }>(CUP_TOOL_ID)?.variation,
  );
  const title = `${event.title}${variation ? ` - #${variation}` : ""}`;
  const topologyOpen = useEditor((state) => state.topologyInspection !== null);
  const eventIndex = cupEvents.findIndex(({ id }) => id === event.id);
  const previous = cupEvents[(eventIndex + cupEvents.length - 1) % cupEvents.length];
  const next = cupEvents[(eventIndex + 1) % cupEvents.length];
  const getLevel = useCallback(() => {
    const tool = store.getState().actions.getTool<
      InstanceType<ReturnType<typeof createBlockTool>>
    >(CUP_TOOL_ID);
    if (!tool) throw new Error("Event is not ready.");
    return prepareLevelForDownload(elmaLevelFromEditorState(tool.getPlayableLevel()), true);
  }, [store]);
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
      downloadLevel(getLevel(), { deterministic: true });
    } catch (error) {
      alert(error instanceof Error ? error.message : "Failed to save level.");
    }
  }, [engineReady, store, getLevel]);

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

  const menu = (
    <MainMenu>
      <DropdownMenuItem
        iconBefore={<FileArrowDownIcon />}
        shortcut={`${modifier} + S`}
        disabled={!engineReady || saving}
        onClick={exportLevel}
      >
        Download level
      </DropdownMenuItem>
      <DropdownMenuSub>
        <DropdownMenuSubTrigger iconBefore={<ListNumbersIcon />}>
          Events
        </DropdownMenuSubTrigger>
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
  );
  const center = (
    <>
      <ToolButton name="Reset event" onClick={() => setConfirmReset(true)}>
        <ArrowCounterClockwiseIcon />
      </ToolButton>
      <Input
        aria-label="Event title and variation"
        title={title}
        value={title}
        readOnly
        className="w-36 min-w-0 px-3 sm:w-48"
      />
      <TopologyCheck
        isLoading={!engineReady}
        onClick={() =>
          store.getState().actions.setTopologyInspection({
            activeIssueId: null,
            activeCheckId: null,
            previewIssueId: null,
            showBounds: false,
          })
        }
      />
    </>
  );
  const play = <PlayModeControl disabled={!engineReady} />;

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
          <PlayModeOverlay engineRef={engineRef} getLevel={getLevel} />
        </Suspense>
      ) : (
        <div className="pointer-events-none absolute inset-4 z-10 flex flex-col justify-between gap-2">
          <div className="relative z-10">
            <HeaderToolbarLayout
              left={menu}
              center={center}
              right={play}
              mobile={<>{menu}{center}{play}</>}
            />
            <LevelNavigation
              label={`Event ${event.id}`}
              itemName="event"
              previous={previous ? `${previous.id}. ${previous.title}` : null}
              next={next ? `${next.id}. ${next.title}` : null}
              onPrevious={() => previous && void navigate(`/cup/events/${previous.id}`)}
              onNext={() => next && void navigate(`/cup/events/${next.id}`)}
              labelClassName="w-auto min-w-[12ch] max-w-[50vw] px-2"
            />
            {topologyOpen && (
              <div className="absolute inset-x-0 top-full mt-2 flex justify-center">
                <Suspense fallback={null}>
                  <TopologyResultPanel readOnly />
                </Suspense>
              </div>
            )}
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
