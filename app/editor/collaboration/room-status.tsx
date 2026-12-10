import { cn } from "~/utils/misc";
import type { CollaborationState } from "./types";

export const roomStatusLabels: Record<CollaborationState["status"], string> = {
  connecting: "Connecting…",
  active: "Connected",
  waiting: "Connected",
  reconnecting: "Reconnecting…",
  offline: "Offline",
  sharing: "Sharing edit…",
  paused: "Editing paused",
  error: "Editing paused",
};

export function RoomStatusDot({
  status,
  className,
}: {
  status: CollaborationState["status"];
  className?: string;
}) {
  return (
    <span
      aria-hidden
      className={cn(
        "size-2 shrink-0 rounded-full",
        status === "active" || status === "waiting"
          ? "bg-green-500"
          : "bg-amber-500",
        className,
      )}
    />
  );
}
