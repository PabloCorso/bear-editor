import { ElmaAvatar } from "./avatar";
import { RoomPresence } from "./presence";
import { useEffect, useRef, useState } from "react";
import type { RefObject } from "react";
import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "~/components/ui/dialog";
import { useEditor, useEditorStore } from "../use-editor-store";
import { useEditorDocumentGuard } from "../session/document-guard";
import { createInvite, inviteFromLocation, parseInvite } from "./transport";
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
      return localStorage.getItem("bear-room-name") ?? "";
    } catch {
      return "";
    }
  });
  const [avatar, setAvatar] = useState(initialAvatar);
  const publishedName = useRef("");
  const [choosingAvatar, setChoosingAvatar] = useState(false);
  const [invite, setInvite] = useState<string | null>(inviteFromLocation);
  const [error, setError] = useState<string>();
  const [copied, setCopied] = useState(false);
  const [starting, setStarting] = useState(false);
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
    if (!name.trim() || starting || sessionRef.current) return;
    setError(undefined);
    setStarting(true);
    try {
      const rawInvite = new URLSearchParams(location.hash.slice(1)).get("room");
      if (rawInvite && !parseInvite(rawInvite))
        throw new Error("Invalid room link.");
      if (invite && store.getState().documentSession.dirty) {
        onOpenChange(false);
        const confirmed = await confirmDiscardChanges();
        onOpenChange(true);
        if (!confirmed) return;
      }
      const key = invite ?? createInvite();
      const session = new RoomSession(store, key, { name, avatar }, !invite);
      sessionRef.current = session;
      publishedName.current = name.trim();
      setName(publishedName.current);
      rememberProfile(publishedName.current, avatar);
      history.replaceState(history.state, "", session.url);
      setChoosingAvatar(false);
      if (!invite) void copyLink(session.url);
    } catch (error) {
      setError(
        error instanceof Error ? error.message : "Could not connect to room.",
      );
    } finally {
      setStarting(false);
    }
  };
  const leave = () => {
    sessionRef.current?.leave();
    sessionRef.current = null;
    setInvite(null);
    setError(undefined);
    setCopied(false);
    clearTimeout(copyTimer.current);
    onOpenChange(false);
  };

  const connected = room?.status === "active" || room?.status === "waiting";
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
          required
          maxLength={24}
          value={name}
          onChange={(event) => setName(event.target.value)}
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
      <Dialog open={open} onOpenChange={changeOpen}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader showCloseButton>
            <DialogTitle>
              {room ? "Room" : invite ? "Join room" : "Create room"}
            </DialogTitle>
          </DialogHeader>
          {!room ? (
            <form
              onSubmit={(event) => {
                event.preventDefault();
                void start();
              }}
            >
              <DialogBody>
                {profileFields}
                {error && (
                  <p role="alert" className="text-xs text-amber-500">
                    {error}
                  </p>
                )}
              </DialogBody>
              <DialogFooter>
                <Button
                  type="submit"
                  size="sm"
                  variant="accent"
                  disabled={!name.trim() || starting}
                >
                  {invite ? "Join room" : "Create room"}
                </Button>
              </DialogFooter>
            </form>
          ) : (
            <>
              <DialogBody>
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
                      Anyone with the link can edit. Rooms are temporary; save a
                      local copy.
                    </p>
                  </>
                )}
                {(error || room.message) && (
                  <p role="alert" className="text-xs text-amber-500">
                    {error ?? room.message}
                  </p>
                )}
              </DialogBody>
              <DialogFooter>
                <Button size="sm" onClick={leave}>
                  {room.initialized ? "Leave room" : "Cancel"}
                </Button>
                {connected && room.initialized && (
                  <Button
                    size="sm"
                    onClick={() => {
                      if (
                        window.confirm(
                          "End the room for everyone? The shared level will be deleted from the server.",
                        )
                      )
                        sessionRef.current?.endRoom();
                    }}
                  >
                    End room
                  </Button>
                )}
                {room.initialized && (
                  <Button
                    size="sm"
                    variant="accent"
                    onClick={() => changeOpen(false)}
                  >
                    Done
                  </Button>
                )}
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>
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
