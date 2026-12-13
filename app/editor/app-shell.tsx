import { CollaborationControls } from "./collaboration/controls";
import {
  getSpectatedRider,
  isFollowedRideOnDifferentLevel,
} from "./collaboration/follow-camera";
import {
  FollowCameraBanner,
  FollowCameraBorder,
} from "./collaboration/participant-controls";
import { TestStartContextMenu } from "~/editor/edit-mode/test-start-controls";
import { lazy, Suspense, useEffect, useState } from "react";
import { useHotkeys } from "@mantine/hooks";
import { ControlToolbar } from "~/editor/edit-mode/toolbars/control-toolbar";
import {
  HeaderToolbar,
  useLevelFileNameEntrance,
} from "~/editor/edit-mode/toolbars/header-toolbar";
import { CanvasToolbar } from "~/editor/edit-mode/toolbars/canvas-toolbar";
import { PlacementPropertiesMenu } from "~/editor/edit-mode/placement-properties-menu";
import type { EditorEngine } from "~/editor/edit-mode/engine/editor-engine";
import {
  useEditor,
  useEditorActions,
  useEditorIsPlayMode,
  useEditorIsUIVisible,
} from "~/editor/use-editor-store";
import {
  EditorView,
  type InitialLevelSource,
  useEditorView,
  useInitialLevel,
} from "~/editor/edit-mode/editor-view";
import type { WorldSceneRendererBackend } from "~/editor/render/world-scene-renderer";
import type { SelectToolState } from "~/editor/edit-mode/tools/select-tool";

const LazyTextEditorOverlay = lazy(() =>
  import("~/editor/edit-mode/text-editor-overlay").then((module) => ({
    default: module.TextEditorOverlay,
  })),
);
const LazyEditorContextMenu = lazy(() =>
  import("~/editor/edit-mode/context-menu").then((module) => ({
    default: module.EditorContextMenu,
  })),
);

const LazyPlayModeOverlay = lazy(async () => {
  const module = await import("~/editor/play-mode/play-mode-overlay");
  return { default: module.PlayModeOverlay };
});

const LazyRideSpectator = lazy(() => import("./collaboration/ride-spectator"));

type EditorShellProps = {
  initialLevel?: InitialLevelSource;
  rendererBackend?: WorldSceneRendererBackend;
};

export function EditorShell({
  initialLevel,
  rendererBackend = "webgl",
}: EditorShellProps) {
  const initialDocument = useInitialLevel(initialLevel);
  useEffect(() => {
    performance.mark("bear:ui-mounted");
  }, []);
  useEffect(() => {
    if (initialDocument.status !== "loading") {
      performance.mark("bear:document-settled");
    }
  }, [initialDocument.status]);
  const { canvasRef, engineRef, engineReady } = useEditorView({
    initialDocument,
    rendererBackend,
  });
  const isPlayMode = useEditorIsPlayMode();
  const activeToolId = useEditor((state) => state.activeToolId);
  const contextMenuOpen = useEditor((state) =>
    Boolean(state.actions.getToolState<SelectToolState>("select")?.contextMenuType),
  );
  const [contextRequested, setContextRequested] = useState(false);
  if (contextMenuOpen && !contextRequested) setContextRequested(true);

  const rider = useEditor((state) => {
    const rider = getSpectatedRider(state.collaboration);
    return rider ? `${rider.id}:${rider.rideRevision}` : undefined;
  });
  const rideVersionMismatch = useEditor((state) =>
    isFollowedRideOnDifferentLevel(state.collaboration),
  );

  return (
    <CollaborationControls
      canvasRef={canvasRef}
      ready={engineReady}
    >
      {(connecting) => (
        <>
          <div className="relative flex-1">
            <LoadingCanvas
              canvasRef={canvasRef}
              loading={!engineReady || connecting}
              connecting={connecting}
            />
            {rider === undefined && <FollowCameraBorder />}
            {rider === undefined && activeToolId === "text" && (
              <Suspense fallback={null}>
                <LazyTextEditorOverlay />
              </Suspense>
            )}
            {!isPlayMode && rideVersionMismatch && (
              <div className="pointer-events-none absolute inset-x-4 bottom-20 z-20 flex justify-center">
                <p
                  role="status"
                  className="rounded-lg border border-default bg-screen px-3 py-2 text-center text-sm shadow-lg"
                >
                  Spectating paused. The rider is on a different version of the
                  level.
                </p>
              </div>
            )}
            {!isPlayMode && rider !== undefined && (
              <Suspense
                fallback={
                  <div className="absolute inset-0 z-20">
                    <FollowCameraBorder />
                  </div>
                }
              >
                <LazyRideSpectator key={rider} />
              </Suspense>
            )}
            {isPlayMode ? (
              <Suspense fallback={<PlayModeOverlayFallback />}>
                <LazyPlayModeOverlay />
              </Suspense>
            ) : null}
          </div>
          {rider === undefined && (
            <EditorToolbars
              engineRef={engineRef}
              isLoading={!engineReady || connecting}
            />
          )}
          <FollowCameraBanner />
          {(contextRequested || contextMenuOpen) && (
            <Suspense fallback={null}>
              <LazyEditorContextMenu />
            </Suspense>
          )}
          <PlacementPropertiesMenu />
          <TestStartContextMenu />
        </>
      )}
    </CollaborationControls>
  );
}

const LOADING_DELAY_MS = 300;
const MIN_LOADING_VISIBLE_MS = 300;

function LoadingCanvas({
  canvasRef,
  loading,
  connecting,
}: {
  canvasRef: React.RefObject<HTMLCanvasElement | null>;
  loading: boolean;
  connecting: boolean;
}) {
  const [indicator, setIndicator] = useState<{
    shownAt: number;
    message: string;
  } | null>(null);

  useEffect(() => {
    if (loading && !indicator) {
      const timeout = window.setTimeout(() => {
        setIndicator({
          shownAt: performance.now(),
          message: connecting ? "Connecting to room…" : "Hoyling…",
        });
      }, LOADING_DELAY_MS);
      return () => window.clearTimeout(timeout);
    }
    if (!loading && indicator) {
      const remaining = Math.max(
        0,
        MIN_LOADING_VISIBLE_MS - (performance.now() - indicator.shownAt),
      );
      const timeout = window.setTimeout(() => setIndicator(null), remaining);
      return () => window.clearTimeout(timeout);
    }
  }, [loading, connecting, indicator]);

  return (
    <>
      <EditorView
        ref={canvasRef}
        className={loading || indicator ? "invisible" : undefined}
      />
      {indicator && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
          <span role="status" className="text-sm text-white/75">
            {loading && connecting ? "Connecting to room…" : indicator.message}
          </span>
        </div>
      )}
    </>
  );
}

function PlayModeOverlayFallback() {
  return (
    <div className="absolute inset-0 z-60 flex items-center justify-center bg-black/8">
      <div className="flex items-center gap-2 rounded-full border border-white/10 bg-black/30 px-3 py-1.5 text-xs font-medium text-white/80 shadow-sm backdrop-blur-sm">
        <div className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-white/20 border-t-white/75" />
        <span>Starting play mode</span>
      </div>
    </div>
  );
}

function EditorToolbars({
  engineRef,
  isLoading,
}: {
  engineRef: React.RefObject<EditorEngine | null>;
  isLoading?: boolean;
}) {
  const { toggleUIVisibility } = useEditorActions();
  const isUIVisible = useEditorIsUIVisible();
  const isPlayMode = useEditorIsPlayMode();
  useHotkeys([["mod + .", () => toggleUIVisibility()]]);

  const fileNameEntrance = useLevelFileNameEntrance(isUIVisible && !isPlayMode);

  if (!isUIVisible || isPlayMode) return null;
  return (
    <div className="pointer-events-none absolute inset-4 z-10 grid grid-cols-1 grid-rows-[auto_minmax(0,1fr)_auto_auto] gap-y-2 sm:grid-cols-[minmax(0,1fr)_auto] sm:grid-rows-[auto_minmax(0,1fr)_auto] sm:gap-x-4">
      <HeaderToolbar
        engineRef={engineRef}
        isLoading={isLoading}
        fileNameEntrance={fileNameEntrance}
      />
      <div className="relative col-span-full row-start-2 flex min-h-0 items-center">
        <ControlToolbar />
      </div>
      <CanvasToolbar
        className="row-start-4 self-end justify-self-end sm:col-start-2 sm:row-start-3"
        engineRef={engineRef}
      />
    </div>
  );
}
