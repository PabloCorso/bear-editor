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
import { Button } from "~/components/ui/button";
import type { EditorLevel } from "~/editor/elma-types";
import type { InitialDocument } from "~/editor/edit-mode/editor-view";
import type { BlockGeometry } from "./document";
import { downloadLevel } from "~/editor/helpers/download-level";
import { elmaLevelFromEditorState } from "~/editor/helpers/level-parser";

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
  const play = useEditor((s) => s.isPlayMode);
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
  const [error, setError] = useState("");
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
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-violet-500/40 bg-screen px-2 py-1">
        <Button onClick={back}>
          ← {purpose === "block" ? "Blocks" : "Template"}
        </Button>
        <span className="text-sm font-semibold">
          {level.levelName} ·{" "}
          {purpose === "block"
            ? "Block"
            : purpose === "test"
              ? "Playtest"
              : "Generated level"}
        </span>
        <div className="grow" />
        {purpose === "block" && !play && (
          <Button
            variant="accent"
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
            Apply block
          </Button>
        )}
        {!play && purpose !== "block" && (
          <Button
            disabled={!ready}
            onClick={() => store.getState().actions.startPlayMode()}
          >
            Play
          </Button>
        )}
        {purpose === "generated" && (
          <Button
            disabled={!ready}
            onClick={() => {
              try {
                downloadLevel(elmaLevelFromEditorState(store.getState()));
                store.getState().actions.markDocumentSaved();
              } catch (e) {
                setError(String(e));
              }
            }}
          >
            Download .lev
          </Button>
        )}
        {error && (
          <span role="alert" className="text-red-300">
            {error}
          </span>
        )}
      </div>
      <div className="relative flex min-h-0 flex-1">
        <EditorWorkspace
          initialDocument={initialDocument}
          onInitialLevelLoaded={onReady}
          controls={purpose === "generated" ? undefined : LocalControls}
          header={purpose === "generated" ? undefined : <div />}
        />
      </div>
    </div>
  );
}
