import { LinkSimpleIcon } from "@phosphor-icons/react/dist/ssr";
import { CopyButton } from "~/components/copy-button";
import { Button } from "~/components/ui/button";
import { RoomPasswordField, RoomPasswordSwitch } from "./room-options";
import { RoomStatusDot, roomStatusLabels } from "./room-status";
import { isNamedRoom } from "./transport";
import type { CollaborationState } from "./types";

export function JoinedRoomPanel({
  room,
  inviteLink,
  copied,
  connectionMessage,
  error,
  options,
  managing,
  onCopyLink,
  onLock,
  onEnd,
  onLeave,
  onReconnect,
}: {
  room: CollaborationState;
  inviteLink?: string;
  copied: boolean;
  connectionMessage?: string;
  error?: string;
  options: {
    editingLock: boolean;
    onEditingLockChange: (editing: boolean) => void;
    password: string;
    onPasswordChange: (password: string) => void;
  };
  managing: boolean;
  onCopyLink: (url: string) => Promise<void>;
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
      {room.initialized && (
        <>
          {inviteLink && (
            <div className="flex flex-col gap-1.5">
              <h3 className="text-xs font-medium">Invite link</h3>
              <div className="flex w-full items-center gap-0.5 rounded-md border border-default bg-primary/20 p-0.5">
                <a
                  href={inviteLink}
                  title={inviteLink}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex h-8 min-w-0 flex-1 items-center gap-2 rounded-sm px-2.5 text-xs font-medium text-primary hover:bg-primary/40 focus-visible:focus-ring"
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
            <div className="flex flex-col gap-2">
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
                  <div className="flex flex-wrap justify-end gap-1">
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
                The room expires after 7 days with no one connected.
              </p>
            </div>
          )}
        </>
      )}
      {(error || connectionMessage) && (
        <p role="alert" className="text-xs text-amber-500">
          {error ?? connectionMessage}
        </p>
      )}
      <div className="flex flex-wrap justify-end gap-1">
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
