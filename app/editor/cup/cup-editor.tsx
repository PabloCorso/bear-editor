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
  MagnifyingGlassIcon,
  ScissorsIcon,
  CursorIcon,
  HandPalmIcon,
  PencilSimpleIcon,
  LineVerticalIcon,
  MinusIcon,
  ColumnsIcon,
  RowsIcon,
} from "@phosphor-icons/react/dist/ssr";
import { useNavigate } from "react-router";
import { useLgrAssets } from "~/components/use-lgr-assets";
import { ErrorPage } from "~/components/error-page";
import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import { Toolbar } from "~/components/ui/toolbar";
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
  EditorProvider,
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
  createPartitionEvent,
  type CupBlock,
  loadAssembly,
  loadCupEvent,
  type CupEvent,
} from "./event";
import { cupEvents, cupInternalLevels, type CupSource } from "./event-definitions";
import { EditorDocumentGuardProvider } from "~/editor/session/document-guard";
import { ElmaOnlineImportDialog } from "~/editor/edit-mode/toolbars/elma-online-import-dialog";
import { createSplitTool, type SplitMode } from "./split-tool";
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

export function CupEditor({ source }: { source: CupSource }) {
  const [initialSource] = useState(source);
  const { lgr } = useLgrAssets();
  const [event, setEvent] = useState<CupEvent>();
  const [editing, setEditing] = useState(source.kind === "current" || source.kind === "online");
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    void loadCupEvent(initialSource, lgr).then(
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
  }, [initialSource, attempt, lgr]);

  if (failed)
    return (
      <ErrorPage
        heading="Couldn’t load level"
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
        Loading level…
      </div>
    );
  return (
    <EditorProvider key={editing ? "split" : "test"} initialToolId={CUP_TOOL_ID} preferencesKey="bear-cup-preferences">
      <EditorDocumentGuardProvider>
        <CupCanvas event={event} editing={editing} onEdit={() => setEditing(true)} onTest={(rectangles) => {
          try {
            setEvent(createPartitionEvent({ id: event.id, title: event.title, kind: event.kind }, event.level, lgr?.isReady() ? lgr : null, rectangles));
            setEditing(false);
          } catch (error) {
            alert(error instanceof Error ? error.message : "Could not split level.");
          }
        }} />
      </EditorDocumentGuardProvider>
    </EditorProvider>
  );
}

function CupCanvas({ event, editing, onEdit, onTest }: { event: CupEvent; editing: boolean; onEdit: () => void; onTest: (rectangles: CupBlock["footprint"][]) => void }) {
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
          level: editing ? event.level : assembleLevel(event, assembly),
          origin: {
            kind: "builtin" as const,
            label: "Bear Cup",
            canOverwrite: false,
          },
          displayName: event.name,
          hasExternalHandle: false,
        },
      },
      tools: [editing ? createSplitTool(event) : createBlockTool(event, assembly)],
    };
  }, [event, editing]);
  const { canvasRef, engineRef, engineReady } = useEditorView({
    initialDocument: initial.document,
    tools: initial.tools,
  });
  const isPlayMode = useEditorIsPlayMode();
  const [confirmReset, setConfirmReset] = useState(false);
  const [onlineImportOpen, setOnlineImportOpen] = useState(false);
  const splitAxis = useEditor(state => state.actions.getToolState<{ axis: 'x' | 'y' }>(CUP_TOOL_ID)?.axis ?? 'x');
  const splitMode = useEditor(state => state.actions.getToolState<{ mode: SplitMode }>(CUP_TOOL_ID)?.mode ?? "vertical");
  const divisions = useEditor(state => state.actions.getToolState<{ divisions: number }>(CUP_TOOL_ID)?.divisions ?? 2);
  const splitCount = useEditor(state => state.actions.getToolState<{ count: number }>(CUP_TOOL_ID)?.count ?? event.blocks.length);
  const getSplitTool = () => store.getState().actions.getTool<InstanceType<ReturnType<typeof createSplitTool>>>(CUP_TOOL_ID);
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
  const navigationLevels = event.kind === "event" ? cupEvents : event.kind === "internal" ? cupInternalLevels : [];
  const eventIndex = navigationLevels.findIndex(({ id }) => id === event.id);
  const previous = eventIndex >= 0 ? navigationLevels[(eventIndex + navigationLevels.length - 1) % navigationLevels.length] : null;
  const next = eventIndex >= 0 ? navigationLevels[(eventIndex + 1) % navigationLevels.length] : null;
  const navigationPath = event.kind === "event" ? "/cup/events" : "/cup/internal";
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
      editing || !engineReady ||
      store.getState().actions.getActiveTool()?.isInteracting?.()
    )
      return;
    try {
      downloadLevel(getLevel(), { deterministic: true });
    } catch (error) {
      alert(error instanceof Error ? error.message : "Failed to save level.");
    }
  }, [editing, engineReady, store, getLevel]);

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
        disabled={editing || !engineReady || saving}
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
              checked={event.kind === "event" && event.id === id}
              closeOnClick
              onClick={() => void navigate(`/cup/events/${id}`)}
            >
              {id}. {title}
            </DropdownMenuCheckboxItem>
          ))}
        </DropdownMenuSubContent>
      </DropdownMenuSub>
      <DropdownMenuSub>
        <DropdownMenuSubTrigger iconBefore={<ListNumbersIcon />}>Internal levels</DropdownMenuSubTrigger>
        <DropdownMenuSubContent className="max-h-[min(20rem,var(--available-height))]">
          {cupInternalLevels.map(({ id, title }) => (
            <DropdownMenuCheckboxItem key={id} checked={event.kind === "internal" && event.id === id} closeOnClick onClick={() => void navigate(`/cup/internal/${id}`)}>
              {id}. {title}
            </DropdownMenuCheckboxItem>
          ))}
        </DropdownMenuSubContent>
      </DropdownMenuSub>
      <DropdownMenuItem iconBefore={<MagnifyingGlassIcon />} onClick={() => setOnlineImportOpen(true)}>Elma Online</DropdownMenuItem>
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
      <ToolButton name={editing ? "Clear splits" : "Reset event"} onClick={() => setConfirmReset(true)}>
        <ArrowCounterClockwiseIcon />
      </ToolButton>
      <Input
        aria-label="Event title and variation"
        title={title}
        value={title}
        readOnly
        className="w-36 min-w-0 px-3 sm:w-48"
      />
      {!editing && <TopologyCheck
        isLoading={!engineReady}
        onClick={() =>
          store.getState().actions.setTopologyInspection({
            activeIssueId: null,
            activeCheckId: null,
            previewIssueId: null,
            showBounds: false,
          })
        }
      />}
    </>
  );
  const play = editing ? (
    <Button size="sm" variant="accent" disabled={!engineReady} onClick={() => { const tool = getSplitTool(); if (tool) onTest(tool.getRectangles()); }}>Test event</Button>
  ) : <>
    {event.kind !== "event" && <ToolButton name="Edit blocks" disabled={!engineReady} onClick={onEdit}><PencilSimpleIcon /></ToolButton>}
    <PlayModeControl disabled={!engineReady} />
  </>;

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
              label={editing ? `${splitCount} ${splitCount === 1 ? "block" : "blocks"}` : event.kind === "internal" ? `Internal ${event.id}` : event.kind === "event" ? `Event ${event.id}` : "Test level"}
              itemName={event.kind === "internal" ? "internal level" : "event"}
              showArrows={!editing && navigationLevels.length > 1}
              previous={previous ? `${previous.id}. ${previous.title}` : null}
              next={next ? `${next.id}. ${next.title}` : null}
              onPrevious={() => previous && void navigate(`${navigationPath}/${previous.id}`)}
              onNext={() => next && void navigate(`${navigationPath}/${next.id}`)}
              labelClassName="w-auto min-w-[12ch] max-w-[50vw] px-2"
            />
            {!editing && topologyOpen && (
              <div className="absolute inset-x-0 top-full mt-2 flex justify-center">
                <Suspense fallback={null}>
                  <TopologyResultPanel readOnly />
                </Suspense>
              </div>
            )}
          </div>
          {editing && (
            <div className="flex self-start items-start gap-2">
              <Toolbar orientation="vertical" className="pointer-events-auto" aria-label="Block tools">
                {([
                  ["select", "Select / move boundaries", CursorIcon],
                  ["hand", "Hand tool", HandPalmIcon],
                  ["free", "Free split", ScissorsIcon],
                  ["vertical", "Vertical split", ColumnsIcon],
                  ["horizontal", "Horizontal split", RowsIcon],
                ] as const).map(([mode, name, Icon]) => (
                  <ToolButton
                    key={mode}
                    name={name}
                    tooltipSide="right"
                    variant={splitMode === mode ? "accent" : "default"}
                    aria-pressed={splitMode === mode}
                    disabled={!engineReady}
                    onClick={() => getSplitTool()?.setMode(mode)}
                  >
                    <Icon />
                  </ToolButton>
                ))}
              </Toolbar>
              {splitMode === "free" && (
                <Toolbar orientation="vertical" className="pointer-events-auto" aria-label="Split direction">
                  <ToolButton name="Vertical" variant={splitAxis === "x" ? "accent" : "default"} aria-pressed={splitAxis === "x"} onClick={() => getSplitTool()?.setAxis("x")}><LineVerticalIcon /></ToolButton>
                  <ToolButton name="Horizontal" variant={splitAxis === "y" ? "accent" : "default"} aria-pressed={splitAxis === "y"} onClick={() => getSplitTool()?.setAxis("y")}><MinusIcon /></ToolButton>
                </Toolbar>
              )}
              {(splitMode === "vertical" || splitMode === "horizontal") && (
                <Toolbar orientation="vertical" className="pointer-events-auto gap-0" aria-label="Number of blocks">
                  {[2, 3, 4, 5, 6].map(count => (
                    <Button key={count} size="sm" iconOnly variant={divisions === count ? "accent" : "default"} aria-label={`Split into ${count} blocks`} aria-pressed={divisions === count} onClick={() => getSplitTool()?.setDivisions(count)}>{count}</Button>
                  ))}
                </Toolbar>
              )}
            </div>
          )}
          <CanvasToolbar
            className="self-end"
            engineRef={engineRef}
            history={{
              canUndo,
              canRedo,
              undo: () => editing ? getSplitTool()?.undo() : getBlockTool()?.undo(),
              redo: () => editing ? getSplitTool()?.redo() : getBlockTool()?.redo(),
            }}
            canvasOptions={<FitToViewButton disabled={!engineReady} />}
            shortcutGroups={[
              ...(editing ? [{ title: "Blocks", items: [{ shortcut: `${modifier} + Z`, label: "Undo" }, { shortcut: `${modifier} + Y / ${modifier} + Shift + Z`, label: "Redo" }, { shortcut: "Esc", label: "Cancel boundary move" }] }] : [{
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
              }]),
              {
                title: "Canvas",
                items: [
                  { shortcut: FIT_TO_VIEW_SHORTCUT, label: "Fit to view" },
                  { shortcut: ["+", "-"], label: "Zoom in / out" },
                  { shortcut: ["←", "↑", "→", "↓"], label: "Pan canvas" },
                ],
              },
              ...(!editing ? [{
                title: "Level",
                items: [
                  { shortcut: "Enter", label: "Play mode" },
                  { shortcut: "Esc", label: "Stop play mode" },
                  { shortcut: `${modifier} + S`, label: "Download level" },
                  { shortcut: "?", label: "Shortcuts" },
                ],
              }] : []),
            ]}
          />
        </div>
      )}
      {onlineImportOpen && <ElmaOnlineImportDialog onClose={() => setOnlineImportOpen(false)} onImport={async (id) => { void navigate(`/cup/level/${id}`); return true; }} />}
      <Dialog open={confirmReset} onOpenChange={setConfirmReset}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>{editing ? 'Clear splits?' : 'Reset event?'}</DialogTitle>
          </DialogHeader>
          <DialogBody>
            <DialogDescription>
              {editing ? 'Replace all splits with one block.' : 'Reset all blocks to their initial positions.'}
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
                if (editing) getSplitTool()?.reset(); else getBlockTool()?.reset();
                engineRef.current?.fitToView();
              }}
            >
              {editing ? 'Clear splits' : 'Reset'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}


