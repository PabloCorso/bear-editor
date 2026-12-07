import { ElmaAvatar } from "./avatar";
import { RoomPresence } from "./presence";
import { useEffect, useRef, useState } from "react";
import type { RefObject } from "react";
import { Button } from "~/components/ui/button";
import { LockSimple, LockSimpleOpen, X } from "@phosphor-icons/react";
import { Input } from "~/components/ui/input";
import { getLevelSnapshot } from "../editor-store";
import { RoomDocument } from "./document";
import { useEditor, useEditorStore } from "../use-editor-store";
import { useEditorDocumentGuard } from "../session/document-guard";
import {
  inviteFromLocation,
  isNamedRoom,
  prepareRoom,
  roomName,
  RoomPasswordRequired,
  type RoomAccess,
} from "./transport";
import { RoomSession } from "./session";
import { roomAvatars, type Avatar, type CollaborationState } from "./types";

const statuses: Record<CollaborationState["status"], string> = {
  connecting: "Connecting…",
  active: "Connected",
  waiting: "Connected",
  reconnecting: "Reconnecting…",
  offline: "Offline",
  error: "Sync paused",
};

function initialAvatar(): Avatar {
  try {
    const saved = localStorage.getItem("bear-room-avatar");
    const match = roomAvatars.find((value) => value === saved);
    if (match) return match;
  } catch {
    /* Storage may be unavailable. */
  }
  return roomAvatars[Math.floor(Math.random() * roomAvatars.length)];
}

const avatarLabels: Record<(typeof roomAvatars)[number], string> = {
  apple: "Apple (animation 1)",
  apple2: "Apple (animation 2)",
  killer: "Killer",
  flower: "Flower",
  barrel: "Barrel",
  bush2: "Bush 2",
  mushroom: "Mushroom",
};

function rememberProfile(name: string, avatar: Avatar) {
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
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  canvasRef: RefObject<HTMLCanvasElement | null>;
}) {
  const store = useEditorStore();
  const room = useEditor((state) => state.collaboration);
  const { confirmDiscardChanges } = useEditorDocumentGuard();
  const sessionRef = useRef<RoomSession | null>(null);
  const [name, setName] = useState(() => {
    try {
      return (
        localStorage.getItem("bear-room-name") ??
        (isNamedRoom(inviteFromLocation() ?? "")
          ? inviteFromLocation()!.slice(0, 24)
          : "")
      );
    } catch {
      return "";
    }
  });
  const [avatar, setAvatar] = useState(initialAvatar);
  const publishedName = useRef("");
  const [choosingAvatar, setChoosingAvatar] = useState(false);
  const [invite, setInvite] = useState<string | null>(inviteFromLocation);
  const [roomInput, setRoomInput] = useState(() =>
    invite && isNamedRoom(invite) ? invite : name,
  );
  const manualName = useRef(Boolean(name && name !== invite));
  const autoStarted = useRef(false);
  const [error, setError] = useState<string>();
  const [copied, setCopied] = useState(false);
  const [starting, setStarting] = useState(false);
  const [password, setPassword] = useState("");
  const [passwordRequired, setPasswordRequired] = useState(false);
  const [editingLock, setEditingLock] = useState(false);
  const [managing, setManaging] = useState(false);
  const copyTimer = useRef<ReturnType<typeof setTimeout>>();
  useEffect(
    () => () => {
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
        setError("Copy the link from the field.");
    }
  };
  const start = async () => {
    const key = invite && !isNamedRoom(invite) ? invite : roomName(roomInput);
    const nickname = name.trim() || key;
    if (starting || sessionRef.current || !key) return;
    if ((!invite || isNamedRoom(invite)) && !isNamedRoom(key)) {
      setError("Use 1–32 letters, numbers or hyphens.");
      return;
    }
    setError(undefined);
    setStarting(true);
    try {
      let created = false;
      let access: RoomAccess | undefined;
      const documentId = store.getState().documentSession.clipboardSessionId;
      const snapshot = getLevelSnapshot(store.getState());
      if (isNamedRoom(key)) {
        const candidate = new RoomDocument();
        try {
          let seedError: unknown;
          try {
            candidate.seed(structuredClone(snapshot));
          } catch (error) {
            seedError = error;
          }
          try {
            const result = await prepareRoom(key, candidate, password);
            created = result.created;
            access = result;
          } catch (error) {
            throw error instanceof RoomPasswordRequired
              ? error
              : (seedError ?? error);
          }
        } finally {
          candidate.doc.destroy();
        }
      }
      if (store.getState().documentSession.clipboardSessionId !== documentId)
        throw new Error("The open level changed. Open the room again.");
      if (
        (!created ||
          (store.getState().documentSession.dirty &&
            JSON.stringify(snapshot) !==
              JSON.stringify(getLevelSnapshot(store.getState())))) &&
        store.getState().documentSession.dirty
      ) {
        const confirmed = await confirmDiscardChanges(true);
        if (!confirmed) {
          if (location.pathname.startsWith("/meet/"))
            history.replaceState(history.state, "", "/");
          setInvite(null);
          return;
        }
      }
      const session = new RoomSession(
        store,
        key,
        { name: nickname, avatar },
        false,
        access,
      );
      sessionRef.current = session;
      publishedName.current = nickname.slice(0, 24);
      setName(publishedName.current);
      rememberProfile(publishedName.current, avatar);
      history.replaceState(history.state, "", session.url);
      setChoosingAvatar(false);
      setPassword("");
      setPasswordRequired(false);
      if (!invite && created) void copyLink(session.url);
    } catch (error) {
      if (error instanceof RoomPasswordRequired) {
        setPasswordRequired(true);
        onOpenChange(true);
      }
      setError(
        error instanceof Error ? error.message : "Could not connect to room.",
      );
    } finally {
      setStarting(false);
    }
  };
  useEffect(() => {
    if (!autoStarted.current && invite && isNamedRoom(invite)) {
      autoStarted.current = true;
      void start();
    }
  });
  const leave = () => {
    sessionRef.current?.leave();
    sessionRef.current = null;
    setInvite(null);
    setRoomInput("");
    manualName.current = true;
    setError(undefined);
    setCopied(false);
    setPassword("");
    setPasswordRequired(false);
    setEditingLock(false);
    clearTimeout(copyTimer.current);
    onOpenChange(false);
  };

  const connected = room?.status === "active" || room?.status === "waiting";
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
  const commitProfile = (nextAvatar = avatar) => {
    const session = sessionRef.current;
    if (!session) return;
    const nextName = name.trim() || publishedName.current;
    publishedName.current = nextName;
    setName(nextName);
    session.updateProfile({ name: nextName, avatar: nextAvatar });
    rememberProfile(nextName, nextAvatar);
  };
  const changeOpen = (nextOpen: boolean) => {
    if (!nextOpen) {
      commitProfile();
      setChoosingAvatar(false);
    }
    onOpenChange(nextOpen);
  };
  const profileFields = (
    <>
      <label htmlFor="room-nickname" className="text-xs font-medium">
        {room ? "Nickname (you)" : "Nickname"}
      </label>
      <div className="flex items-center gap-2">
        <Button
          type="button"
          size="sm"
          iconOnly
          className="border border-default"
          aria-label="Choose avatar"
          aria-expanded={choosingAvatar}
          onClick={() => setChoosingAvatar(!choosingAvatar)}
        >
          <ElmaAvatar avatar={avatar} iconOnly />
        </Button>
        <Input
          id="room-nickname"
          className="flex-1"
          required={Boolean(invite && !isNamedRoom(invite))}
          disabled={starting}
          maxLength={24}
          value={name}
          onChange={(event) => {
            manualName.current = true;
            setName(event.target.value);
          }}
          onBlur={() => commitProfile()}
          onKeyDown={(event) => {
            if (room && event.key === "Enter") {
              event.preventDefault();
              event.currentTarget.blur();
            }
          }}
          placeholder="Your nickname"
          autoComplete="off"
          autoCorrect="off"
          autoCapitalize="none"
          spellCheck={false}
        />
      </div>
      {choosingAvatar && (
        <div
          className="flex flex-wrap gap-1 rounded border border-default p-2"
          role="group"
          aria-label="Choose avatar"
        >
          {roomAvatars.map((choice) => (
            <Button
              key={choice}
              type="button"
              size="sm"
              iconOnly
              title={avatarLabels[choice]}
              aria-label={avatarLabels[choice]}
              aria-pressed={avatar === choice}
              variant={avatar === choice ? "accent" : "default"}
              onClick={() => {
                setAvatar(choice);
                commitProfile(choice);
                setChoosingAvatar(false);
              }}
            >
              <ElmaAvatar avatar={choice} iconOnly />
            </Button>
          ))}
        </div>
      )}
    </>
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
            <span>{room.message ?? "Connection lost. Editing is paused."}</span>
            <Button size="sm" onClick={() => onOpenChange(true)}>
              Room
            </Button>
          </div>
        )}
      {open && (
        <section
          aria-label="Collaboration"
          className="absolute top-16 right-4 z-40 flex max-h-[calc(100dvh-6rem)] w-72 max-w-[calc(100vw-2rem)] flex-col gap-2 overflow-auto rounded-xl border border-default bg-screen/95 p-2 shadow-sm"
        >
          {!room ? (
            <form
              onSubmit={(event) => {
                event.preventDefault();
                void start();
              }}
            >
              <div className="flex flex-col gap-2">
                <label htmlFor="room-name" className="text-xs font-medium">
                  Room
                </label>
                <Input
                  id="room-name"
                  value={roomInput}
                  disabled={starting || Boolean(invite && !isNamedRoom(invite))}
                  maxLength={32}
                  autoComplete="off"
                  autoCapitalize="none"
                  spellCheck={false}
                  placeholder="Room name"
                  onChange={(event) => {
                    setRoomInput(event.target.value);
                    setPasswordRequired(false);
                    setPassword("");
                    if (!manualName.current)
                      setName(event.target.value.slice(0, 24));
                  }}
                />
                {profileFields}
                {passwordRequired && (
                  <>
                    <label
                      htmlFor="room-password"
                      className="text-xs font-medium"
                    >
                      Password
                    </label>
                    <Input
                      id="room-password"
                      type="password"
                      autoComplete="off"
                      value={password}
                      maxLength={128}
                      onChange={(event) => setPassword(event.target.value)}
                      required
                    />
                  </>
                )}
                <p className="text-xs text-secondary">
                  Anyone who knows the room name can edit.
                </p>
                {error && (
                  <p role="alert" className="text-xs text-amber-500">
                    {error}
                  </p>
                )}
              </div>
              <div className="mt-2 flex justify-end">
                <Button
                  type="submit"
                  size="sm"
                  variant="accent"
                  disabled={(!roomInput.trim() && !invite) || starting}
                >
                  {starting ? "Opening…" : "Open room"}
                </Button>
              </div>
            </form>
          ) : (
            <>
              <div className="flex flex-col gap-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate text-sm font-medium">
                    {room.invite}
                  </span>
                  {room.owner ? (
                    <Button
                      size="sm"
                      iconOnly
                      title={room.locked ? "Room locked" : "Lock room"}
                      aria-label={room.locked ? "Room locked" : "Lock room"}
                      disabled={!connected || managing}
                      onClick={() => {
                        setEditingLock(!editingLock);
                        setPassword("");
                      }}
                    >
                      {room.locked ? <LockSimple /> : <LockSimpleOpen />}
                    </Button>
                  ) : room.locked ? (
                    <LockSimple aria-label="Room locked" />
                  ) : null}
                  <p role="status" className="flex items-center gap-2 text-xs">
                    <span
                      aria-hidden
                      className={
                        connected
                          ? "size-2 rounded-full bg-green-500"
                          : "size-2 rounded-full bg-amber-500"
                      }
                    />
                    {statuses[room.status]}
                  </p>
                </div>
                {editingLock && room.owner && (
                  <form
                    className="flex flex-col gap-2"
                    onSubmit={(event) => {
                      event.preventDefault();
                      void manage(async () => {
                        await sessionRef.current?.lockRoom(password);
                        setEditingLock(false);
                        setPassword("");
                      });
                    }}
                  >
                    <label
                      htmlFor="set-room-password"
                      className="text-xs font-medium"
                    >
                      {room.locked ? "Change password" : "Room password"}
                    </label>
                    <Input
                      id="set-room-password"
                      type="password"
                      autoComplete="new-password"
                      required
                      maxLength={128}
                      value={password}
                      onChange={(event) => setPassword(event.target.value)}
                    />
                    <div className="flex justify-end gap-1">
                      {room.locked && (
                        <Button
                          size="sm"
                          type="button"
                          disabled={managing}
                          onClick={() =>
                            void manage(async () => {
                              await sessionRef.current?.lockRoom("");
                              setEditingLock(false);
                              setPassword("");
                            })
                          }
                        >
                          Unlock
                        </Button>
                      )}
                      <Button
                        type="submit"
                        size="sm"
                        variant="accent"
                        disabled={managing || !password}
                      >
                        {room.locked ? "Change" : "Lock"}
                      </Button>
                    </div>
                  </form>
                )}
                {room.status === "offline" && (
                  <p className="text-xs">
                    {room.initialized
                      ? "Editing paused. Reconnecting automatically."
                      : "Room unavailable. It may have expired."}
                  </p>
                )}
                {room.initialized && (
                  <>
                    {profileFields}
                    <div
                      className="flex flex-col gap-1"
                      aria-label="Participants"
                    >
                      {room.participants.map((person) => (
                        <div
                          key={person.id}
                          className="flex items-center gap-2 text-sm"
                        >
                          <ElmaAvatar
                            avatar={person.avatar}
                            color={person.color}
                          />
                          <span className="min-w-0 flex-1 truncate">
                            {person.name}
                          </span>
                          <Button
                            size="sm"
                            disabled={
                              !person.camera || person.following !== undefined
                            }
                            onClick={() => {
                              store.getState().actions.stopPlayMode();
                              sessionRef.current?.follow(person.id);
                              changeOpen(false);
                            }}
                          >
                            Follow
                          </Button>
                          {room.owner && (
                            <Button
                              size="sm"
                              iconOnly
                              title={`Remove ${person.name}`}
                              aria-label={`Remove ${person.name}`}
                              disabled={!connected || managing}
                              onClick={() => {
                                if (
                                  window.confirm(
                                    `Remove ${person.name} from the room?`,
                                  )
                                )
                                  void manage(async () => {
                                    await sessionRef.current?.kickParticipant(
                                      person.id,
                                    );
                                  });
                              }}
                            >
                              <X />
                            </Button>
                          )}
                        </div>
                      ))}
                    </div>
                    <label htmlFor="room-link" className="text-xs font-medium">
                      Invite link
                    </label>
                    <div className="flex items-center gap-2">
                      <Input
                        id="room-link"
                        className="flex-1"
                        value={sessionRef.current?.url ?? ""}
                        readOnly
                        onFocus={(event) => event.target.select()}
                      />
                      <Button
                        size="sm"
                        variant="accent"
                        onClick={() => {
                          if (sessionRef.current)
                            void copyLink(sessionRef.current.url);
                        }}
                      >
                        {copied ? "Copied" : "Copy link"}
                      </Button>
                    </div>
                    <p className="text-xs text-secondary">
                      {room.locked ? "Locked room" : "Public room"} · expires
                      after 24 hours empty.
                    </p>
                  </>
                )}
                {(error || room.message) && (
                  <p role="alert" className="text-xs text-amber-500">
                    {error ?? room.message}
                  </p>
                )}
              </div>
              <div className="flex justify-end gap-1 border-t border-default pt-2">
                <Button size="sm" onClick={leave}>
                  {room.initialized ? "Leave room" : "Cancel"}
                </Button>
                {connected && room.initialized && room.owner && (
                  <Button
                    size="sm"
                    onClick={() => {
                      if (
                        window.confirm(
                          "End the room for everyone? The shared level will be deleted from the server.",
                        )
                      )
                        void manage(async () => {
                          await sessionRef.current?.endRoom();
                          leave();
                        });
                    }}
                    disabled={managing}
                  >
                    End room
                  </Button>
                )}
              </div>
            </>
          )}
        </section>
      )}
      {copied && (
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
