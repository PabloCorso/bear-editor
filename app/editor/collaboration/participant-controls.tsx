import { useState } from "react";
import { CaretDownIcon } from "@phosphor-icons/react/dist/ssr";
import { Button } from "~/components/ui/button";
import {
  Popover,
  PopoverTrigger,
  ToolbarPopoverContent,
} from "~/components/ui/popover";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "~/components/ui/tooltip";
import { cn } from "~/utils/misc";
import type { EditorState } from "../editor-state";
import { useEditor, useEditorStore } from "../use-editor-store";
import { ElmaAvatar } from "./avatar";
import {
  canFollowCamera,
  stopFollowingCamera,
  toggleFollowingCamera,
} from "./follow-camera";
import { PeoplePanel } from "./people-panel";

export function ParticipantStack() {
  const store = useEditorStore();
  const room = useEditor((state) => state.collaboration);
  const [open, setOpen] = useState(false);
  const localProfile =
    room?.status === "error" ? undefined : room?.localProfile;
  if (!room?.initialized || !localProfile) return null;

  return (
    <div
      role="group"
      aria-label="Participants"
      className="isolate -mr-2 flex shrink-0 items-center px-0.5"
    >
      {room.participants.map((person, index) => {
        const followed = room.following === person.id;
        const followingLabel = followed ? "Stop following" : "Follow";
        const mode = person.mode === "riding" ? "Riding" : "Editing";
        return (
          <Tooltip key={person.id}>
            <TooltipTrigger>
              <button
                type="button"
                aria-label={`${followingLabel} ${person.name} (${mode})`}
                aria-pressed={followed}
                aria-disabled={!followed && !canFollowCamera(person)}
                onClick={() => toggleFollowingCamera(store, person.id)}
                className={cn(
                  "relative -ml-2 flex shrink-0 cursor-pointer rounded-full first:ml-0 hover:z-30 focus-visible:z-20 focus-visible:outline-2 focus-visible:outline-offset-2 aria-disabled:cursor-default",
                  index > 0 && "max-[400px]:hidden",
                  index > 2 && "max-lg:hidden",
                  followed && "z-10",
                )}
              >
                <ElmaAvatar avatar={person.avatar} className="size-7" />
                {followed && (
                  <span
                    aria-hidden
                    className="pointer-events-none absolute -inset-0.5 rounded-full border-2 motion-safe:animate-[room-follow-avatar_2600ms_ease-in-out]"
                    style={{ borderColor: person.color }}
                  />
                )}
              </button>
            </TooltipTrigger>
            <TooltipContent side="bottom" sideOffset={8}>
              {person.name} · {mode}
            </TooltipContent>
          </Tooltip>
        );
      })}
      <Popover open={open} onOpenChange={setOpen}>
        <Tooltip>
          <PopoverTrigger>
            <TooltipTrigger>
              <Button
                type="button"
                size="sm"
                aria-label={`People in the room. ${localProfile.name} (you)`}
                className={cn(
                  "relative h-9 gap-1 rounded-full py-0 pr-2 pl-1 hover:z-30 focus-visible:z-20",
                  room.participants.length > 0 && "-ml-3",
                )}
              >
                <ElmaAvatar avatar={localProfile.avatar} className="size-7" />
                <CaretDownIcon
                  aria-hidden
                  className="size-3 text-secondary"
                  weight="bold"
                />
              </Button>
            </TooltipTrigger>
          </PopoverTrigger>
          <TooltipContent side="bottom" sideOffset={8}>
            People in the room
          </TooltipContent>
        </Tooltip>
        <ToolbarPopoverContent
          aria-label="People in the room"
          className="max-h-[var(--available-height)] w-72 overflow-auto bg-screen p-3"
        >
          <PeoplePanel
            room={room}
            profile={localProfile}
            onClose={() => setOpen(false)}
          />
        </ToolbarPopoverContent>
      </Popover>
    </div>
  );
}

function followedParticipant(state: EditorState) {
  return state.collaboration?.participants.find(
    (person) => person.id === state.collaboration?.following,
  );
}

export function FollowCameraBorder() {
  const color = useEditor((state) => followedParticipant(state)?.color);
  if (!color) return null;

  return (
    <div
      aria-hidden
      className="pointer-events-none absolute inset-0 z-10 border-4"
      style={{ borderColor: color }}
    />
  );
}

export function FollowCameraBanner() {
  const store = useEditorStore();
  const name = useEditor((state) => followedParticipant(state)?.name);
  const color = useEditor((state) => followedParticipant(state)?.color);
  if (name === undefined || !color) return null;

  return (
    <div className="pointer-events-none absolute inset-x-4 top-0 z-30 flex justify-center">
      <div
        className="pointer-events-auto flex min-w-0 items-center gap-1.5 rounded-b-lg p-1 pl-2 text-sm leading-tight font-medium text-slate-950 shadow-sm"
        style={{ backgroundColor: color }}
      >
        <span role="status" className="min-w-0 truncate">
          Following {name}
        </span>
        <Button
          size="sm"
          className="h-6 bg-black/15 px-2 py-0 hover:bg-black/20 active:bg-black/25"
          aria-label="Stop following"
          onClick={() => stopFollowingCamera(store)}
        >
          Stop
        </Button>
      </div>
    </div>
  );
}
