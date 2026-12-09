import { AvatarButton } from "./avatar";
import { RoomPresence } from "./presence";
import { toggleFollowingCamera } from "./follow-camera";
import { useEffect, useRef, useState } from "react";
import type { RefObject } from "react";
import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import {
  Popover,
  PopoverClose,
  PopoverTrigger,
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
import {
  RoomOptions,
  RoomPasswordField,
  RoomPasswordSwitch,
} from "./room-options";
import { roomAvatars, type RoomAvatar } from "./types";

const avatarChoices = Object.keys(roomAvatars) as RoomAvatar[];

function initialAvatar(): RoomAvatar {
  try {
    const saved = localStorage.getItem("bear-room-avatar");
    const match = avatarChoices.find((value) => value === saved);
    if (match) return match;
  } catch {
    /* Storage may be unavailable. */
  }
  return "apple";
}

function rememberProfile(name: string, avatar: RoomAvatar) {
  try {
    localStorage.setItem("bear-room-name", name);
    localStorage.setItem("bear-room-avatar", avatar);
  } catch {
    /* Storage may be unavailable. */
  }
}

export default function RoomPanel({
  open,
  onOpenChange,
  canvasRef,
  anchor,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  canvasRef: RefObject<HTMLCanvasElement | null>;
  anchor: PopoverContentProps["anchor"];
}) {
  const store = useEditorStore();
  const room = useEditor((state) => state.collaboration);
  const { confirmDiscardChanges } = useEditorDocumentGuard();
  const sessionRef = useRef<RoomSession | null>(null);
  const returnUrl = useRef<string>();
  const opening = useRef<AbortController | null>(null);
  const [invite, setInvite] = useState<string | null>(inviteFromLocation);
  const legacyInvite = Boolean(invite && !isNamedRoom(invite));
  const [name, setName] = useState(() => {
    const fallback = invite && isNamedRoom(invite) ? invite.slice(0, 24) : "";
    try {
      return localStorage.getItem("bear-room-name")?.trim() || fallback;
    } catch {
      return fallback;
    }
  });
  const [avatar, setAvatar] = useState(initialAvatar);
  const [roomInput, setRoomInput] = useState("");
  const [optionsOpen, setOptionsOpen] = useState(false);
  const [createLocked, setCreateLocked] = useState(false);
  const key = legacyInvite
    ? invite
    : roomName(roomInput) || roomName(invite ?? name);
  const autoStarted = useRef<string | null>(null);
  const [error, setError] = useState<string>();
  const [missingRoom, setMissingRoom] = useState<string>();
  const [copied, setCopied] = useState(false);
  const [starting, setStarting] = useState(false);
  const [password, setPassword] = useState("");
  const [passwordRequired, setPasswordRequired] = useState(false);
  const nicknameRef = useRef<HTMLInputElement>(null);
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
    [],
  );
  useEffect(() => {
    const changed = () => {
      if (!sessionRef.current) setInvite(inviteFromLocation());
    };
    window.addEventListener("hashchange", changed);
    return () => window.removeEventListener("hashchange", changed);
  }, []);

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
  const start = async (create = false) => {
    const nickname = name.trim() || (!legacyInvite && key);
    if (
      opening.current ||
      sessionRef.current ||
      !key ||
      !nickname ||
      ((createLocked || passwordRequired) && !password)
    )
      return;
    if (!legacyInvite && !isNamedRoom(key)) {
      setOptionsOpen(true);
      setError(`Use 1–${ROOM_NAME_MAX_LENGTH} letters, numbers or hyphens.`);
      return;
    }
    setError(undefined);
    setStarting(true);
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
        if (store.getState().documentSession.clipboardSessionId !== documentId)
          throw new Error("The open level changed. Open the room again.");
      };
      if (isNamedRoom(key)) {
        const candidate = create ? new RoomDocument() : undefined;
        try {
          candidate?.seed(structuredClone(snapshot), initial.testStarts);
          const result = await prepareRoom(key, {
            password,
            signal,
            creation: candidate
              ? { document: candidate, locked: createLocked }
              : undefined,
          });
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
          history.replaceState(history.state, "", editorUrlWithoutInvite());
          setInvite(null);
          return;
        }
      }
      const session = new RoomSession(
        store,
        key,
        { name: nickname, avatar },
        access,
        created,
      );
      sessionRef.current = session;
      const nextName = nickname.slice(0, 24);
      setName(nextName);
      rememberProfile(nextName, avatar);
      returnUrl.current = editorUrlWithoutInvite();
      history.replaceState(history.state, "", session.url);
      setOptionsOpen(false);
      setPassword("");
      setPasswordRequired(false);
      setMissingRoom(undefined);
      setCreateLocked(false);
    } catch (error) {
      if (signal.aborted) return;
      if (error instanceof RoomNotFound) {
        setMissingRoom(key);
        setPassword("");
        setPasswordRequired(false);
        onOpenChange(true);
        if (invite !== key) return;
      }
      if (error instanceof RoomPasswordRequired) {
        setMissingRoom(undefined);
        setRoomInput(key);
        setPasswordRequired(true);
        onOpenChange(true);
      }
      setError(
        error instanceof Error ? error.message : "Could not connect to room.",
      );
    } finally {
      if (opening.current === controller) {
        opening.current = null;
        setStarting(false);
      }
    }
  };
  useEffect(() => {
    if (!invite) {
      autoStarted.current = null;
      return;
    }
    if (autoStarted.current === invite || !isNamedRoom(invite)) return;
    let cancelled = false;
    queueMicrotask(() => {
      if (cancelled) return;
      autoStarted.current = invite;
      void start();
    });
    return () => {
      cancelled = true;
    };
  });
  useEffect(() => {
    if (open && passwordRequired) passwordRef.current?.focus();
  }, [open, passwordRequired]);
  const leave = () => {
    sessionRef.current?.leave();
    sessionRef.current = null;
    if (returnUrl.current) {
      history.replaceState(history.state, "", returnUrl.current);
      returnUrl.current = undefined;
    }
    setInvite(null);
    setRoomInput("");
    setOptionsOpen(false);
    setCreateLocked(false);
    setError(undefined);
    setCopied(false);
    setPassword("");
    setPasswordRequired(false);
    setMissingRoom(undefined);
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
    (room?.hasUnsharedEdit
      ? "Your last edit may not have been shared."
      : "Connection lost. Editing is paused.");
  const creating = !legacyInvite && (createLocked || missingRoom === key);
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
  const commitProfile = (nextName: string, nextAvatar = avatar) => {
    const session = sessionRef.current;
    if (!session) return;
    setName(nextName);
    session.updateProfile({ name: nextName, avatar: nextAvatar });
    rememberProfile(nextName, nextAvatar);
  };
  const avatarPicker = (
    <Popover>
      <PopoverTrigger>
        <AvatarButton
          avatar={avatar}
          aria-label="Choose avatar"
          style={{ borderColor: room?.localProfile?.color }}
        />
      </PopoverTrigger>
      <ToolbarPopoverContent aria-label="Choose avatar" align="start">
        <div className="flex flex-wrap gap-1">
          {avatarChoices.map((choice) => (
            <PopoverClose key={choice}>
              <AvatarButton
                avatar={choice}
                title={roomAvatars[choice]}
                aria-label={roomAvatars[choice]}
                aria-pressed={avatar === choice}
                variant={avatar === choice ? "accent" : "default"}
                onClick={() => {
                  commitProfile(name, choice);
                  setAvatar(choice);
                }}
              />
            </PopoverClose>
          ))}
        </div>
      </ToolbarPopoverContent>
    </Popover>
  );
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
      {room &&
        (room.message ||
          room.status === "offline" ||
          room.status === "reconnecting") &&
        !open && (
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
        initialFocus={() =>
          room ? true : (passwordRef.current ?? nicknameRef.current ?? true)
        }
        className="max-h-[var(--available-height)] w-72 overflow-auto bg-screen/90 p-3"
      >
        {!room ? (
          <form
            className="flex flex-col gap-3"
            autoComplete="off"
            onSubmit={(event) => {
              event.preventDefault();
              void start(creating);
            }}
          >
            <div className="flex flex-col gap-1.5">
              <label htmlFor="room-nickname" className="text-xs font-medium">
                Nickname
              </label>
              <div className="flex items-center gap-2">
                {avatarPicker}
                <Input
                  ref={nicknameRef}
                  id="room-nickname"
                  className="flex-1"
                  required={legacyInvite}
                  disabled={starting}
                  maxLength={24}
                  value={name}
                  onChange={(event) => {
                    setName(event.target.value);
                    setMissingRoom(undefined);
                    setError(undefined);
                  }}
                  placeholder="Your nickname"
                  autoComplete="off"
                  autoCorrect="off"
                  autoCapitalize="none"
                  spellCheck={false}
                />
              </div>
            </div>
            {!legacyInvite && (
              <RoomOptions
                open={optionsOpen}
                onOpenChange={setOptionsOpen}
                nameInput={{
                  value: roomInput,
                  disabled: starting,
                  placeholder: name,
                  onChange: (event) => {
                    setRoomInput(event.target.value);
                    setMissingRoom(undefined);
                    setError(undefined);
                    if (passwordRequired) {
                      setPasswordRequired(false);
                      setPassword("");
                    }
                  },
                }}
              >
                <RoomPasswordSwitch
                  checked={createLocked || passwordRequired}
                  disabled={starting || passwordRequired}
                  onCheckedChange={(checked) => {
                    setCreateLocked(checked);
                    setPassword("");
                    setError(undefined);
                  }}
                />
                {createLocked && passwordField}
              </RoomOptions>
            )}
            {passwordRequired && passwordField}
            {error && (
              <p role="alert" className="text-xs text-amber-500">
                {error}
              </p>
            )}
            {creating && (
              <p className="text-xs text-secondary">
                The current level will be shared
                {createLocked
                  ? " with anyone who has the password."
                  : " with anyone who knows the room name."}
              </p>
            )}
            <div className="flex justify-end">
              <Button
                type="submit"
                size="sm"
                variant="accent"
                disabled={
                  !key ||
                  (legacyInvite && !name.trim()) ||
                  starting ||
                  ((createLocked || passwordRequired) && !password)
                }
              >
                {starting ? "Opening…" : "Open room"}
              </Button>
            </div>
          </form>
        ) : (
          <JoinedRoomPanel
            room={room}
            name={name}
            avatarPicker={avatarPicker}
            onRename={commitProfile}
            inviteLink={sessionRef.current?.url}
            copied={copied}
            onCopyLink={copyLink}
            connectionMessage={connectionMessage}
            error={error}
            options={{
              open: optionsOpen,
              onOpenChange: setOptionsOpen,
              editingLock,
              onEditingLockChange: setEditingLock,
              password,
              onPasswordChange: setPassword,
            }}
            managing={managing}
            onFollow={(id) => {
              toggleFollowingCamera(store, id);
              onOpenChange(false);
            }}
            onKick={(id) =>
              manage(async () => {
                await sessionRef.current?.kickParticipant(id);
              })
            }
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
