import { reconcileLayerSelection } from "../edit-mode/tools/selection-visibility";
import { emptyLayerControls } from "~/editor/layer-controls";
import { rideLevelRevision } from "./ride-view";
import { getSpectatedRider } from "./follow-camera";
import type { Doc, Transaction } from "yjs";
import { trackEvent } from "~/analytics";
import type { EditorStore } from "../editor-store";
import { getLevelSnapshot } from "../editor-store";
import type { EditorState } from "../editor-state";
import type { EditorLevel } from "../elma-types";
import { FileSession } from "../helpers/file-session";
import { emptyTestStarts } from "../test-starts";
import { RoomDocument, type PreparedRoomEdit } from "./document";
import { confirmedEditsReady, encodeRoomEdit } from "./room-edit-message";
import { isTestStartKey } from "./room-schema";
import { getRoomId } from "./identity";
import {
  identifyRoomObjectPositions,
  remapRoomSelection,
} from "./room-selection";
import {
  createTransport,
  inviteUrl,
  manageRoom,
  type RoomAccess,
} from "./transport";
import type { Avatar, CollaborationState, Participant } from "./types";
import { canEditRoom } from "./types";
import type { EditorHistoryActionKind } from "../history/editor-history-actions";
import type { DraftPayload } from "./drafts";
import { readRoomParticipants } from "./room-participants";

const unsupported = new Set<EditorHistoryActionKind>([
  "polygon.smooth",
  "polygon.cut-connect",
  "polygon.create-frame",
  "polygon.union",
  "polygon.subtract",
  "polygon.intersect",
  "polygon.exclude",
  "topology.repair",
]);
const roomCloseMessages: Partial<Record<number, string>> = {
  4000: "Room ended. Your local copy is safe.",
  4001: "Removed from room. Your local copy is safe.",
  4003: "This room is full. Try again when someone leaves.",
};
type PendingRoomEdit = PreparedRoomEdit & {
  id: string;
  sentOn?: WebSocket;
  deadline?: number;
  checkBeforeRetry?: boolean;
};

export class RoomSession {
  readonly document = new RoomDocument();
  readonly provider: ReturnType<typeof createTransport>;
  private readonly previous: ReturnType<EditorStore["getState"]>;
  private disposers: (() => void)[] = [];
  private timer: ReturnType<typeof setInterval>;
  private startedAt = Date.now();
  private lastConnectedAt = Date.now();
  private loaded = false;
  private editSocket?: WebSocket;
  private pendingEdit?: PendingRoomEdit;
  private reconnectPaused = false;
  private stopped = false;
  private applying = false;
  private queued = false;
  private remotePending?: "starts" | "title" | "level";
  private lastPresence = "";
  private lastPingAt = 0;
  private trackedRoomOpened = false;
  private trackedRoomShared = false;
  private trackedSharedEdit = false;

  constructor(
    readonly store: EditorStore,
    readonly invite: string,
    profile: { name: string; avatar: Avatar },
    readonly access?: RoomAccess,
    private readonly created = false,
  ) {
    store.getState().actions.getActiveTool()?.cancelInteraction();
    store.history.cancelActive();
    this.previous = store.getState();
    try {
      this.provider = createTransport(this.document, invite, access);
    } catch (error) {
      this.document.destroy();
      throw error;
    }
    store.setState({
      collaboration: {
        status: "connecting",
        initialized: false,
        canUndo: false,
        canRedo: false,
        invite,
        owner: access?.owner,
        locked: access?.locked,
        participants: [],
      },
    });
    // Keep the previous document and its file handle untouched until initial
    // sync has supplied a valid initialized document. Guests never seed.
    store.history.setCollaborationBridge({
      retainedReferenceImages: () => [
        ...this.previous.referenceImages,
        ...this.document.retainedReferenceImages(),
      ],
      undo: () => this.restoreHistory("undo"),
      redo: () => this.restoreHistory("redo"),
      allowEdit: (action) => {
        if (getSpectatedRider(store.getState().collaboration)) return false;
        const personal =
          action.kind.startsWith("reference-image.") ||
          action.kind === "test-start.activate";
        if (personal && !this.pendingEdit) return true;
        if (!this.allowSharedEdit()) return false;
        if (unsupported.has(action.kind)) {
          this.patch({
            message: "Leave the room to use this polygon operation.",
          });
          return false;
        }
        this.patch({ following: undefined });
        return true;
      },
      commit: (before, after) => {
        if (this.applying || !this.loaded) return;
        try {
          const committed = this.document.commit(
            getLevelSnapshot(before),
            getLevelSnapshot(after),
            before.testStarts,
            after.testStarts,
            before.referenceImages,
            after.referenceImages,
          );
          if (committed) {
            this.shareEdit(committed, () => {
              if (before.testStarts.activeId !== after.testStarts.activeId)
                this.restoreLocalHistory(undefined, after.testStarts.activeId);
            });
          }
          this.updateHistoryAvailability();
          identifyRoomObjectPositions(after);
          if (this.remotePending) this.scheduleApply();
        } catch (error) {
          this.showConfirmedLevel();
          this.patch({
            message:
              error instanceof Error
                ? error.message
                : "This edit couldn’t be shared.",
          });
        }
      },
    });
    const update = (
      _update: Uint8Array,
      _origin: unknown,
      _doc: Doc,
      { changed }: Transaction,
    ) => {
      const { root } = this.document;
      const startsOnly =
        changed.size > 0 &&
        [...changed].every(([type, keys]) =>
          Object.is(type, root)
            ? [...keys].every(isTestStartKey)
            : type.parent === root &&
              [...root].some(
                ([key, value]) => isTestStartKey(key) && value === type,
              ),
        );
      const titleOnly =
        changed.size === 1 &&
        [...changed].some(
          ([type, keys]) =>
            Object.is(type, root) && keys.size === 1 && keys.has("levelName"),
        );
      const pending = startsOnly ? "starts" : titleOnly ? "title" : "level";
      this.remotePending =
        this.remotePending && this.remotePending !== pending
          ? "level"
          : pending;
      this.scheduleApply();
    };
    this.document.doc.on("update", update);
    this.disposers.push(() => this.document.doc.off("update", update));
    this.disposers.push(
      store.history.state.subscribe((state, previous) => {
        if (previous.active && !state.active && this.remotePending)
          this.scheduleApply();
      }),
    );
    const awareness = () => {
      this.updateParticipants();
    };
    this.provider.awareness.on("update", awareness);
    this.disposers.push(() => this.provider.awareness.off("update", awareness));
    this.updateProfile(profile);
    const transportStatus = () => this.refreshStatus();
    this.provider.on("status", transportStatus);
    this.provider.on("sync", transportStatus);
    const customMessage = (message: string) => {
      if (message === "pong") this.provider.wsLastMessageReceived = Date.now();
      if (message === confirmedEditsReady) {
        this.editSocket = this.provider.ws ?? undefined;
        this.refreshStatus();
      }
      if (message === "lock:true" || message === "lock:false")
        this.patch({ locked: message === "lock:true" });
      const pending = this.pendingEdit;
      if (!pending) return;
      if (message === `room-edit-saved:${pending.id}`) {
        pending.confirm();
        this.pendingEdit = undefined;
        this.patch({ hasUnsharedEdit: false });
        this.showConfirmedLevel();
        this.updateHistoryAvailability();
        this.trackSharedEdit();
      } else if (message === `room-edit-conflict:${pending.id}`) {
        this.pendingEdit = undefined;
        this.document.discardDraft();
        this.patch({ hasUnsharedEdit: false });
        this.showConfirmedLevel();
        this.patch({
          message:
            "The room changed while you were away. Make your last edit again.",
        });
      }
    };
    const closed = (event: CloseEvent) => {
      this.editSocket = undefined;
      if (this.pendingEdit) {
        this.pendingEdit.checkBeforeRetry = true;
        this.showConfirmedLevel();
      }
      if (event.code === 4004 || (event.code === 4003 && this.loaded)) {
        this.reconnectPaused = true;
        this.provider.shouldConnect = false;
        this.patch({
          status: "paused",
          message: roomCloseMessages[event.code],
          participants: [],
        });
        return;
      }
      const message = roomCloseMessages[event.code];
      const rejected = event.code === 4002 || event.code === 4005;
      if (!message && !rejected) return;
      this.provider.shouldConnect = false;
      this.store.getState().actions.getActiveTool()?.cancelInteraction();
      this.store.history.cancelActive();
      if (rejected) {
        this.pendingEdit = undefined;
        this.document.discardDraft();
        this.reconnectPaused = true;
        this.patch({
          status: "paused",
          hasUnsharedEdit: false,
          message: undefined,
          participants: [],
        });
      } else {
        this.patch({ status: "error", message, participants: [] });
      }
    };
    this.provider.on("custom-message", customMessage);
    this.provider.on("connection-close", closed);
    this.disposers.push(() => {
      this.provider.off("status", transportStatus);
      this.provider.off("sync", transportStatus);
      this.provider.off("custom-message", customMessage);
      this.provider.off("connection-close", closed);
    });
    const offline = () => this.refreshStatus();
    window.addEventListener("offline", offline);
    window.addEventListener("online", offline);
    this.disposers.push(() => {
      window.removeEventListener("offline", offline);
      window.removeEventListener("online", offline);
    });
    this.timer = setInterval(() => {
      const now = Date.now();
      if (this.provider.wsconnected) {
        if (
          now - this.provider.wsLastMessageReceived > 45000 ||
          (this.pendingEdit?.sentOn === this.provider.ws &&
            now > (this.pendingEdit?.deadline ?? Infinity))
        )
          this.provider.ws?.close();
        else if (
          now - this.lastPingAt > 15000 &&
          this.provider.ws?.readyState === WebSocket.OPEN
        ) {
          this.lastPingAt = now;
          this.provider.sendMessage("ping");
        }
      }
      this.refreshStatus();
      this.updateParticipants();
    }, 1000);
    this.refreshStatus();
  }

  private patch(patch: Partial<CollaborationState>) {
    const state = this.store.getState().collaboration;
    if (state && !this.stopped)
      this.store.setState({ collaboration: { ...state, ...patch } });
  }

  private allowSharedEdit() {
    return (
      this.loaded &&
      !this.pendingEdit &&
      canEditRoom(this.store.getState().collaboration?.status)
    );
  }

  private showConfirmedLevel() {
    this.remotePending = "level";
    this.apply();
  }

  private scheduleConfirmedLevel() {
    this.remotePending = "level";
    this.scheduleApply();
  }

  private shareEdit(edit: PreparedRoomEdit, onSaved?: () => void) {
    this.pendingEdit = {
      ...edit,
      id: crypto.randomUUID().replaceAll("-", ""),
      confirm: () => {
        edit.confirm();
        if (onSaved)
          queueMicrotask(() => {
            if (!this.stopped) onSaved();
          });
      },
    };
    this.patch({ hasUnsharedEdit: true, message: undefined });
    this.refreshStatus();
  }

  private sendPendingEdit() {
    const edit = this.pendingEdit;
    const socket = this.provider.ws;
    if (
      !edit ||
      !socket ||
      edit.sentOn === socket ||
      socket.readyState !== WebSocket.OPEN
    )
      return;
    try {
      socket.send(
        encodeRoomEdit({
          id: edit.id,
          update: edit.update,
          retryFrom:
            edit.sentOn || edit.checkBeforeRetry ? edit.base : undefined,
        }),
      );
      edit.sentOn = socket;
      edit.deadline = Date.now() + 8000;
    } catch {
      edit.checkBeforeRetry = true;
      this.scheduleConfirmedLevel();
      socket.close();
    }
  }

  reconnect() {
    const status = this.store.getState().collaboration?.status;
    if (this.stopped || (!this.reconnectPaused && status !== "offline")) return;
    this.reconnectPaused = false;
    this.lastConnectedAt = Date.now();
    this.patch({ status: "reconnecting", message: undefined });
    const previousSocket = this.provider.ws;
    this.provider.connect();
    previousSocket?.close();
  }

  private updateHistoryAvailability() {
    const state = this.store.getState().collaboration;
    const { canUndo, canRedo } = this.document;
    if (state && (state.canUndo !== canUndo || state.canRedo !== canRedo))
      this.patch({ canUndo, canRedo });
  }

  private restoreHistory(direction: "undo" | "redo") {
    if (
      getSpectatedRider(this.store.getState().collaboration) ||
      !this.loaded ||
      this.pendingEdit
    )
      return;
    const tool = this.store.getState().actions.getActiveTool();
    if (this.store.history.state.getState().active || tool?.isInteracting?.()) {
      tool?.cancelInteraction();
      this.store.history.cancelActive();
      return;
    }
    try {
      const result = this.document.restore(
        direction,
        canEditRoom(this.store.getState().collaboration?.status),
      );
      this.updateHistoryAvailability();
      if (typeof result === "object") {
        this.patch({ following: undefined, message: undefined });
        const restoreLocal = () =>
          this.restoreLocalHistory(result.referenceImages, result.activeId);
        if (result.pending) this.shareEdit(result.pending, restoreLocal);
        else restoreLocal();
      } else if (result === "conflict") {
        this.patch({
          message:
            direction === "undo"
              ? "Skipped Undo because the edit has no clear match."
              : "Skipped Redo because the edit has no clear match.",
        });
      }
    } catch (error) {
      this.fail(error);
    }
  }

  private restoreLocalHistory(
    referenceImages: EditorState["referenceImages"] | undefined,
    activeId: EditorState["testStarts"]["activeId"] | undefined,
  ) {
    this.store.setState((state) => ({
      ...(referenceImages && { referenceImages }),
      ...(activeId !== undefined && {
        testStarts: {
          ...state.testStarts,
          activeId: state.testStarts.items.some((item) => item.id === activeId)
            ? activeId
            : null,
        },
      }),
    }));
  }

  private scheduleApply() {
    if (this.queued || this.stopped) return;
    this.queued = true;
    queueMicrotask(() => {
      this.queued = false;
      this.apply();
    });
  }

  private apply() {
    if (
      this.stopped ||
      this.applying ||
      !this.document.initialized ||
      this.store.getState().collaboration?.status === "error"
    )
      return;
    try {
      const active = this.store.history.state.getState().active;
      if (this.loaded && this.remotePending === "starts") {
        if (active) return;
        const state = this.store.getState();
        const starts = this.readTestStarts(state);
        const updated = {
          ...starts.update,
          toolState: remapRoomSelection(state.toolState, starts.positions),
        };
        this.store.setState({
          ...updated,
          toolState: reconcileLayerSelection({ ...state, ...updated }),
        });
        this.remotePending = undefined;
        this.refreshStatus();
        return;
      }
      const level = this.document.read();
      if (this.loaded && this.remotePending === "title") {
        if (active) return;
        this.remotePending = undefined;
        this.store.setState({ levelName: level.levelName });
        this.refreshStatus();
        return;
      }
      if (active) {
        const nextIds = collectIds(level);
        const removed = [
          ...collectIds(getLevelSnapshot(this.store.getState())),
        ].some((id) => !nextIds.has(id));
        if (!removed) return; // Merge this author's finished gesture by stable ID.
        this.applying = true;
        this.store.getState().actions.getActiveTool()?.cancelInteraction();
        this.store.history.cancelActive();
        this.patch({
          message:
            "The shared geometry changed. Your unfinished edit was cancelled.",
        });
        this.applying = false;
      }
      this.applying = true;
      const fitAfterLoad = !this.loaded && !this.created;
      if (!this.loaded) {
        this.store.setState({
          fileSession: new FileSession(this.store),
          layerControls: {
            ...(this.created
              ? this.previous.layerControls
              : emptyLayerControls),
            fadeLockedLayers:
              this.store.getState().layerControls.fadeLockedLayers,
          },
          testStarts: this.created
            ? this.previous.testStarts
            : emptyTestStarts(),
          testStartMenu: null,
          testStartRename: null,
          referenceImages: this.previous.referenceImages,
          isPlayMode: false,
          documentSession: {
            ...this.previous.documentSession,
            clipboardSessionId: crypto.randomUUID(),
            baselineLevel: level,
            origin: {
              kind: "workspace",
              label: "Shared room",
              canOverwrite: false,
            },
            displayName: level.levelName,
            hasExternalHandle: false,
            lastSavedAt: undefined,
            pendingRecovery: true,
          },
        });
        this.loaded = true;
        this.store.history.clear();
        this.patch({ initialized: true });
      } else if (
        this.remotePending &&
        this.store.getState().actions.getActiveTool()?.isInteracting?.()
      ) {
        this.store.getState().actions.getActiveTool()?.cancelInteraction();
        this.patch({
          message:
            "The shared level changed. Your drawing preview was cancelled.",
        });
      }
      identifyRoomObjectPositions(level);
      this.store.setState((state) => {
        const starts = this.readTestStarts(state);
        const updated = {
          ...level,
          ...starts.update,
          topologyInspection: null,
          toolState: remapRoomSelection(
            state.toolState,
            starts.positions,
            level,
          ),
        };
        return {
          ...updated,
          toolState: reconcileLayerSelection({ ...state, ...updated }),
        };
      });
      this.remotePending = undefined;
      this.patch({ levelRevision: rideLevelRevision(level) });
      if (fitAfterLoad) this.store.getState().actions.triggerFitToView();
      this.refreshStatus();
    } catch (error) {
      this.fail(error);
    } finally {
      this.applying = false;
    }
  }

  private readTestStarts(state: EditorState) {
    const testStarts = this.document.readTestStarts(state.testStarts);
    const byId = new Map(
      testStarts.items.map((item) => [item.id, item.position]),
    );
    const positions = new Map(
      state.testStarts.items.map((item) => [item.position, byId.get(item.id)]),
    );
    const renameId = state.testStartRename?.id;
    const menuId = state.testStartMenu?.id;
    return {
      positions,
      update: {
        testStarts,
        testStartRename:
          renameId && !byId.has(renameId) ? null : state.testStartRename,
        testStartMenu: menuId && !byId.has(menuId) ? null : state.testStartMenu,
      },
    };
  }

  private fail(error: unknown) {
    this.patch({
      status: "error",
      message:
        typeof error === "string"
          ? error
          : error instanceof Error
            ? error.message
            : "Could not sync. Leave the room to keep editing locally.",
    });
    this.provider.disconnect();
  }

  private refreshStatus() {
    if (
      this.stopped ||
      this.reconnectPaused ||
      this.store.getState().collaboration?.status === "error"
    )
      return;
    const synced = this.provider.wsconnected && this.provider.synced;
    const ready = synced && this.editSocket === this.provider.ws;
    if (ready && this.loaded) this.lastConnectedAt = Date.now();
    if (
      synced &&
      !ready &&
      this.loaded &&
      Date.now() - this.lastConnectedAt > 8000
    ) {
      this.fail("Refresh Bear Editor after the room server has been updated.");
      return;
    }
    let status: CollaborationState["status"];
    if (!navigator.onLine) status = "offline";
    else if (ready && this.loaded)
      status = this.pendingEdit
        ? "sharing"
        : this.provider.awareness.getStates().size > 1
          ? "active"
          : "waiting";
    else if (
      Date.now() - Math.max(this.startedAt, this.lastConnectedAt) >
      20000
    )
      status = "offline";
    else status = this.loaded ? "reconnecting" : "connecting";
    if (this.store.getState().collaboration?.status !== status) {
      if (status === "offline" || status === "reconnecting") {
        this.store.getState().actions.getActiveTool()?.cancelInteraction();
        this.store.history.cancelActive();
        if (this.pendingEdit) {
          this.pendingEdit.checkBeforeRetry = true;
          this.scheduleConfirmedLevel();
        }
      }
      this.patch({
        status,
        ...(status === "active" || status === "waiting"
          ? { message: undefined }
          : {}),
      });
    }
    if (status === "sharing") this.sendPendingEdit();
    if (canEditRoom(status) && this.created && !this.trackedRoomOpened)
      this.trackedRoomOpened = trackEvent("collaboration_room_opened");
    if (status === "active" && this.access?.owner && !this.trackedRoomShared)
      this.trackRoomShared(this.access.generation);
  }

  private trackRoomShared(generation: string) {
    const key = `bear-room-shared:${this.invite}`;
    try {
      this.trackedRoomShared = localStorage.getItem(key) === generation;
    } catch {
      // Storage can be unavailable. The session flag still prevents repeats.
    }
    if (this.trackedRoomShared) return;
    this.trackedRoomShared = trackEvent("collaboration_room_shared");
    if (!this.trackedRoomShared) return;
    try {
      localStorage.setItem(key, generation);
    } catch {
      // The event has already been sent for this session.
    }
  }

  private trackSharedEdit() {
    if (
      !this.trackedSharedEdit &&
      this.store.getState().collaboration?.status === "active" &&
      this.provider.awareness.getStates().size > 1
    )
      this.trackedSharedEdit = trackEvent("collaboration_shared_edit");
  }

  private updateParticipants() {
    const { participants, localProfile } = readRoomParticipants(
      this.provider.awareness.getStates(),
      this.document.doc.clientID,
    );
    const previous = this.store.getState().collaboration;
    const following = previous?.following;
    this.patch({
      participants,
      localProfile,
      ...(!participants.some((p) => p.id === following)
        ? { following: undefined }
        : {}),
    });
    if (
      !getSpectatedRider(previous) &&
      getSpectatedRider(this.store.getState().collaboration)
    ) {
      this.store.getState().actions.getActiveTool()?.cancelInteraction();
      this.store.history.cancelActive();
    }
  }

  updateProfile(profile: { name: string; avatar: Avatar }) {
    if (this.stopped) return;
    this.provider.awareness.setLocalStateField("person", {
      name: profile.name.trim().slice(0, 24) || "Rider",
      avatar: profile.avatar,
    });
  }

  publishView(
    view: Pick<
      Participant,
      | "mode"
      | "camera"
      | "cursor"
      | "following"
      | "ride"
      | "rideTime"
      | "rideRevision"
      | "collectedApples"
    >,
    draft: DraftPayload | undefined,
  ) {
    if (this.stopped || !this.loaded) return;
    const presence = { ...view, draft };
    const serialized = JSON.stringify(presence);
    if (serialized !== this.lastPresence) {
      this.lastPresence = serialized;
      this.provider.awareness.setLocalStateField("view", presence);
    }
  }
  get url() {
    return inviteUrl(this.invite);
  }

  async endRoom() {
    if (this.access?.owner) await manageRoom(this.invite, this.access, "end");
  }
  async lockRoom(password: string) {
    if (!this.access?.owner) return;
    await manageRoom(this.invite, this.access, "lock", password);
    this.patch({ locked: Boolean(password) });
  }
  async kickParticipant(id: number) {
    if (this.access?.owner)
      await manageRoom(this.invite, this.access, "kick", String(id));
  }

  leave() {
    if (this.stopped) return;
    this.store.getState().actions.getActiveTool()?.cancelInteraction();
    this.store.history.cancelActive();
    this.stopped = true;
    clearInterval(this.timer);
    for (const dispose of this.disposers) dispose();
    this.provider.awareness.setLocalState(null);
    this.provider.destroy();
    this.document.destroy();
    this.store.history.setCollaborationBridge();
    this.store.setState({ collaboration: undefined });
    if (!this.loaded) {
      const { fileSession, documentSession, testStarts, referenceImages } =
        this.previous;
      this.store.setState({
        ...getLevelSnapshot(this.previous),
        fileSession,
        documentSession,
        testStarts,
        referenceImages,
        isPlayMode: false,
      });
    }
    this.store.getState().actions.getActiveTool()?.clear?.();
    this.store.getState().actions.setToolState("select", {
      selectedVertices: [],
      selectedObjects: [],
      selectedPictures: [],
    });
    this.store.history.clear();
  }
}
function collectIds(level: EditorLevel) {
  return new Set(
    [
      ...level.polygons.flatMap((p) => [p, ...p.vertices]),
      ...level.apples,
      ...level.killers,
      ...level.flowers,
      ...level.pictures,
    ]
      .map(getRoomId)
      .filter((id): id is string => !!id),
  );
}
