import { useRef, useState } from "react";
import { DotsThreeVerticalIcon } from "@phosphor-icons/react/dist/ssr";
import { InlineNameInput } from "~/components/inline-name-input";
import { ToolButton } from "~/components/tool-button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "~/components/ui/dropdown-menu";
import {
  Popover,
  PopoverClose,
  PopoverContent,
  PopoverTrigger,
} from "~/components/ui/popover";
import { useEditorStore } from "../use-editor-store";
import { AvatarButton, ElmaAvatar } from "./avatar";
import { useRoomSession } from "./controls";
import { canFollowCamera, toggleFollowingCamera } from "./follow-camera";
import { avatarChoices, rememberRoomProfile } from "./profile";
import { roomAvatars, type Avatar, type CollaborationState } from "./types";

export function PeoplePanel({
  room,
  profile,
  onClose,
}: {
  room: CollaborationState;
  profile: NonNullable<CollaborationState["localProfile"]>;
  onClose: () => void;
}) {
  const store = useEditorStore();
  const sessionRef = useRoomSession();
  const [removing, setRemoving] = useState(false);
  const [error, setError] = useState<string>();
  const connected = room.status === "active" || room.status === "waiting";

  const updateProfile = (name: string, avatar: Avatar) => {
    const session = sessionRef?.current;
    if (!session) return;
    const next = { name, avatar };
    session.updateProfile(next);
    rememberRoomProfile(next);
  };

  const removeParticipant = async (id: number, name: string) => {
    if (removing || !window.confirm(`Remove ${name} from the room?`)) return;
    setRemoving(true);
    setError(undefined);
    try {
      await sessionRef?.current?.kickParticipant(id);
    } catch (error) {
      setError(
        error instanceof Error
          ? error.message
          : "Could not remove participant.",
      );
    } finally {
      setRemoving(false);
    }
  };

  return (
    <>
      <ul role="list" aria-label="Participants" className="flex flex-col gap-1">
        <li className="flex items-center gap-2">
          <Popover>
            <PopoverTrigger>
              <AvatarButton
                avatar={profile.avatar}
                aria-label="Choose avatar"
              />
            </PopoverTrigger>
            <PopoverContent
              aria-label="Choose avatar"
              align="start"
              sideOffset={4}
              positionerClassName="z-50"
              className="rounded-lg border border-default bg-screen p-2 shadow-lg"
            >
              <div className="grid grid-cols-3 gap-1">
                {avatarChoices.map((avatar) => (
                  <PopoverClose key={avatar}>
                    <AvatarButton
                      avatar={avatar}
                      title={roomAvatars[avatar]}
                      aria-label={roomAvatars[avatar]}
                      aria-pressed={profile.avatar === avatar}
                      variant={profile.avatar === avatar ? "accent" : "default"}
                      onClick={() => updateProfile(profile.name, avatar)}
                    />
                  </PopoverClose>
                ))}
              </div>
            </PopoverContent>
          </Popover>
          <RoomNickname
            name={profile.name}
            onRename={(name) => updateProfile(name, profile.avatar)}
          />
        </li>
        {room.participants.map((person) => {
          const following = room.following === person.id;
          return (
            <li key={person.id} className="flex items-center gap-2 text-sm/5">
              <ElmaAvatar avatar={person.avatar} className="size-8" />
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
                    onClick={() => {
                      toggleFollowingCamera(store, person.id);
                      onClose();
                    }}
                  >
                    {following ? "Stop following" : "Follow"}
                  </DropdownMenuItem>
                  {room.owner && (
                    <DropdownMenuItem
                      disabled={!connected || removing}
                      onClick={() =>
                        void removeParticipant(person.id, person.name)
                      }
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
      {error && (
        <p role="alert" className="px-2 pt-2 text-xs text-amber-500">
          {error}
        </p>
      )}
    </>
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
