import {
  createContext,
  lazy,
  Suspense,
  useContext,
  useEffect,
  useId,
  useState,
} from "react";
import type { RefObject, ReactNode } from "react";
import { Popover, PopoverTrigger } from "~/components/ui/popover";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "~/components/ui/tooltip";
import { useEditor, useEditorIsPlayMode } from "../use-editor-store";
import { ToolbarButton, ToolbarSeparator } from "~/components/ui/toolbar";
import { RoomIcon } from "./room-icon";
import { RoomStatusDot, roomStatusLabels } from "./room-status";

const LazyRoomPanel = lazy(() => import("./room-panel"));
const ControlsContext = createContext(false);

function visibleShareTrigger() {
  return Array.from(
    document.querySelectorAll<HTMLElement>("[data-room-trigger]"),
  ).find((trigger) => trigger.getClientRects().length > 0);
}

function roomToolbarAnchor() {
  return visibleShareTrigger()?.closest('[role="toolbar"]') ?? null;
}

export function CollaborationControls({
  children,
  canvasRef,
  ready: editorReady,
}: {
  children: ReactNode;
  canvasRef: RefObject<HTMLCanvasElement | null>;
  ready: boolean;
}) {
  const ready = editorReady && import.meta.env.VITE_BEAR_DESKTOP !== "1";
  const isPlayMode = useEditorIsPlayMode();
  const [previousPlayMode, setPreviousPlayMode] = useState(isPlayMode);
  const [mounted, setMounted] = useState(false);
  const [open, setOpen] = useState(false);
  const [triggerId, setTriggerId] = useState<string | null>(null);
  if (previousPlayMode !== isPlayMode) {
    setPreviousPlayMode(isPlayMode);
    setOpen(false);
    setTriggerId(null);
  }
  const changeOpen = (
    nextOpen: boolean,
    trigger: Element | undefined = visibleShareTrigger(),
  ) => {
    if (nextOpen) {
      setMounted(true);
      setTriggerId(trigger?.id ?? null);
    }
    setOpen(nextOpen);
  };
  useEffect(() => {
    if (!ready) return;
    const openInvitation = () => {
      const invited =
        location.pathname.startsWith("/room/") ||
        new URLSearchParams(location.hash.slice(1)).has("room");
      if (invited) {
        setMounted(true);
        setTriggerId(visibleShareTrigger()?.id ?? null);
        setOpen(true);
      }
    };
    openInvitation();
    window.addEventListener("hashchange", openInvitation);
    return () => window.removeEventListener("hashchange", openInvitation);
  }, [ready]);
  return (
    <ControlsContext.Provider value={ready}>
      <Popover
        open={open}
        triggerId={triggerId}
        onOpenChange={(nextOpen, details) =>
          changeOpen(nextOpen, details.trigger)
        }
      >
        {children}
        {mounted && ready && (
          <Suspense fallback={null}>
            <LazyRoomPanel
              open={open}
              onOpenChange={changeOpen}
              canvasRef={canvasRef}
              anchor={roomToolbarAnchor}
            />
          </Suspense>
        )}
      </Popover>
    </ControlsContext.Provider>
  );
}

export function ShareButton({ separator = false }: { separator?: boolean }) {
  const ready = useContext(ControlsContext);
  const id = useId();
  const room = useEditor((state) => state.collaboration);
  if (!ready) return null;
  const label = room ? `Room (${room.participants.length + 1})` : "Collaborate";
  const statusLabel = room ? roomStatusLabels[room.status] : undefined;
  return (
    <>
      <Tooltip>
        <PopoverTrigger id={id}>
          <TooltipTrigger>
            <ToolbarButton
              data-room-trigger=""
              aria-label={
                statusLabel ? `${label} (Beta), ${statusLabel}` : `${label} (Beta)`
              }
              className="relative"
            >
              <span className="block">
                <RoomIcon className="relative z-10 size-full" />
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute right-0.5 bottom-1 z-0 text-[9px] leading-none font-semibold tracking-tight text-secondary [text-shadow:0_1px_2px_#000,0_0_2px_#000]"
                >
                  Beta
                </span>
                {room && (
                  <RoomStatusDot
                    status={room.status}
                    className="absolute top-1.5 right-1.5 z-20 size-1.5"
                  />
                )}
              </span>
            </ToolbarButton>
          </TooltipTrigger>
        </PopoverTrigger>
        <TooltipContent>
          <div>{label}</div>
          {statusLabel && (
            <div className="text-xs text-secondary">{statusLabel}</div>
          )}
        </TooltipContent>
      </Tooltip>
      {separator && <ToolbarSeparator />}
    </>
  );
}
