import type { Doc, Transaction } from "yjs";
import type { EditorStore } from "../editor-store";
import { getLevelSnapshot } from "../editor-store";
import type { EditorLevel } from "../elma-types";
import type { SelectToolState } from "../edit-mode/tools/select-tool";
import { FileSession } from "../helpers/file-session";
import { emptyTestStarts } from "../test-starts";
import { RoomDocument, LOCAL_EDIT } from "./document";
import { getRoomId, identify } from "./identity";
import {
  createTransport,
  inviteUrl,
  manageRoom,
  type RoomAccess,
} from "./transport";
import type { Avatar, CollaborationState, Participant } from "./types";
import { canEditRoom, roomAvatars } from "./types";
import type { EditorHistoryActionKind } from "../history/editor-history-actions";
import { readDraft, type DraftPayload } from "./drafts";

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
const colors = [
  "#f7a652",
  "#62d7c6",
  "#b29cff",
  "#f68ab1",
  "#89c96c",
  "#72b9ff",
];
const avatars = new Set<string>([
  ...Object.keys(roomAvatars),
  "barrel",
  "bush2",
  "mushroom",
  "rider",
  "flag",
]);

export class RoomSession {
  readonly document = new RoomDocument();
  readonly provider: ReturnType<typeof createTransport>;
  readonly previous: ReturnType<EditorStore["getState"]>;
  private disposers: (() => void)[] = [];
  private timer: ReturnType<typeof setInterval>;
  private startedAt = Date.now();
  private lastConnectedAt = Date.now();
  private loaded = false;
  private stopped = false;
  private applying = false;
  private queued = false;
  private remotePending?: "title" | "level";
  private lastPresence = "";
  private lastPingAt = 0;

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
      this.document.doc.destroy();
      throw error;
    }
    store.setState({
      collaboration: {
        status: "connecting",
        initialized: false,
        canUndo: false,
        canRedo: false,
        hasUnsavedPreviousLevel: this.previous.documentSession.dirty,
        invite,
        owner: access?.owner,
        locked: access?.locked,
        participants: [],
      },
    });
    // Keep the previous document and its file handle untouched until initial
    // sync has supplied a valid initialized document. Guests never seed.
    store.history.setCollaborationBridge({
      referenceImages: this.previous.referenceImages,
      undo: () => this.restoreHistory("undo"),
      redo: () => this.restoreHistory("redo"),
      allowEdit: (action) => {
        const personal =
          action.kind.startsWith("reference-image.") ||
          (action.kind.startsWith("test-start.") &&
            action.kind !== "test-start.promote");
        if (personal) return true;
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
          this.document.commit(
            getLevelSnapshot(before),
            getLevelSnapshot(after),
          );
          this.updateHistoryAvailability();
          identify(after.start, "start");
          for (const apple of after.apples)
            identify(apple.position, getRoomId(apple)!);
          for (const picture of after.pictures)
            identify(picture.position, getRoomId(picture)!);
          if (this.remotePending) this.scheduleApply();
        } catch (error) {
          // Keep the rejected local edit visible for export/recovery. Never send
          // it to peers or silently replace it with a remote snapshot.
          this.fail(error);
        }
      },
    });
    this.updateProfile(profile);
    const update = (
      _update: Uint8Array,
      origin: unknown,
      _doc: Doc,
      { changed }: Transaction,
    ) => {
      if (origin !== LOCAL_EDIT) {
        const titleOnly =
          changed.size === 1 &&
          [...changed].some(
            ([type, keys]) =>
              Object.is(type, this.document.root) &&
              keys.size === 1 &&
              keys.has("levelName"),
          );
        if (this.remotePending !== "level")
          this.remotePending = titleOnly ? "title" : "level";
        this.scheduleApply();
      }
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
    const transportStatus = () => this.refreshStatus();
    this.provider.on("status", transportStatus);
    this.provider.on("sync", transportStatus);
    const heartbeat = (message: string) => {
      if (message === "pong") this.provider.wsLastMessageReceived = Date.now();
      if (message === "lock:true" || message === "lock:false")
        this.patch({ locked: message === "lock:true" });
    };
    const closed = (event: CloseEvent) => {
      if (event.code === 4000 || event.code === 4001 || event.code === 4002) {
        this.provider.shouldConnect = false;
        this.store.getState().actions.getActiveTool()?.cancelInteraction();
        this.store.history.cancelActive();
        this.patch({
          status: "error",
          message:
            event.code === 4001
              ? "Removed from room. Your local copy is safe."
              : event.code === 4002
                ? "The room rejected an edit. Leave the room to keep editing your local copy."
                : "Room ended. Your local copy is safe.",
          participants: [],
        });
      }
    };
    this.provider.on("custom-message", heartbeat);
    this.provider.on("connection-close", closed);
    this.disposers.push(() => {
      this.provider.off("status", transportStatus);
      this.provider.off("sync", transportStatus);
      this.provider.off("custom-message", heartbeat);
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
        if (now - this.provider.wsLastMessageReceived > 45000)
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
    const status = this.store.getState().collaboration?.status;
    if (this.loaded && canEditRoom(status)) return true;
    this.patch({
      message:
        status === "error" ? "Sync paused." : "Editing paused. Reconnecting…",
    });
    return false;
  }

  private updateHistoryAvailability() {
    const state = this.store.getState().collaboration;
    const { canUndo, canRedo } = this.document;
    if (state && (state.canUndo !== canUndo || state.canRedo !== canRedo))
      this.patch({ canUndo, canRedo });
  }

  private restoreHistory(direction: "undo" | "redo") {
    if (!this.allowSharedEdit()) return;
    const tool = this.store.getState().actions.getActiveTool();
    if (this.store.history.state.getState().active || tool?.isInteracting?.()) {
      tool?.cancelInteraction();
      this.store.history.cancelActive();
      return;
    }
    try {
      const result = this.document.restore(direction);
      this.updateHistoryAvailability();
      if (result === "applied") {
        this.patch({ following: undefined, message: undefined });
        // A pending title-only update must not hide the geometry we just wrote.
        if (this.remotePending === "title") this.remotePending = "level";
        this.apply();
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
      const level = this.document.read();
      const active = this.store.history.state.getState().active;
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
          testStarts: emptyTestStarts(),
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
      const selection = this.store.getState().toolState.select as
        | SelectToolState
        | undefined;
      const selectedVertices = new Set(
        selection?.selectedVertices?.map(({ vertex }) => getRoomId(vertex)),
      );
      const selectedObjects = new Set(
        selection?.selectedObjects?.map(getRoomId),
      );
      const selectedPictures = new Set(
        selection?.selectedPictures?.map(getRoomId),
      );
      identify(level.start, "start");
      for (const apple of level.apples)
        identify(apple.position, getRoomId(apple)!);
      for (const picture of level.pictures)
        identify(picture.position, getRoomId(picture)!);
      this.store.setState((state) => ({
        ...level,
        topologyInspection: null,
        toolState: {
          ...state.toolState,
          select: {
            ...selection,
            selectedVertices: level.polygons.flatMap((polygon) =>
              polygon.vertices
                .filter((v) => selectedVertices.has(getRoomId(v)))
                .map((vertex) => ({ polygon, vertex })),
            ),
            selectedObjects: [
              level.start,
              ...level.apples.map((a) => a.position),
              ...level.killers,
              ...level.flowers,
            ].filter((v) => selectedObjects.has(getRoomId(v))),
            selectedPictures: level.pictures
              .map((p) => p.position)
              .filter((v) => selectedPictures.has(getRoomId(v))),
            hoveredObject: undefined,
            hoveredPictureBounds: undefined,
          },
        },
      }));
      this.remotePending = undefined;
      if (fitAfterLoad) this.store.getState().actions.triggerFitToView();
      this.refreshStatus();
    } catch (error) {
      this.fail(error);
    } finally {
      this.applying = false;
    }
  }

  private fail(error: unknown) {
    this.patch({
      status: "error",
      message:
        error instanceof Error
          ? error.message
          : "Could not sync. Leave the room to keep editing locally.",
    });
    this.provider.disconnect();
  }

  private refreshStatus() {
    if (this.stopped || this.store.getState().collaboration?.status === "error")
      return;
    const synced = this.provider.wsconnected && this.provider.synced;
    if (synced && this.loaded) this.lastConnectedAt = Date.now();
    let status: CollaborationState["status"];
    if (!navigator.onLine) status = "offline";
    else if (synced && this.loaded)
      status =
        this.provider.awareness.getStates().size > 1 ? "active" : "waiting";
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
      }
      this.patch({
        status,
        ...(status === "active" || status === "waiting"
          ? { message: undefined }
          : {}),
      });
    }
  }

  private updateParticipants() {
    const participants: Participant[] = [];
    for (const [id, value] of this.provider.awareness.getStates()) {
      if (id === this.document.doc.clientID) continue;
      const p = value.person;
      const view = value.view;
      if (!p || typeof p.name !== "string" || !avatars.has(p.avatar)) continue;
      const participant: Participant = {
        id,
        name: p.name.slice(0, 24),
        avatar: p.avatar,
        color: colors[id % colors.length],
        mode: view?.mode === "riding" ? "riding" : "editing",
      };
      if (validPoint(view?.cursor)) participant.cursor = view.cursor;
      if (participant.mode === "editing")
        participant.draft = readDraft(view?.draft);
      if (
        validPoint(view?.camera?.center) &&
        Number.isFinite(view.camera.zoom) &&
        view.camera.zoom > 0 &&
        view.camera.zoom < 10000
      )
        participant.camera = view.camera;
      if (Number.isInteger(view?.following))
        participant.following = view.following;
      participants.push(participant);
    }
    participants.sort((a, b) => a.id - b.id);
    const following = this.store.getState().collaboration?.following;
    this.patch({
      participants,
      ...(!participants.some((p) => p.id === following)
        ? { following: undefined }
        : {}),
    });
  }

  updateProfile(profile: { name: string; avatar: Avatar }) {
    if (this.stopped) return;
    const localProfile = {
      name: profile.name.trim().slice(0, 24) || "Rider",
      avatar: profile.avatar,
      color: colors[this.document.doc.clientID % colors.length],
    };
    this.provider.awareness.setLocalStateField("person", localProfile);
    this.patch({ localProfile });
  }

  publishView(
    view: Pick<Participant, "mode" | "camera" | "cursor" | "following">,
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

  leave(restorePrevious = false) {
    if (this.stopped) return;
    this.store.getState().actions.getActiveTool()?.cancelInteraction();
    this.store.history.cancelActive();
    this.stopped = true;
    clearInterval(this.timer);
    for (const dispose of this.disposers) dispose();
    this.provider.awareness.setLocalState(null);
    this.provider.destroy();
    this.document.doc.destroy();
    this.store.history.setCollaborationBridge();
    this.store.setState({ collaboration: undefined });
    if (restorePrevious || !this.loaded) {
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
      if (restorePrevious) this.store.getState().actions.triggerFitToView();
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
function validPoint(value: unknown): value is { x: number; y: number } {
  if (!value || typeof value !== "object") return false;
  const p = value as { x: number; y: number };
  return (
    Number.isFinite(p.x) &&
    Number.isFinite(p.y) &&
    Math.abs(p.x) < 1e9 &&
    Math.abs(p.y) < 1e9
  );
}
