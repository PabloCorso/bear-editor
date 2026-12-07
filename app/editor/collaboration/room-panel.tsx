import { AvatarButton, ElmaAvatar } from "./avatar";
import { RoomPresence } from "./presence";
import { canFollowCamera, toggleFollowingCamera } from "./follow-camera";
import { useEffect, useRef, useState } from "react";
import type { ReactNode, RefObject } from "react";
import { Button } from "~/components/ui/button";
import {
  DotsThreeVerticalIcon,
  LinkSimpleIcon,
  PencilSimpleIcon,
} from "@phosphor-icons/react/dist/ssr";
import { Input, type InputProps } from "~/components/ui/input";
import { Switch } from "~/components/ui/switch";
import { CopyButton } from "~/components/copy-button";
import { InlineNameInput } from "~/components/inline-name-input";
import { ToolButton } from "~/components/tool-button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "~/components/ui/dropdown-menu";
import {
  Collapsible,
  CollapsiblePanel,
  CollapsibleTrigger,
} from "~/components/ui/collapsible";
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
import { downloadLevel } from "../helpers/download-level";
import { elmaLevelFromEditorState } from "../helpers/level-parser";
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
import { RoomStatusDot, roomStatusLabels } from "./room-status";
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
          candidate?.seed(structuredClone(snapshot));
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
      if (!invite && created) void copyLink(session.url);
    } catch (error) {
      if (signal.aborted) return;
      if (error instanceof RoomNotFound) {
        setMissingRoom(key);
        setPassword("");
        setPasswordRequired(false);
        onOpenChange(true);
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
  const leave = (restorePrevious = false) => {
    sessionRef.current?.leave(restorePrevious);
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
  const leaveRoom = async (session = sessionRef.current) => {
    if (!session || sessionRef.current !== session) return;
    if (
      room?.initialized &&
      room.hasUnsavedPreviousLevel &&
      !(await confirmDiscardChanges("leave-room"))
    )
      return;
    if (sessionRef.current === session) leave();
  };
  const exportPreviousLevel = () => {
    const previous = sessionRef.current?.previous;
    if (!previous) return;
    try {
      downloadLevel(elmaLevelFromEditorState(previous));
      setError(undefined);
    } catch (error) {
      setError(
        error instanceof Error ? error.message : "Could not export level.",
      );
    }
  };

  const inviteLink = sessionRef.current?.url;
  const namedRoom = room && isNamedRoom(room.invite);
  const connected = room?.status === "active" || room?.status === "waiting";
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
        <AvatarButton avatar={avatar} aria-label="Choose avatar" />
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
            <span>{room.message ?? "Connection lost. Editing is paused."}</span>
            <Button size="sm" onClick={() => onOpenChange(true)}>
              Room
            </Button>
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
                {starting ? "Opening…" : creating ? "Create room" : "Open room"}
              </Button>
            </div>
          </form>
        ) : (
          <div className="flex flex-col gap-3">
            <div className="flex items-center justify-between gap-2">
              <h2
                className="truncate text-sm font-medium"
                title={namedRoom ? room.invite : undefined}
              >
                {namedRoom ? `Room: ${room.invite}` : "Room"}
              </h2>
              <p
                role="status"
                className="flex shrink-0 items-center gap-1.5 text-xs"
              >
                <RoomStatusDot status={room.status} />
                <span>{roomStatusLabels[room.status]}</span>
              </p>
            </div>
            {room.status === "offline" && (
              <p className="text-xs">
                {room.initialized
                  ? "Editing paused. Reconnecting automatically."
                  : "Room unavailable. It may have expired."}
              </p>
            )}
            {room.initialized && (
              <>
                <ul
                  role="list"
                  aria-label="Participants"
                  className="flex flex-col gap-1"
                >
                  <li className="flex items-center gap-2">
                    {avatarPicker}
                    <RoomNickname name={name} onRename={commitProfile} />
                  </li>
                  {room.participants.map((person) => {
                    const following = room.following === person.id;
                    return (
                      <li
                        key={person.id}
                        className="flex items-center gap-2 text-sm/5"
                      >
                        <ElmaAvatar
                          avatar={person.avatar}
                          color={person.color}
                          className="size-8"
                        />
                        <span className="min-w-0 flex-1 truncate">
                          {person.name}
                        </span>
                        <span className="text-xs/5 text-secondary">
                          {person.mode === "riding" ? "Riding" : "Editing"}
                        </span>
                        <DropdownMenu modal={false}>
                          <DropdownMenuTrigger>
                            <ToolButton
                              name={`Actions for ${person.name}`}
                              size="sm"
                              iconSize="sm"
                            >
                              <DotsThreeVerticalIcon />
                            </ToolButton>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end" sideOffset={4}>
                            <DropdownMenuItem
                              disabled={!following && !canFollowCamera(person)}
                              onClick={() => {
                                toggleFollowingCamera(store, person.id);
                                onOpenChange(false);
                              }}
                            >
                              {following ? "Stop following" : "Follow"}
                            </DropdownMenuItem>
                            {room.owner && (
                              <DropdownMenuItem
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
                                Remove from room
                              </DropdownMenuItem>
                            )}
                          </DropdownMenuContent>
                        </DropdownMenu>
                      </li>
                    );
                  })}
                </ul>
                {inviteLink && (
                  <div className="flex flex-col gap-1.5">
                    <h3 className="text-xs font-medium">Invite link</h3>
                    <div className="flex w-full items-center gap-0.5 rounded-md border border-default bg-primary/20 p-0.5">
                      <a
                        href={inviteLink}
                        title={inviteLink}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex h-8 min-w-0 flex-1 items-center gap-2 rounded-sm px-2.5 text-xs font-medium text-secondary hover:bg-primary/40 hover:text-primary focus-visible:focus-ring"
                      >
                        <LinkSimpleIcon
                          aria-hidden
                          className="size-4 shrink-0"
                        />
                        <span className="truncate">
                          {inviteLink.replace(/^https?:\/\//, "")}
                        </span>
                      </a>
                      <CopyButton
                        copied={copied}
                        copyLabel="Copy invite link"
                        copiedLabel="Invite link copied"
                        onCopy={() => void copyLink(inviteLink)}
                      />
                    </div>
                  </div>
                )}
                {namedRoom && (
                  <RoomOptions
                    open={optionsOpen}
                    onOpenChange={(nextOpen) => {
                      setOptionsOpen(nextOpen);
                      if (!nextOpen) {
                        setEditingLock(false);
                        setPassword("");
                      }
                    }}
                    nameInput={{ value: room.invite, disabled: true }}
                  >
                    <RoomPasswordSwitch
                      checked={Boolean(room.locked || editingLock)}
                      disabled={!room.owner || !connected || managing}
                      onCheckedChange={(checked) => {
                        setEditingLock(checked);
                        setPassword("");
                        if (!checked && room.locked)
                          void manage(async () => {
                            await sessionRef.current?.lockRoom("");
                          });
                      }}
                    />
                    {room.owner && editingLock && (
                      <form
                        autoComplete="off"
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
                        <RoomPasswordField
                          id="set-room-password"
                          label={room.locked ? "New password" : "Password"}
                          autoFocus
                          required
                          disabled={!connected || managing}
                          value={password}
                          onChange={(event) => setPassword(event.target.value)}
                        />
                        <div className="flex justify-end gap-1">
                          {room.locked && (
                            <Button
                              type="button"
                              size="sm"
                              onClick={() => {
                                setEditingLock(false);
                                setPassword("");
                              }}
                            >
                              Cancel
                            </Button>
                          )}
                          <Button
                            type="submit"
                            size="sm"
                            variant="accent"
                            disabled={!connected || managing || !password}
                          >
                            Save password
                          </Button>
                        </div>
                      </form>
                    )}
                    {room.owner && room.locked && !editingLock && (
                      <div className="flex justify-end">
                        <Button
                          size="sm"
                          disabled={!connected || managing}
                          onClick={() => setEditingLock(true)}
                        >
                          Change password
                        </Button>
                      </div>
                    )}
                    <p className="text-xs text-secondary">
                      The room expires after 24 hours with no one connected.
                    </p>
                  </RoomOptions>
                )}
              </>
            )}
            {(error || room.message) && (
              <p role="alert" className="text-xs text-amber-500">
                {error ?? room.message}
              </p>
            )}
            {room.initialized && (
              <div className="flex flex-wrap gap-1">
                <Button size="sm" onClick={exportPreviousLevel}>
                  Export previous level
                </Button>
                <Button size="sm" onClick={() => leave(true)}>
                  Return to previous level
                </Button>
              </div>
            )}
            <div className="flex justify-end gap-1 border-t border-default pt-2">
              <Button size="sm" onClick={() => void leaveRoom()}>
                {room.initialized ? "Leave room" : "Cancel"}
              </Button>
              {connected && room.initialized && room.owner && (
                <Button
                  size="sm"
                  variant="accent"
                  onClick={() => {
                    if (
                      window.confirm(
                        "End the room for everyone? The shared level will be deleted from the server.",
                      )
                    )
                      void manage(async () => {
                        const session = sessionRef.current;
                        await session?.endRoom();
                        await leaveRoom(session);
                      });
                  }}
                  disabled={managing}
                >
                  End room
                </Button>
              )}
            </div>
          </div>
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

function RoomOptions({
  open,
  onOpenChange,
  nameInput,
  children,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  nameInput: InputProps;
  children: ReactNode;
}) {
  return (
    <Collapsible
      open={open}
      onOpenChange={onOpenChange}
      className="rounded-lg border border-default bg-primary/20"
    >
      <CollapsibleTrigger className="flex w-full items-center justify-between gap-2 rounded-lg px-3 py-2.5 text-xs font-medium text-secondary transition-colors hover:bg-primary/40 hover:text-primary aria-expanded:text-primary">
        Room options
      </CollapsibleTrigger>
      <CollapsiblePanel>
        <div className="flex flex-col gap-3 px-3 pt-1 pb-3">
          <div className="flex flex-col gap-1.5">
            <label htmlFor="room-name" className="text-xs font-medium">
              Name
            </label>
            <Input
              id="room-name"
              maxLength={ROOM_NAME_MAX_LENGTH}
              autoComplete="off"
              autoCapitalize="none"
              spellCheck={false}
              {...nameInput}
            />
          </div>
          {children}
        </div>
      </CollapsiblePanel>
    </Collapsible>
  );
}

function RoomPasswordSwitch(
  props: Pick<
    React.ComponentProps<typeof Switch>,
    "checked" | "disabled" | "onCheckedChange"
  >,
) {
  return (
    <label className="flex items-center justify-between gap-2 text-xs font-medium">
      <span>Require a password</span>
      <Switch {...props} />
    </label>
  );
}

function RoomPasswordField({
  id,
  label = "Password",
  ...props
}: InputProps & { id: string; label?: string }) {
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-xs font-medium">
        {label}
      </label>
      <Input
        id={id}
        type="text"
        autoComplete="off"
        autoCorrect="off"
        autoCapitalize="none"
        spellCheck={false}
        maxLength={128}
        {...props}
      />
    </div>
  );
}

function RoomNickname({
  name,
  onRename,
}: {
  name: string;
  onRename: (name: string) => void;
}) {
  const [draft, setDraft] = useState<string>();
  const pencilRef = useRef<HTMLButtonElement>(null);

  const finish = () => {
    const nextName = draft?.trim();
    if (nextName && nextName !== name) onRename(nextName);
    setDraft(undefined);
  };
  const focusPencil = () =>
    requestAnimationFrame(() => pencilRef.current?.focus());

  if (draft !== undefined) {
    return (
      <form
        className="flex h-8 min-w-0 flex-1 items-center text-sm/5"
        onSubmit={(event) => {
          event.preventDefault();
          finish();
          focusPencil();
        }}
      >
        <InlineNameInput
          aria-label="Nickname"
          autoFocus
          maxLength={24}
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          onBlur={finish}
          onCancel={() => {
            setDraft(undefined);
            focusPencil();
          }}
        />
      </form>
    );
  }

  return (
    <>
      <div className="flex min-w-0 flex-1 items-center gap-1.5 text-sm/5">
        <span className="truncate">{name}</span>
        <span className="text-xs/5 text-secondary">You</span>
      </div>
      <ToolButton
        ref={pencilRef}
        name="Edit nickname"
        size="sm"
        iconSize="sm"
        onClick={() => setDraft(name)}
      >
        <PencilSimpleIcon />
      </ToolButton>
    </>
  );
}
