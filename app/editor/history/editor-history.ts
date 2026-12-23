import { reconcileLayerSelection } from "../edit-mode/tools/selection-visibility";
import type { CollaborationHistoryBridge } from "../collaboration/types";
import type { HistoryTransaction } from "./transaction-history";
import { rebindSelectedVertices } from "../edit-mode/tools/selection-identity";
import { getSessionArtifacts, findSessionArtifact } from "../session-artifacts";
import fastDeepEqual from "fast-deep-equal";
import type { EditorHistoryContent, EditorState } from "../editor-state";
import type { StoreApi } from "zustand";
import type { SelectToolState } from "../edit-mode/tools/select-tool";
import { createTransactionHistory } from "./transaction-history";
import {
  describeEditorHistoryAction,
  type EditorHistoryAction,
  type EditorHistoryActionKind,
} from "./editor-history-actions";

/** Selection references belong to the exact immutable content in this snapshot.
 * No coordinate matching or parallel history stack is needed, even for overlaps.
 */
type HistorySelection = Pick<
  SelectToolState,
  "selectedVertices" | "selectedObjects" | "selectedPictures"
>;
export type EditorHistorySnapshot = {
  content: EditorHistoryContent;
  selection: HistorySelection;
};

export function createEditorHistory(
  store: StoreApi<EditorState>,
  limit?: number,
) {
  let bridge: CollaborationHistoryBridge | undefined;
  const blocked: HistoryTransaction = {
    active: false,
    update: <R>() => undefined as R,
    complete: () => {},
    cancel: () => {},
  };
  const bitmaps = new Set<ImageBitmap>();
  const history = createTransactionHistory<
    EditorHistorySnapshot,
    EditorHistoryActionKind
  >({
    limit,
    onCommit: (before, after) => bridge?.commit(before.content, after.content),
    capture: () => {
      const state = store.getState();
      const selection = state.toolState.select as SelectToolState | undefined;
      const content: EditorHistoryContent = {
        levelName: state.levelName,
        lgr: state.lgr,
        ground: state.ground,
        sky: state.sky,
        polygons: state.polygons,
        apples: state.apples,
        killers: state.killers,
        flowers: state.flowers,
        start: state.start,
        pictures: state.pictures,
        top10: state.top10,
        testStarts: state.testStarts,
        referenceImages: state.referenceImages,
      };
      state.referenceImages.forEach((image) => bitmaps.add(image.bitmap));
      const objects = new Set([
        state.start,
        ...state.apples.map((apple) => apple.position),
        ...state.killers,
        ...state.flowers,
        ...getSessionArtifacts(state).map((artifact) => artifact.position),
      ]);
      const pictures = new Set(
        state.pictures.map((picture) => picture.position),
      );
      return {
        content,
        selection: {
          selectedVertices: rebindSelectedVertices(
            state.polygons,
            selection?.selectedVertices ?? [],
          ),
          selectedObjects: (selection?.selectedObjects ?? []).flatMap(
            (position) => {
              const current = objects.has(position)
                ? position
                : findSessionArtifact(state, position)?.position;
              return current ? [current] : [];
            },
          ),
          selectedPictures: (selection?.selectedPictures ?? []).filter(
            (position) => pictures.has(position),
          ),
        },
      };
    },
    equal: (a, b) =>
      fastDeepEqual(a.content, b.content) &&
      a.content.referenceImages.every(
        (image, index) =>
          image.bitmap === b.content.referenceImages[index]?.bitmap,
      ),
    restore: ({ content, selection }) => {
      store.setState((state) => {
        const restored = {
          ...content,
          testStartMenu: null,
          testStartRename: null,
          topologyInspection: null,
          toolState: {
            ...state.toolState,
            select: {
              ...(state.toolState.select as SelectToolState | undefined),
              ...selection,
              isDragging: false,
              isMarqueeSelecting: false,
              transformMode: false,
              skewMode: false,
              hoveredObject: undefined,
              hoveredPictureBounds: undefined,
              contextMenuType: undefined,
              contextMenuPosition: undefined,
            },
          },
        };
        return {
          ...restored,
          toolState: reconcileLayerSelection({ ...state, ...restored }),
        };
      });
    },
    prepareRestore: () =>
      store.getState().actions.getActiveTool()?.cancelInteraction(),
    // Bitmaps remain alive while the canvas, an entry, or an active edit needs them.
    retain: (snapshots) => {
      const retained = new Set([
        ...snapshots.flatMap(({ content }) =>
          content.referenceImages.map((image) => image.bitmap),
        ),
        ...(bridge?.retainedReferenceImages() ?? []).map(
          (image) => image.bitmap,
        ),
      ]);
      for (const bitmap of bitmaps) {
        if (!retained.has(bitmap)) {
          bitmap.close();
          bitmaps.delete(bitmap);
        }
      }
    },
  });
  const { record, ...publicHistory } = history;
  return {
    history: {
      ...publicHistory,
      setCollaborationBridge: (next?: CollaborationHistoryBridge) => {
        history.endGroup();
        bridge = next;
      },
      undo: () => {
        if (bridge) bridge.undo();
        else history.undo();
      },
      redo: () => {
        if (bridge) bridge.redo();
        else history.redo();
      },
      begin: (action: EditorHistoryAction) =>
        bridge && !bridge.allowEdit(action)
          ? blocked
          : history.begin(describeEditorHistoryAction(action)),
      execute: <R>(
        action: EditorHistoryAction,
        mutate: () => R,
        groupKey?: string,
      ) =>
        bridge && !bridge.allowEdit(action)
          ? (undefined as R)
          : history.execute(
              describeEditorHistoryAction(action),
              mutate,
              // Shared edits have their own acknowledged undo/redo history.
              bridge ? undefined : groupKey,
            ),
    },
    /** Store wiring only: tools must define actions through begin/execute. */
    record: <R>(action: EditorHistoryAction, mutate: () => R) =>
      bridge && !bridge.allowEdit(action)
        ? (undefined as R)
        : record(describeEditorHistoryAction(action), mutate),
  };
}
export type EditorHistory = ReturnType<typeof createEditorHistory>["history"];
