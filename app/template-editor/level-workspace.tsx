import { useCallback, useRef, useState } from "react";
import { EditorWorkspace } from "~/editor/app-shell";
import {
  EditorProvider,
  useEditor,
  useEditorStore,
} from "~/editor/use-editor-store";
import { getLevelSnapshot } from "~/editor/editor-store";
import { DefaultLevelPresetProvider } from "~/editor/edit-mode/default-level-preset";
import { EditorDocumentGuardProvider } from "~/editor/session/document-guard";
import { LevelLgrSync } from "~/editor/level-lgr-sync";
import { ToolButton } from "~/components/tool-button";
import {
  ArrowLeftIcon,
  CheckIcon,
  PlayIcon,
} from "@phosphor-icons/react/dist/ssr";
import { HeaderToolbarLayout } from "~/editor/edit-mode/toolbars/header-layout";
import { LevelVisibilityControl } from "~/editor/edit-mode/toolbars/level-visibility-control";
import { LayersControl } from "~/editor/edit-mode/toolbars/layers-panel";
import type { EditorLevel } from "~/editor/elma-types";
import type { InitialDocument } from "~/editor/edit-mode/editor-view";
import type { BlockGeometry } from "./document";

export function LevelWorkspace({
  level,
  purpose,
  onReturn,
  onApply,
}: {
  level: EditorLevel;
  purpose: "block" | "test" | "generated";
  onReturn: () => void;
  onApply?: (geometry: BlockGeometry) => void;
}) {
  return (
    <DefaultLevelPresetProvider>
      <EditorProvider>
        <LevelLgrSync />
        <EditorDocumentGuardProvider>
          <Workspace
            level={level}
            purpose={purpose}
            onReturn={onReturn}
            onApply={onApply}
          />
        </EditorDocumentGuardProvider>
      </EditorProvider>
    </DefaultLevelPresetProvider>
  );
}
function LocalControls({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}

function Workspace({
  level,
  purpose,
  onReturn,
  onApply,
}: Parameters<typeof LevelWorkspace>[0]) {
  const store = useEditorStore();
  const dirty = useEditor((s) => s.documentSession.dirty);
  const [initialDocument] = useState<InitialDocument>(() => ({
    status: "done",
    document: {
      level,
      origin: {
        kind: "workspace",
        label: level.levelName,
        canOverwrite: false,
      },
      displayName: level.levelName,
    },
  }));
  const [ready, setReady] = useState(false);
  const started = useRef(false);
  const onReady = useCallback(() => {
    setReady(true);
    if (purpose === "test" && !started.current) {
      started.current = true;
      store.getState().actions.startPlayMode();
    }
  }, [purpose, store]);
  function back() {
    if (dirty && purpose !== "test" && !window.confirm("Discard changes?"))
      return;
    onReturn();
  }
  const backButton = (
    <ToolButton name="Back to template" onClick={back}>
      <ArrowLeftIcon />
    </ToolButton>
  );
  const header = (
    <HeaderToolbarLayout
      left={
        <>
          {backButton}
          <LevelVisibilityControl />
          <LayersControl />
        </>
      }
      center={<span className="px-2 text-sm">{level.levelName}</span>}
      right={
        purpose === "block" ? (
          <ToolButton
            name="Apply block"
            disabled={!ready}
            onClick={() => {
              const { polygons, apples, killers, flowers, start, pictures } =
                getLevelSnapshot(store.getState());
              onApply?.({
                polygons,
                apples,
                killers,
                flowers,
                start:
                  level.start.x === start.x && level.start.y === start.y
                    ? undefined
                    : start,
                pictures,
              });
            }}
          >
            <CheckIcon />
          </ToolButton>
        ) : (
          <ToolButton
            name="Play"
            disabled={!ready}
            onClick={() => store.getState().actions.startPlayMode()}
          >
            <PlayIcon />
          </ToolButton>
        )
      }
    />
  );
  return (
    <div className="relative flex min-h-0 flex-1">
      <EditorWorkspace
        initialDocument={initialDocument}
        onInitialLevelLoaded={onReady}
        controls={purpose === "generated" ? undefined : LocalControls}
        header={purpose === "generated" ? undefined : header}
        extraHeaderActions={purpose === "generated" ? backButton : undefined}
      />
    </div>
  );
}
