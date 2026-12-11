import type { RidePose } from "./ride-view";
import type { Position } from "../elma-types";
import type { EditorHistoryContent } from "../editor-state";
import type { EditorHistoryAction } from "../history/editor-history-actions";
import type { RemoteDraft } from "./drafts";

export const roomAvatars = {
  apple: "Bear",
  killer: "Cat",
  flower: "COV",
  apple2: "Polar bear",
  barrel: "Dogge",
  bush2: "Frog",
} as const;
export type Avatar = keyof typeof roomAvatars;

export function readRoomAvatar(value: unknown): Avatar {
  return typeof value === "string" && Object.hasOwn(roomAvatars, value)
    ? (value as Avatar)
    : "apple";
}

export type Participant = {
  id: number;
  name: string;
  avatar: Avatar;
  color: string;
  cursor?: Position;
  draft?: RemoteDraft;
  camera?: { center: Position; zoom: number };
  ride?: RidePose;
  rideTime?: number;
  rideRevision?: string;
  collectedApples?: string;
  mode: "editing" | "riding";
  following?: number;
};
export type CollaborationState = {
  status:
    | "connecting"
    | "active"
    | "waiting"
    | "reconnecting"
    | "offline"
    | "sharing"
    | "paused"
    | "error";
  initialized: boolean;
  hasUnsharedEdit?: boolean;
  levelRevision?: string;
  canUndo: boolean;
  canRedo: boolean;
  invite: string;
  owner?: boolean;
  locked?: boolean;
  message?: string;
  localProfile?: Pick<Participant, "name" | "avatar" | "color">;
  participants: Participant[];
  following?: number;
};
export function canEditRoom(status: CollaborationState["status"] | undefined) {
  return status === "active" || status === "waiting";
}

export type CollaborationHistoryBridge = {
  retainedReferenceImages: () => import("../reference-images").ReferenceImage[];
  undo: () => void;
  redo: () => void;
  allowEdit: (action: EditorHistoryAction) => boolean;
  commit: (before: EditorHistoryContent, after: EditorHistoryContent) => void;
};
