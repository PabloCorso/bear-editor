import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "~/components/ui/tooltip";
import { cn } from "~/utils/misc";
import { useEditor, useEditorStore } from "../use-editor-store";
import { ElmaAvatar } from "./avatar";
import { canFollowCamera, toggleFollowingCamera } from "./follow-camera";

export function ParticipantStack({ className }: { className?: string }) {
  const store = useEditorStore();
  const room = useEditor((state) => state.collaboration);
  const localProfile =
    room?.status === "error" ? undefined : room?.localProfile;
  if (!room?.initialized || (!localProfile && !room.participants.length))
    return null;

  return (
    <div
      role="group"
      aria-label="Participants"
      className={cn(
        "pointer-events-auto isolate flex max-w-40 flex-wrap items-center justify-end gap-y-1",
        className,
      )}
    >
      {room.participants.map((person) => {
        const followed = room.following === person.id;
        return (
          <Tooltip key={person.id}>
            <TooltipTrigger>
              <button
                type="button"
                aria-label={`Follow ${person.name} (${person.mode})`}
                aria-pressed={followed}
                aria-disabled={!followed && !canFollowCamera(person)}
                onClick={() => toggleFollowingCamera(store, person.id)}
                className={cn(
                  "relative -ml-2 flex cursor-pointer rounded-full shadow-sm hover:z-30 focus-visible:z-20 focus-visible:outline-2 focus-visible:outline-offset-2 aria-disabled:cursor-default",
                  followed
                    ? "z-10 ring-2 ring-current ring-offset-1 ring-offset-[var(--background-screen)]"
                    : "z-0",
                )}
                style={{ color: person.color }}
              >
                <ElmaAvatar
                  avatar={person.avatar}
                  color={person.color}
                  className="size-8"
                />
              </button>
            </TooltipTrigger>
            <TooltipContent side="bottom" sideOffset={8}>
              {person.name} · {person.mode === "riding" ? "Riding" : "Editing"}
            </TooltipContent>
          </Tooltip>
        );
      })}
      {localProfile && (
        <Tooltip>
          <TooltipTrigger>
            <span
              role="img"
              aria-label={`${localProfile.name} (you)`}
              className="relative -ml-2 flex rounded-full shadow-sm hover:z-30"
            >
              <ElmaAvatar
                avatar={localProfile.avatar}
                color={localProfile.color}
                className="size-8"
              />
            </span>
          </TooltipTrigger>
          <TooltipContent side="bottom" sideOffset={8}>
            {localProfile.name} (you)
          </TooltipContent>
        </Tooltip>
      )}
    </div>
  );
}

export function FollowCameraBorder() {
  const color = useEditor(
    (state) =>
      state.collaboration?.participants.find(
        (person) => person.id === state.collaboration?.following,
      )?.color,
  );
  if (!color) return null;

  return (
    <div
      aria-hidden
      className="pointer-events-none absolute inset-0 z-10 border-2 opacity-70"
      style={{ borderColor: color }}
    />
  );
}
