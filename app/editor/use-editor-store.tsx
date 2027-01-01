import { createContext, useContext, useRef } from "react";
import { useStore as useZustand } from "zustand";
import { createEditorStore, type EditorStore } from "./editor-store";
import { canEditRoom } from "./collaboration/types";
import type { Tool, ToolState } from "./edit-mode/tools/tool-interface";
import type { EditorDocumentSession, EditorState } from "./editor-state";
import type { ToolMeta } from "./edit-mode/tools/default-tools";
import {
  loadEditorPreferences,
  useEditorPreferencesSync,
} from "./editor-preferences";

const EditorContext = createContext<EditorStore | null>(null);

export const EditorProvider = ({
  initialToolId = "select",
  preferencesKey,
  children,
}: {
  initialToolId?: string;
  preferencesKey?: string;
  children: React.ReactNode;
}) => {
  const storeRef = useRef<EditorStore>();
  if (!storeRef.current) {
    storeRef.current = createEditorStore({
      initialToolId,
      initialPreferences: loadEditorPreferences(preferencesKey),
    });
  }
  const store = storeRef.current;
  useEditorPreferencesSync(store, preferencesKey);

  return (
    <EditorContext.Provider value={store}>{children}</EditorContext.Provider>
  );
};

export function useEditorStore() {
  const store = useContext(EditorContext);
  if (!store) {
    throw new Error("useEditorStore must be used within a <EditorProvider />");
  }
  return store;
}

export function useEditor<T>(selector: (state: EditorState) => T): T {
  const store = useContext(EditorContext);
  if (!store) {
    throw new Error("useEditor must be used within a <EditorProvider />");
  }
  return useZustand(store, selector);
}

export function useEditorHistory() {
  return useEditorStore().history;
}

export function useEditorCanUndo() {
  const store = useEditorStore();
  const active = useZustand(store.history.state, (state) => !!state.active);
  const canUndo = useZustand(store.history.state, (state) => state.canUndo);
  return useZustand(store, (state) => {
    const hasDraft = state.actions.getActiveTool()?.isInteracting?.() ?? false;
    const room = state.collaboration;
    return room
      ? canEditRoom(room.status) && (room.canUndo || active || hasDraft)
      : canUndo || hasDraft;
  });
}
export function useEditorCanRedo() {
  const store = useEditorStore();
  const active = useZustand(store.history.state, (state) => !!state.active);
  const canRedo = useZustand(store.history.state, (state) => state.canRedo);
  return useZustand(store, (state) => {
    const room = state.collaboration;
    return room ? canEditRoom(room.status) && room.canRedo && !active : canRedo;
  });
}

export function useHistoryState() {
  return useZustand(useEditorStore().history.state);
}

export function useLevelName() {
  return useEditor((state) => state.levelName);
}

export function useZoom() {
  return useEditor((state) => state.zoom);
}

export function usePlayModeZoom() {
  return useEditor((state) => state.playModeZoom);
}

export function useEditorDocumentSession(): EditorDocumentSession {
  return useEditor((state) => state.documentSession);
}

export function useEditorIsDirty() {
  return useEditor((state) => state.documentSession.dirty);
}

export function useEditorIsPlayMode() {
  return useEditor((state) => state.isPlayMode);
}

export function useEditorIsUIVisible() {
  return useEditor((state) => state.isUIVisible);
}

export function usePlaySettings() {
  return useEditor((state) => state.playSettings);
}

export function useVertexEdgeClickPreference() {
  return useEditor((state) => state.vertexEdgeClickBehavior);
}

export function useEditorActions() {
  return useEditor((state) => state.actions);
}

export function useEditorActiveTool<T extends Tool>(
  toolId?: string,
): T | undefined {
  return useEditor((state) => state.actions.getActiveTool<T>(toolId));
}

export function useEditorTool<T extends Tool>(toolId: string): T | undefined {
  return useEditor((state) => state.actions.getTool<T>(toolId));
}

export function useEditorToolState<T extends ToolState>(
  toolId: string,
): T | undefined {
  return useEditor((state) => state.actions.getToolState<T>(toolId));
}

export function useEditorRegisteredTools(): ToolMeta[] {
  const store = useEditorStore();
  const previousMetasRef = useRef<ToolMeta[] | null>(null);

  return useZustand(store, (state) => {
    const nextMetas = Array.from(state.toolsMap.values()).map(
      (tool) => tool.meta,
    );
    const previousMetas = previousMetasRef.current;
    if (
      previousMetas &&
      previousMetas.length === nextMetas.length &&
      previousMetas.every((meta, index) => meta === nextMetas[index])
    ) {
      return previousMetas;
    }

    previousMetasRef.current = nextMetas;
    return nextMetas;
  });
}

export function useEditorLevelFolderName() {
  return useEditor((state) =>
    state.levelFolder?.hasFolder() ? state.levelFolder.name : null,
  );
}
