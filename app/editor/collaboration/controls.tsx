import {
  createContext,
  lazy,
  Suspense,
  useCallback,
  useContext,
  useEffect,
  useId,
  useRef,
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
import type { RoomSession } from "./session";

const LazyRoomPanel = lazy(() => import("./room-panel"));
const ControlsContext = createContext(false);
const RoomSessionContext = createContext<RefObject<RoomSession | null> | null>(
  null,
);

export function useRoomSession() {
  return useContext(RoomSessionContext);
}

function visibleRoomTrigger() {
  return Array.from(
    document.querySelectorAll<HTMLElement>("[data-room-trigger]"),
  ).find((trigger) => trigger.getClientRects().length > 0);
}

function roomToolbarAnchor() {
  return visibleRoomTrigger()?.closest('[role="toolbar"]') ?? null;
}

export function CollaborationControls({
  children,
  canvasRef,
  ready: editorReady,
}: {
  children: (connecting: boolean) => ReactNode;
  canvasRef: RefObject<HTMLCanvasElement | null>;
  ready: boolean;
}) {
  const ready = editorReady && import.meta.env.VITE_BEAR_DESKTOP !== "1";
  const sessionRef = useRef<RoomSession | null>(null);
  const isPlayMode = useEditorIsPlayMode();
  const [previousPlayMode, setPreviousPlayMode] = useState(isPlayMode);
  const [mounted, setMounted] = useState(false);
  const [connectionPending, setConnectionPending] = useState(false);
  const room = useEditor((state) => state.collaboration);
  const connecting = connectionPending ||
    (room != null && !room.initialized &&
      (room.status === "connecting" || room.status === "reconnecting"));
  const [open, setOpen] = useState(false);
  const [triggerId, setTriggerId] = useState<string | null>(null);
  if (previousPlayMode !== isPlayMode) {
    setPreviousPlayMode(isPlayMode);
    setOpen(false);
    setTriggerId(null);
  }
  const changeOpen = useCallback(
    (
      nextOpen: boolean,
      trigger: Element | undefined = visibleRoomTrigger(),
    ) => {
      if (nextOpen) {
        setMounted(true);
        setTriggerId(trigger?.id ?? null);
      }
      setOpen(nextOpen);
    },
    [],
  );
  useEffect(() => {
    if (import.meta.env.VITE_BEAR_DESKTOP === "1") return;
    const loadInvitation = () => {
      const invited =
        /^\/room\/[^/]+\/?$/.test(location.pathname) ||
        new URLSearchParams(location.hash.slice(1)).has("room");
      if (invited && !sessionRef.current) {
        setConnectionPending(true);
        setMounted(true);
      }
    };
    loadInvitation();
    window.addEventListener("hashchange", loadInvitation);
    return () => window.removeEventListener("hashchange", loadInvitation);
  }, []);
  return (
    <ControlsContext.Provider value={ready}>
      <RoomSessionContext.Provider value={sessionRef}>
        <Popover
          open={open}
          triggerId={triggerId}
          onOpenChange={(nextOpen, details) =>
            changeOpen(nextOpen, details.trigger)
          }
        >
          {children(connecting)}
          {mounted && ready && (
            <Suspense fallback={null}>
              <LazyRoomPanel
                open={open}
                onOpenChange={changeOpen}
                canvasRef={canvasRef}
                anchor={roomToolbarAnchor}
                sessionRef={sessionRef}
                onConnectionPendingChange={setConnectionPending}
              />
            </Suspense>
          )}
        </Popover>
      </RoomSessionContext.Provider>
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
  const button = (
    <Tooltip>
      <PopoverTrigger id={id}>
        <TooltipTrigger>
          <ToolbarButton
            data-room-trigger=""
            aria-label={
              statusLabel
                ? `${label} (Beta), ${statusLabel}`
                : `${label} (Beta)`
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
  );
  return (
    <>
      {button}
      {separator && <ToolbarSeparator />}
    </>
  );
}
