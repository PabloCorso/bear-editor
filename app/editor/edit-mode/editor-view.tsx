import type { EditorEngine } from "~/editor/edit-mode/engine/editor-engine";
import { DEFAULT_LEVEL_TITLE } from "~/editor/helpers/level-title";
import React from "react";
import { useEffect, useRef, useState } from "react";
import { useEditorStore } from "~/editor/use-editor-store";
import { useLgrAssets } from "~/components/use-lgr-assets";
import {
  editorLevelFromFile,
  getBuiltinLevel,
  getDefaultLevel,
  getElmaOnlineLevel,
} from "~/editor/helpers/level-parser";
import { cn } from "~/utils/misc";
import type { EditorLevel } from "~/editor/elma-types";
import type { EditorDocumentInput } from "~/editor/editor-state";
import type { WorldSceneRendererBackend } from "~/editor/render/world-scene-renderer";
import {
  useCustomDefaultLevelTemplate,
  useDefaultLevelPreset,
} from "~/editor/edit-mode/default-level-preset";

type EditorRuntime = typeof import("./engine/editor-runtime");

type EditorViewProps = React.ComponentPropsWithRef<"canvas"> & {};

export function EditorView({ className, ...props }: EditorViewProps) {
  return (
    <div className={cn("relative h-full w-full", className)}>
      <canvas
        className="absolute inset-0 h-full w-full touch-none select-none"
        {...props}
      />
    </div>
  );
}

export type EditorToolConstructor = new (
  store: import("~/editor/editor-store").EditorStore,
) => import("./tools/tool-interface").Tool;

type UseEditorViewOptions = {
  tools?: EditorToolConstructor[];
  initialDocument?: InitialDocument;
  rendererBackend?: WorldSceneRendererBackend;
};

export function useEditorView({
  initialDocument,
  tools,
  rendererBackend = "webgl",
}: UseEditorViewOptions) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const engineRef = useRef<EditorEngine | null>(null);
  const [runtime, setRuntime] = useState<EditorRuntime>();
  const [runtimeError, setRuntimeError] = useState<{ error: unknown }>();
  const [engineReady, setEngineReady] = useState(false);
  useEffect(() => {
    let cancelled = false;
    performance.mark("bear:runtime-requested");
    void import("./engine/editor-runtime").then(
      (module) => {
        if (cancelled) return;
        performance.mark("bear:runtime-loaded");
        setRuntime(module);
      },
      (error: unknown) => {
        if (!cancelled) setRuntimeError({ error });
      },
    );
    return () => {
      cancelled = true;
    };
  }, []);
  const resizeFrameRef = useRef<number | null>(null);
  const resizeObserverRef = useRef<ResizeObserver | null>(null);
  const lastSizeRef = useRef<{ width: number; height: number }>({
    width: 0,
    height: 0,
  });
  const store = useEditorStore();
  const lgrAssets = useLgrAssets();
  const editorLgrAssets = lgrAssets.lgr;

  useEffect(
    function initializeEditorEngine() {
      const canvas = canvasRef.current;
      if (
        !runtime ||
        !canvas ||
        engineRef.current ||
        initialDocument?.status === "loading" ||
        initialDocument?.status === "error"
      ) {
        return;
      }

      const parent = canvas.parentElement;
      if (!parent) return;

      const applyResize = () => {
        const rect = parent.getBoundingClientRect();
        const width = Math.floor(rect.width);
        const height = Math.floor(rect.height);

        if (
          lastSizeRef.current.width === width &&
          lastSizeRef.current.height === height
        ) {
          return;
        }

        if (engineRef.current) {
          engineRef.current.resize(width, height);
        } else {
          canvas.width = width;
          canvas.height = height;
        }

        lastSizeRef.current = { width, height };
      };

      const scheduleResize = () => {
        if (resizeFrameRef.current !== null) return;
        resizeFrameRef.current = requestAnimationFrame(() => {
          resizeFrameRef.current = null;
          applyResize();
        });
      };

      applyResize();

      performance.mark("bear:engine-start");
      engineRef.current = new runtime.EditorEngine(canvas, {
        store,
        tools: tools ?? runtime.editorTools,
        initialToolId: store.getState().activeToolId,
        lgrAssets: editorLgrAssets ?? undefined,
        initialDocument: initialDocument?.document,
        rendererBackend,
      });

      // The engine is an external imperative system. Publish readiness after
      // construction, without synchronously updating React during the effect.
      const engine = engineRef.current;
      queueMicrotask(() => {
        if (engineRef.current === engine) setEngineReady(true);
      });
      performance.mark("bear:engine-created");
      performance.measure(
        "bear:engine-init",
        "bear:engine-start",
        "bear:engine-created",
      );

      // Add resize observer to handle parent size changes (batched to avoid flicker)
      const resizeObserver = new ResizeObserver(() => {
        scheduleResize();
      });
      resizeObserver.observe(parent);
      resizeObserverRef.current = resizeObserver;
    },
    [
      runtime,
      tools,
      store,
      initialDocument?.document,
      initialDocument?.status,
      editorLgrAssets,
      rendererBackend,
    ],
  );

  useEffect(function cleanupEditorEngineOnUnmount() {
    return () => {
      if (resizeFrameRef.current !== null) {
        cancelAnimationFrame(resizeFrameRef.current);
        resizeFrameRef.current = null;
      }
      resizeObserverRef.current?.disconnect();
      resizeObserverRef.current = null;
      if (engineRef.current) {
        engineRef.current.destroy();
        engineRef.current = null;
      }
    };
  }, []);

  useEffect(
    function syncEditorEngineLgrAssets() {
      if (!engineRef.current || !editorLgrAssets) return;
      engineRef.current.setLgrAssets(editorLgrAssets);
    },
    [editorLgrAssets],
  );

  if (runtimeError) throw runtimeError.error;
  return { canvasRef, engineRef, engineReady };
}

type InitialDocument = {
  document: EditorDocumentInput | undefined;
  status: "loading" | "done" | "error";
};

export type InitialLevelSource =
  | {
      kind: "builtin";
      name: string;
      displayName: string;
    }
  | {
      kind: "elma-online";
      id: number;
    };

// TODO: should this move to FileSession or EditorStore?
export function useInitialLevel(source?: InitialLevelSource) {
  const sourceKind = source?.kind;
  const sourceId = source?.kind === "elma-online" ? source.id : undefined;
  const sourceName = source?.kind === "builtin" ? source.name : undefined;
  const sourceDisplayName =
    source?.kind === "builtin" ? source.displayName : undefined;
  const [data, setData] = useState<EditorLevel | undefined>(undefined);
  const [fileName, setFileName] = useState<string | undefined>(undefined);
  const [status, setStatus] = useState<"loading" | "done" | "error">("loading");
  const [loadAttempt, setLoadAttempt] = useState(0);
  const store = useEditorStore();
  const defaultLevelPreset = useDefaultLevelPreset();
  const customDefaultLevelTemplate = useCustomDefaultLevelTemplate();
  const [initialDefaultLevelTitle] = useState(
    () => store.getState().defaultLevelTitle || DEFAULT_LEVEL_TITLE,
  );
  const [initialDefaultLevelPreset] = useState(defaultLevelPreset);
  const [initialCustomDefaultLevelTemplate] = useState(
    customDefaultLevelTemplate,
  );

  useEffect(
    function loadInitialLevel() {
      let isCanceled = false;

      async function loadInitialLevelDocument() {
        try {
          if (sourceKind === "builtin" && sourceName && sourceDisplayName) {
            const level = await getBuiltinLevel(`${sourceName}.lev`);
            if (isCanceled) return;

            await store.getState().fileSession.clear();
            if (isCanceled) return;

            setData(level);
            setFileName(sourceDisplayName);
            setStatus("done");
            return;
          }

          if (sourceKind === "elma-online" && sourceId !== undefined) {
            const level = await getElmaOnlineLevel(sourceId);
            if (isCanceled) return;

            await store.getState().fileSession.clear();
            if (isCanceled) return;

            setData(level);
            setFileName(level.levelName || `Level ${sourceId}`);
            setStatus("done");
            return;
          }

          const openResult = await store.getState().fileSession.openLast();
          if (!openResult) {
            if (isCanceled) return;

            setData(undefined);
            setFileName(undefined);
            setStatus("done");
            return;
          }

          const nextFileName = openResult.fileName.endsWith(".lev")
            ? openResult.fileName
            : `${openResult.fileName}.lev`;
          const file = new File(
            [new Uint8Array(openResult.contents)],
            nextFileName,
          );
          const level = await editorLevelFromFile(file);
          if (isCanceled) return;

          setData(level);
          setFileName(nextFileName);
          setStatus("done");
        } catch (error) {
          console.error("Error loading initial level:", error);
          if (isCanceled) return;

          if (!sourceKind) store.getState().fileSession.clear();
          setData(undefined);
          setFileName(undefined);
          setStatus(sourceKind ? "error" : "done");
        }
      }

      void loadInitialLevelDocument();

      return function cancelInitialLevelLoad() {
        isCanceled = true;
      };
    },
    [loadAttempt, sourceDisplayName, sourceId, sourceKind, sourceName, store],
  );

  const document = React.useMemo<EditorDocumentInput | undefined>(() => {
    if (status !== "done") return undefined;

    if (!sourceKind && data && fileName) {
      return {
        level: data,
        origin: { kind: "file", label: "File", canOverwrite: true },
        displayName: fileName,
        hasExternalHandle: true,
      };
    }

    if (!sourceKind || !data) {
      return {
        level: getDefaultLevel(
          initialDefaultLevelPreset,
          initialCustomDefaultLevelTemplate,
          initialDefaultLevelTitle,
        ),
        origin: {
          kind: "default",
          label: initialDefaultLevelTitle,
          canOverwrite: false,
        },
        displayName: initialDefaultLevelTitle,
        hasExternalHandle: false,
      };
    }

    return sourceKind === "elma-online"
      ? {
          level: data,
          origin: { kind: "api", label: "Elma Online", canOverwrite: false },
          displayName: fileName,
          hasExternalHandle: false,
        }
      : {
          level: data,
          origin: {
            kind: "builtin",
            label: "Built-in level",
            canOverwrite: false,
          },
          displayName: fileName,
          hasExternalHandle: false,
        };
  }, [
    data,
    fileName,
    initialCustomDefaultLevelTemplate,
    initialDefaultLevelPreset,
    initialDefaultLevelTitle,
    sourceKind,
    status,
  ]);

  function retry() {
    setStatus("loading");
    setLoadAttempt((attempt) => attempt + 1);
  }

  return { document, status, retry };
}
