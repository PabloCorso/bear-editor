import {
  createContext,
  lazy,
  Suspense,
  useContext,
  useEffect,
  useState,
} from "react";
import type { RefObject, ReactNode } from "react";
import { UsersIcon } from "@phosphor-icons/react/dist/ssr";
import { ToolButton } from "~/components/tool-button";
import { useEditor } from "../use-editor-store";
import { ToolbarSeparator } from "~/components/ui/toolbar";

const LazyRoomPanel = lazy(() => import("./room-panel"));
const ControlsContext = createContext<{
  enabled: boolean;
  open: () => void;
  visible: boolean;
}>({
  enabled: false,
  open: () => {},
  visible: false,
});

export function CollaborationControls({
  children,
  canvasRef,
  ready,
}: {
  children: ReactNode;
  canvasRef: RefObject<HTMLCanvasElement | null>;
  ready: boolean;
}) {
  const [enabled, setEnabled] = useState(false);
  const [mounted, setMounted] = useState(false);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const check = () => {
      const invited =
        location.pathname.startsWith("/meet/") ||
        new URLSearchParams(location.hash.slice(1)).has("room");
      // Enable for evaluation until real cross-network/Safari checks pass.
      setEnabled(
        invited ||
          import.meta.env.VITE_MULTIPLAYER === "true" ||
          new URLSearchParams(location.search).get("multiplayer") === "1",
      );
      if (invited) {
        setMounted(true);
        setOpen(true);
      }
    };
    check();
    window.addEventListener("hashchange", check);
    return () => window.removeEventListener("hashchange", check);
  }, []);
  const show = () => {
    setMounted(true);
    setOpen((value) => !value);
  };
  return (
    <ControlsContext.Provider
      value={{ enabled: enabled && ready, open: show, visible: open }}
    >
      {children}
      {mounted && ready && (
        <Suspense fallback={null}>
          <LazyRoomPanel
            open={open}
            onOpenChange={setOpen}
            canvasRef={canvasRef}
          />
        </Suspense>
      )}
    </ControlsContext.Provider>
  );
}

export function ShareButton({ separator = false }: { separator?: boolean }) {
  const controls = useContext(ControlsContext);
  const room = useEditor((state) => state.collaboration);
  if (!controls.enabled) return null;
  return (
    <>
      <ToolButton
        name={room ? `Room (${room.participants.length + 1})` : "Collaborate"}
        onClick={controls.open}
        aria-expanded={controls.visible}
        className={room ? "bg-primary" : undefined}
      >
        <UsersIcon weight={room ? "fill" : "regular"} />
      </ToolButton>
      {separator && <ToolbarSeparator />}
    </>
  );
}
