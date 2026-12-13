import { RoomPresence } from "./presence";
import { useCallback, useEffect, useRef, useState } from "react";
import type { MutableRefObject, RefObject } from "react";
import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import {
  ToolbarPopoverContent,
  type PopoverContentProps,
} from "~/components/ui/popover";
import { getLevelSnapshot } from "../editor-store";
import { RoomDocument } from "./document";
import { useEditor, useEditorStore } from "../use-editor-store";
import { useEditorDocumentGuard } from "../session/document-guard";
import {
  editorUrlWithoutInvite,
  inviteFromLocation,
  isNamedRoom,
  prepareRoom,
  ROOM_NAME_MAX_LENGTH,
  roomName,
  RoomNotFound,
  RoomPasswordRequired,
  type RoomAccess,
} from "./transport";
import { RoomSession } from "./session";
import { JoinedRoomPanel } from "./joined-room-panel";
import { RoomPasswordField, RoomPasswordSwitch } from "./room-options";
import {
  initialRoomProfile,
  rememberRoomProfile,
  watchRoomProfile,
} from "./profile";

export default function RoomPanel({
  open,
  onOpenChange,
  canvasRef,
  anchor,
  sessionRef,
  onConnectionPendingChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  canvasRef: RefObject<HTMLCanvasElement | null>;
  anchor: PopoverContentProps["anchor"];
  sessionRef: MutableRefObject<RoomSession | null>;
  onConnectionPendingChange: (pending: boolean) => void;
}) {
  const store = useEditorStore();
  const room = useEditor((state) => state.collaboration);
  const { confirmDiscardChanges } = useEditorDocumentGuard();
  const returnUrl = useRef<string>();
  const opening = useRef<AbortController | null>(null);
  const [invite, setInvite] = useState<string | null>(null);
  const [roomInput, setRoomInput] = useState("");
  const [createLocked, setCreateLocked] = useState(false);
  const [error, setError] = useState<string>();
  const [copied, setCopied] = useState(false);
  const [starting, setStarting] = useState(false);
  const [password, setPassword] = useState("");
  const [passwordRequired, setPasswordRequired] = useState(false);
  const roomNameRef = useRef<HTMLInputElement>(null);
  const passwordRef = useRef<HTMLInputElement>(null);
  const [editingLock, setEditingLock] = useState(false);
  const [managing, setManaging] = useState(false);
  const copyTimer = useRef<ReturnType<typeof setTimeout>>();
  useEffect(
    () => () => {
      opening.current?.abort();
      opening.current = null;
      sessionRef.current?.leave();
      sessionRef.current = null;
      clearTimeout(copyTimer.current);
    },
    [sessionRef],
  );

  useEffect(
    () =>
      watchRoomProfile(() => {
        const session = sessionRef.current;
        if (session)
          session.updateProfile(
            initialRoomProfile(session.access?.playerNumber),
          );
      }),
    [sessionRef],
  );

  const copyLink = async (url: string) => {
    try {
      await navigator.clipboard.writeText(url);
      if (sessionRef.current?.url !== url) return;
      setCopied(true);
      setError(undefined);
      clearTimeout(copyTimer.current);
      copyTimer.current = setTimeout(() => setCopied(false), 2500);
    } catch {
      if (sessionRef.current?.url === url)
        setError("Could not copy the invite link.");
    }
  };
  const start = useCallback(
    async ({
      key,
      create = false,
      locked = false,
      password = "",
      fromInvite = false,
    }: {
      key: string;
      create?: boolean;
      locked?: boolean;
      password?: string;
      fromInvite?: boolean;
    }) => {
      if (opening.current || sessionRef.current) return;
      if (!isNamedRoom(key) && !fromInvite) {
        setError(
          `Use 1–${ROOM_NAME_MAX_LENGTH} letters, numbers or hyphens, starting with a letter or number.`,
        );
        return;
      }
      setError(undefined);
      setStarting(true);
      onConnectionPendingChange(true);
      const controller = new AbortController();
      opening.current = controller;
      const { signal } = controller;
      try {
        let created = false;
        let access: RoomAccess | undefined;
        if (create) {
          store.getState().actions.getActiveTool()?.cancelInteraction();
          store.history.cancelActive();
        }
        const initial = store.getState();
        const documentId = initial.documentSession.clipboardSessionId;
        const snapshot = getLevelSnapshot(initial);
        const checkDocument = () => {
          signal.throwIfAborted();
          if (
            store.getState().documentSession.clipboardSessionId !== documentId
          )
            throw new Error("The open level changed. Open the room again.");
        };
        if (isNamedRoom(key)) {
          const createFromInvite = fromInvite && !password;
          const candidate = create || createFromInvite ? new RoomDocument() : undefined;
          try {
            candidate?.seed(structuredClone(snapshot), initial.testStarts);
            const creation = candidate
              ? { document: candidate, locked }
              : undefined;
            // A password can authorize an existing room or protect a new one.
            // The server rejects create-locked for existing rooms, so try joining
            // first only when a password was supplied for a potentially new room.
            const result = creation?.locked || createFromInvite
              ? await prepareRoom(key, { password, signal }).catch((error) => {
                  if (!(error instanceof RoomNotFound)) throw error;
                  checkDocument();
                  return prepareRoom(key, { password, signal, creation });
                })
              : await prepareRoom(key, { password, signal, creation });
            created = result.created;
            access = result;
          } finally {
            candidate?.doc.destroy();
          }
        }
        checkDocument();
        const current = store.getState();
        if (
          current.documentSession.dirty &&
          (!created ||
            JSON.stringify(snapshot) !==
              JSON.stringify(getLevelSnapshot(current)))
        ) {
          const confirmed = await confirmDiscardChanges("join-room");
          checkDocument();
          if (!confirmed) {
            if (fromInvite) {
              history.replaceState(history.state, "", editorUrlWithoutInvite());
              setInvite(null);
              setRoomInput("");
              setPassword("");
              setPasswordRequired(false);
              onOpenChange(false);
            }
            return;
          }
        }
        const profile = initialRoomProfile(access?.playerNumber);
        const session = new RoomSession(store, key, profile, access, created);
        sessionRef.current = session;
        rememberRoomProfile({ avatar: profile.avatar });
        returnUrl.current = editorUrlWithoutInvite();
        history.replaceState(history.state, "", session.url);
        if (fromInvite) onOpenChange(false);
        setPassword("");
        setPasswordRequired(false);
        setCreateLocked(false);
      } catch (error) {
        if (signal.aborted) return;
        if (error instanceof RoomNotFound) {
          setPassword("");
          setPasswordRequired(false);
        }
        if (error instanceof RoomPasswordRequired) {
          setRoomInput(key);
          setPasswordRequired(true);
          setCreateLocked(false);
        }
        onOpenChange(true);
        setError(
          error instanceof Error ? error.message : "Could not connect to room.",
        );
      } finally {
        if (opening.current === controller) {
          opening.current = null;
          setStarting(false);
          onConnectionPendingChange(false);
        }
      }
    },
    [confirmDiscardChanges, onConnectionPendingChange, onOpenChange, sessionRef, store],
  );

  useEffect(() => {
    const joinInvitation = () => {
      if (sessionRef.current || opening.current) return;
      const key = inviteFromLocation();
      setInvite(key);
      setRoomInput(key && isNamedRoom(key) ? key : "");
      setCreateLocked(false);
      setPasswordRequired(false);
      setPassword("");
      setError(undefined);
      if (key) void start({ key, fromInvite: true });
      else onConnectionPendingChange(false);
    };
    joinInvitation();
    window.addEventListener("hashchange", joinInvitation);
    return () => window.removeEventListener("hashchange", joinInvitation);
  }, [onConnectionPendingChange, sessionRef, start]);

  useEffect(() => {
    if (open && passwordRequired && !starting) passwordRef.current?.focus();
  }, [open, passwordRequired, starting]);
  const leave = () => {
    sessionRef.current?.leave();
    sessionRef.current = null;
    if (returnUrl.current) {
      history.replaceState(history.state, "", returnUrl.current);
      returnUrl.current = undefined;
    }
    setInvite(null);
    setRoomInput("");
    setCreateLocked(false);
    setError(undefined);
    setCopied(false);
    setPassword("");
    setPasswordRequired(false);
    setEditingLock(false);
    clearTimeout(copyTimer.current);
    onOpenChange(false);
  };
  const leaveRoom = async () => {
    const session = sessionRef.current;
    if (
      store.getState().collaboration?.hasUnsharedEdit &&
      !(await confirmDiscardChanges("leave-room"))
    )
      return;
    if (sessionRef.current === session) leave();
  };
  const reconnect =
    room?.status === "paused" || room?.status === "offline"
      ? () => sessionRef.current?.reconnect()
      : undefined;
  const connectionMessage =
    room?.message ??
    (reconnect || room?.status === "reconnecting"
      ? "Disconnected. Shared editing is paused."
      : undefined);
  const manage = async (action: () => Promise<void>) => {
    setManaging(true);
    setError(undefined);
    try {
      await action();
    } catch (error) {
      setError(
        error instanceof Error ? error.message : "Could not update room.",
      );
    } finally {
      setManaging(false);
    }
  };
  const passwordField = (
    <RoomPasswordField
      ref={passwordRequired ? passwordRef : undefined}
      id="room-password"
      value={password}
      disabled={starting}
      onChange={(event) => setPassword(event.target.value)}
    />
  );
  return (
    <>
      {room?.initialized && sessionRef.current && (
        <RoomPresence session={sessionRef.current} canvasRef={canvasRef} />
      )}
      {connectionMessage && !open && (
        <div
          role="status"
          className="absolute right-4 bottom-16 z-40 flex max-w-[calc(100%-2rem)] items-center gap-2 rounded-lg border border-default bg-screen p-3 text-xs shadow-lg"
        >
          <span>{connectionMessage}</span>
          {reconnect ? (
            <Button size="sm" onClick={reconnect}>
              Reconnect to room
            </Button>
          ) : (
            <Button size="sm" onClick={() => onOpenChange(true)}>
              Room
            </Button>
          )}
        </div>
      )}
      <ToolbarPopoverContent
        anchor={anchor}
        aria-label="Room"
        backdrop
        initialFocus={() =>
          room ? true : (passwordRef.current ?? roomNameRef.current ?? true)
        }
        className="max-h-[var(--available-height)] w-72 overflow-auto bg-screen p-3"
      >
        {!room ? (
          <form
            className="flex flex-col gap-3"
            autoComplete="off"
            onSubmit={(event) => {
              event.preventDefault();
              void start({
                key: invite ?? roomName(roomInput),
                create: !invite && !passwordRequired,
                locked: createLocked,
                password,
                fromInvite: invite !== null,
              });
            }}
          >
            {(!invite || isNamedRoom(invite)) && (
              <div className="flex flex-col gap-1.5">
                <label htmlFor="room-name" className="text-xs font-medium">
                  Room name
                </label>
                <Input
                  ref={roomNameRef}
                  id="room-name"
                  required
                  maxLength={ROOM_NAME_MAX_LENGTH}
                  autoComplete="off"
                  autoCapitalize="none"
                  spellCheck={false}
                  value={roomInput}
                  disabled={starting}
                  onChange={(event) => {
                    if (invite) {
                      history.replaceState(
                        history.state,
                        "",
                        editorUrlWithoutInvite(),
                      );
                      setInvite(null);
                    }
                    setRoomInput(event.target.value);
                    setError(undefined);
                    setPasswordRequired(false);
                    setCreateLocked(false);
                    setPassword("");
                  }}
                />
              </div>
            )}
            {!invite && !passwordRequired && (
              <RoomPasswordSwitch
                checked={createLocked}
                disabled={starting}
                onCheckedChange={(checked) => {
                  setCreateLocked(checked);
                  setPassword("");
                  setError(undefined);
                }}
              />
            )}
            {(createLocked || passwordRequired) && passwordField}
            {error && (
              <p role="alert" className="text-xs text-amber-500">
                {error}
              </p>
            )}
            <div className="flex justify-end">
              <Button
                type="submit"
                size="sm"
                variant="accent"
                disabled={
                  (!invite && !roomInput.trim()) ||
                  starting ||
                  ((createLocked || passwordRequired) && !password)
                }
              >
                {invite || passwordRequired
                  ? starting
                    ? "Joining…"
                    : "Join room"
                  : starting
                    ? "Opening…"
                    : "Open room"}
              </Button>
            </div>
          </form>
        ) : (
          <JoinedRoomPanel
            room={room}
            inviteLink={sessionRef.current?.url}
            copied={copied}
            onCopyLink={copyLink}
            connectionMessage={connectionMessage}
            error={error}
            options={{
              editingLock,
              onEditingLockChange: setEditingLock,
              password,
              onPasswordChange: setPassword,
            }}
            managing={managing}
            onLock={(password) =>
              manage(async () => {
                await sessionRef.current?.lockRoom(password);
                if (password) {
                  setEditingLock(false);
                  setPassword("");
                }
              })
            }
            onEnd={() =>
              manage(async () => {
                const session = sessionRef.current;
                await session?.endRoom();
                if (sessionRef.current === session) leave();
              })
            }
            onLeave={leaveRoom}
            onReconnect={reconnect}
          />
        )}
      </ToolbarPopoverContent>
      {copied && !open && (
        <div
          role="status"
          className="pointer-events-none fixed right-4 bottom-16 z-[60] rounded-lg border border-default bg-screen px-4 py-2 text-sm shadow-lg"
        >
          Link copied
        </div>
      )}
    </>
  );
}
