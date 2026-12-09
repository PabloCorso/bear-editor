import { useRef, useState, type ReactNode } from "react";
import {
  DotsThreeVerticalIcon,
  LinkSimpleIcon,
} from "@phosphor-icons/react/dist/ssr";
import { CopyButton } from "~/components/copy-button";
import { InlineNameInput } from "~/components/inline-name-input";
import { ToolButton } from "~/components/tool-button";
import { Button } from "~/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "~/components/ui/dropdown-menu";
import { ElmaAvatar } from "./avatar";
import { canFollowCamera } from "./follow-camera";
import {
  RoomOptions,
  RoomPasswordField,
  RoomPasswordSwitch,
} from "./room-options";
import { RoomStatusDot, roomStatusLabels } from "./room-status";
import { isNamedRoom } from "./transport";
import type { CollaborationState } from "./types";

export function JoinedRoomPanel({
  room,
  name,
  avatarPicker,
  inviteLink,
  copied,
  connectionMessage,
  error,
  options,
  managing,
  onRename,
  onCopyLink,
  onFollow,
  onKick,
  onLock,
  onEnd,
  onLeave,
  onReconnect,
}: {
  room: CollaborationState;
  name: string;
  avatarPicker: ReactNode;
  inviteLink?: string;
  copied: boolean;
  connectionMessage: string;
  error?: string;
  options: {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    editingLock: boolean;
    onEditingLockChange: (editing: boolean) => void;
    password: string;
    onPasswordChange: (password: string) => void;
  };
  managing: boolean;
  onRename: (name: string) => void;
  onCopyLink: (url: string) => Promise<void>;
  onFollow: (id: number) => void;
  onKick: (id: number) => Promise<void>;
  onLock: (password: string) => Promise<void>;
  onEnd: () => Promise<void>;
  onLeave: () => Promise<void>;
  onReconnect?: () => void;
}) {
  const namedRoom = isNamedRoom(room.invite);
  const connected = room.status === "active" || room.status === "waiting";
  const { editingLock, password } = options;

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center justify-between gap-2">
        <h2
          className="truncate text-sm font-medium"
          title={namedRoom ? room.invite : undefined}
        >
          {namedRoom ? `Room: ${room.invite}` : "Room"}
        </h2>
        <p role="status" className="flex shrink-0 items-center gap-1.5 text-xs">
          <RoomStatusDot status={room.status} />
          <span>{roomStatusLabels[room.status]}</span>
        </p>
      </div>
      {room.status === "offline" && !room.message && (
        <p className="text-xs">{connectionMessage}</p>
      )}
      {room.status === "reconnecting" && room.hasUnsharedEdit && (
        <p className="text-xs">{connectionMessage}</p>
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
              <RoomNickname name={name} onRename={onRename} />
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
                  <span className="min-w-0 flex-1 truncate">{person.name}</span>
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
                        onClick={() => onFollow(person.id)}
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
                              void onKick(person.id);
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
                  <LinkSimpleIcon aria-hidden className="size-4 shrink-0" />
                  <span className="truncate">
                    {inviteLink.replace(/^https?:\/\//, "")}
                  </span>
                </a>
                <CopyButton
                  copied={copied}
                  copyLabel="Copy invite link"
                  copiedLabel="Invite link copied"
                  onCopy={() => void onCopyLink(inviteLink)}
                />
              </div>
            </div>
          )}
          {namedRoom && (
            <RoomOptions
              open={options.open}
              onOpenChange={(nextOpen) => {
                options.onOpenChange(nextOpen);
                if (!nextOpen) {
                  options.onEditingLockChange(false);
                  options.onPasswordChange("");
                }
              }}
              nameInput={{ value: room.invite, disabled: true }}
            >
              <RoomPasswordSwitch
                checked={Boolean(room.locked || editingLock)}
                disabled={!room.owner || !connected || managing}
                onCheckedChange={(checked) => {
                  options.onEditingLockChange(checked);
                  options.onPasswordChange("");
                  if (!checked && room.locked) void onLock("");
                }}
              />
              {room.owner && editingLock && (
                <form
                  autoComplete="off"
                  className="flex flex-col gap-2"
                  onSubmit={(event) => {
                    event.preventDefault();
                    void onLock(password);
                  }}
                >
                  <RoomPasswordField
                    id="set-room-password"
                    label={room.locked ? "New password" : "Password"}
                    autoFocus
                    required
                    disabled={!connected || managing}
                    value={password}
                    onChange={(event) =>
                      options.onPasswordChange(event.target.value)
                    }
                  />
                  <div className="flex justify-end gap-1">
                    {room.locked && (
                      <Button
                        type="button"
                        size="sm"
                        onClick={() => {
                          options.onEditingLockChange(false);
                          options.onPasswordChange("");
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
                    onClick={() => options.onEditingLockChange(true)}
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
      <div className="flex justify-end gap-1 border-t border-default pt-2">
        <Button size="sm" onClick={() => void onLeave()}>
          {room.initialized ? "Leave room" : "Cancel"}
        </Button>
        {onReconnect && (
          <Button size="sm" variant="accent" onClick={onReconnect}>
            Reconnect to room
          </Button>
        )}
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
                void onEnd();
            }}
            disabled={managing}
          >
            End room
          </Button>
        )}
      </div>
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
  const menuTriggerRef = useRef<HTMLButtonElement>(null);
  const nameInputRef = useRef<HTMLInputElement>(null);

  const finish = () => {
    const nextName = draft?.trim();
    if (nextName && nextName !== name) onRename(nextName);
    setDraft(undefined);
  };
  const focusMenuTrigger = () =>
    requestAnimationFrame(() => menuTriggerRef.current?.focus());

  if (draft !== undefined) {
    return (
      <form
        className="flex h-8 min-w-0 flex-1 items-center text-sm/5"
        onSubmit={(event) => {
          event.preventDefault();
          finish();
          focusMenuTrigger();
        }}
      >
        <InlineNameInput
          ref={nameInputRef}
          aria-label="Nickname"
          autoFocus
          maxLength={24}
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          onBlur={finish}
          onCancel={() => {
            setDraft(undefined);
            focusMenuTrigger();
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
      <DropdownMenu modal={false}>
        <DropdownMenuTrigger>
          <ToolButton
            ref={menuTriggerRef}
            name={`Actions for ${name}`}
            size="sm"
            iconSize="sm"
          >
            <DotsThreeVerticalIcon />
          </ToolButton>
        </DropdownMenuTrigger>
        <DropdownMenuContent
          align="end"
          sideOffset={4}
          finalFocus={() => nameInputRef.current ?? true}
        >
          <DropdownMenuItem onClick={() => setDraft(name)}>
            Rename
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </>
  );
}
