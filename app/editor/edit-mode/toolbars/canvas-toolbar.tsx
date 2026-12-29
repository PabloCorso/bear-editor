import { CanvasOptionsMenu } from "./canvas-options-menu";
import type { ShapeToolState } from "../tools/shape-tool";
import {
  useEditor,
  useEditorCanRedo,
  useEditorCanUndo,
  useEditorHistory,
  useEditorToolState,
} from "~/editor/use-editor-store";
import { Toolbar, type ToolbarProps } from "~/components/ui/toolbar";
import {
  ArrowArcLeftIcon,
  ArrowArcRightIcon,
  ChatsCircleIcon,
  ClockCounterClockwiseIcon,
  ArrowUpRightIcon,
  MinusIcon,
  PlusIcon,
  QuestionIcon,
  KeyboardIcon,
} from "@phosphor-icons/react/dist/ssr";
import type { EditorEngine } from "~/editor/edit-mode/engine/editor-engine";
import { ToolButton, type ToolButtonProps } from "~/components/tool-button";
import { cn, useModifier } from "~/utils/misc";
import type { VertexToolState } from "~/editor/edit-mode/tools/vertex-tool";
import { lazy, Suspense, useEffect, useState } from "react";
import { ToolbarButton } from "~/components/ui/toolbar";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "~/components/ui/dropdown-menu";
const KeyboardShortcutsDialog = lazy(() =>
  import("./keyboard-shortcuts-dialog").then((module) => ({
    default: module.KeyboardShortcutsDialog,
  })),
);
import { isUserTyping } from "~/editor/helpers/event-handler";
import { OPEN_KEYBOARD_SHORTCUTS_SHORTCUT } from "./keyboard-shortcuts";

type HistoryControls = {
  undo: () => void;
  redo: () => void;
  canUndo: boolean;
  canRedo: boolean;
};
type CanvasToolbarProps = ToolbarProps & {
  historyControls?: HistoryControls;
  engineRef: React.RefObject<EditorEngine | null>;
};

export function CanvasToolbar({
  className,
  engineRef,
  historyControls,
  ...props
}: CanvasToolbarProps) {
  const activeToolId = useEditor((state) => state.activeToolId);
  const vertex = useEditorToolState<VertexToolState>("vertex");
  const shape = useEditorToolState<ShapeToolState>("shape");
  const usesSizeShortcuts =
    (activeToolId === "shape" &&
      !shape?.capturing &&
      ["ellipse", "star"].includes(shape?.shapeId ?? "ellipse")) ||
    (activeToolId === "vertex" &&
      (vertex?.variant === "autoGrass" ||
        vertex?.variant === "pipe" ||
        vertex?.variant === "cutConnect" ||
        vertex?.variant === "draw" ||
        vertex?.variant === "brush" ||
        vertex?.previewAutoGrassAll));
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [shortcutsRequested, setShortcutsRequested] = useState(false);
  if (shortcutsOpen && !shortcutsRequested) setShortcutsRequested(true);

  useEffect(function handleKeyboardShortcutsListener() {
    const controller = new AbortController();

    window.addEventListener(
      "keydown",
      (event: KeyboardEvent) => {
        if (event.key !== OPEN_KEYBOARD_SHORTCUTS_SHORTCUT) return;
        if (isUserTyping()) return;

        event.preventDefault();
        setShortcutsOpen(true);
      },
      { signal: controller.signal },
    );

    return function cleanupKeyboardShortcutsListener() {
      controller.abort();
    };
  }, []);

  return (
    <>
      <div
        className={cn(
          "flex max-w-full items-center gap-2 overflow-x-auto",
          className,
        )}
        {...props}
      >
        <Toolbar className="pointer-events-auto shrink-0 gap-1 sm:gap-2">
          <UndoToolButton historyControls={historyControls} />
          <RedoToolButton historyControls={historyControls} />
        </Toolbar>
        <Toolbar className="pointer-events-auto shrink-0 gap-1 sm:gap-2">
          <ToolButton
            name="Zoom out"
            shortcut={usesSizeShortcuts ? undefined : "-"}
            onClick={() => engineRef.current?.zoomOut()}
          >
            <MinusIcon />
          </ToolButton>
          <ToolButton
            name="Zoom in"
            shortcut={usesSizeShortcuts ? undefined : "+"}
            onClick={() => engineRef.current?.zoomIn()}
          >
            <PlusIcon />
          </ToolButton>
          <CanvasOptionsMenu />
          <CanvasHelpMenu onOpenShortcuts={() => setShortcutsOpen(true)} />
        </Toolbar>
      </div>

      {(shortcutsRequested || shortcutsOpen) && (
        <Suspense fallback={null}>
          <KeyboardShortcutsDialog
            open={shortcutsOpen}
            onOpenChange={setShortcutsOpen}
          />
        </Suspense>
      )}
    </>
  );
}

function CanvasHelpMenu({ onOpenShortcuts }: { onOpenShortcuts: () => void }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger>
        <ToolbarButton aria-label="Help">
          <QuestionIcon />
        </ToolbarButton>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" side="top">
        <DropdownMenuItem
          iconBefore={<KeyboardIcon />}
          shortcut={OPEN_KEYBOARD_SHORTCUTS_SHORTCUT}
          onClick={onOpenShortcuts}
        >
          Keyboard shortcuts
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem
          iconBefore={<ClockCounterClockwiseIcon />}
          shortcut={<ArrowUpRightIcon aria-hidden className="size-3" />}
          render={
            <a
              href="https://github.com/PabloCorso/bear-editor/blob/main/CHANGELOG.md"
              target="_blank"
              rel="noreferrer"
            />
          }
        >
          Latest updates
        </DropdownMenuItem>
        <DropdownMenuItem
          iconBefore={<ChatsCircleIcon />}
          shortcut={<ArrowUpRightIcon aria-hidden className="size-3" />}
          render={
            <a
              href="https://discord.com/channels/207629806513160192/531257164451414018"
              target="_blank"
              rel="noreferrer"
            />
          }
        >
          Help & feedback
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function UndoToolButton({
  historyControls,
  ...props
}: ToolButtonProps & { historyControls?: HistoryControls }) {
  const { undo } = useEditorHistory();
  const canUndo = useEditorCanUndo();
  const modifier = useModifier();
  return (
    <ToolButton
      id="undo"
      name="Undo"
      shortcut={`${modifier} + Z`}
      onClick={historyControls?.undo ?? undo}
      disabled={!(historyControls?.canUndo ?? canUndo)}
      {...props}
    >
      <ArrowArcLeftIcon />
    </ToolButton>
  );
}

function RedoToolButton({
  historyControls,
  ...props
}: ToolButtonProps & { historyControls?: HistoryControls }) {
  const { redo } = useEditorHistory();
  const canRedo = useEditorCanRedo();
  const modifier = useModifier();
  return (
    <ToolButton
      id="redo"
      name="Redo"
      shortcut={`${modifier} + Y`}
      onClick={historyControls?.redo ?? redo}
      disabled={!(historyControls?.canRedo ?? canRedo)}
      {...props}
    >
      <ArrowArcRightIcon />
    </ToolButton>
  );
}
