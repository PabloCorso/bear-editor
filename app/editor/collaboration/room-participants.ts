import { testStartColors } from "../test-starts";
import { readDraft } from "./drafts";
import { readCollectedApples } from "./ride-apples";
import { readRidePose } from "./ride-view";
import type { createTransport } from "./transport";
import {
  roomAvatars,
  type CollaborationState,
  type Participant,
} from "./types";

type AwarenessStates = ReturnType<
  ReturnType<typeof createTransport>["awareness"]["getStates"]
>;

const avatars = new Set<string>([
  ...Object.keys(roomAvatars),
  "barrel",
  "bush2",
  "mushroom",
  "rider",
  "flag",
]);

function assignParticipantColors(ids: number[]) {
  const colors = new Map<number, string>();
  const available = new Set(testStartColors);

  // Reserve preferred colors first so resolving a collision leaves other
  // participants' preferred colors alone.
  for (const id of ids) {
    const preferred = testStartColors[id % testStartColors.length];
    if (available.delete(preferred)) colors.set(id, preferred);
  }
  for (const id of ids) {
    if (colors.has(id)) continue;
    const color =
      available.values().next().value ??
      testStartColors[id % testStartColors.length];
    available.delete(color);
    colors.set(id, color);
  }
  return colors;
}

function validPoint(value: unknown): value is { x: number; y: number } {
  if (!value || typeof value !== "object") return false;
  const p = value as { x: number; y: number };
  return (
    Number.isFinite(p.x) &&
    Number.isFinite(p.y) &&
    Math.abs(p.x) < 1e9 &&
    Math.abs(p.y) < 1e9
  );
}

export function readRoomParticipants(states: AwarenessStates, localId: number) {
  const participants: Participant[] = [];
  let localProfile: CollaborationState["localProfile"];
  const entries = [...states]
    .filter(([, { person }]) => {
      return (
        person && typeof person.name === "string" && avatars.has(person.avatar)
      );
    })
    .sort(([a], [b]) => a - b);
  const colors = assignParticipantColors(entries.map(([id]) => id));
  for (const [id, value] of entries) {
    const p = value.person;
    const profile = {
      name: p.name.slice(0, 24),
      avatar: p.avatar,
      color: colors.get(id)!,
    };
    if (id === localId) {
      localProfile = profile;
      continue;
    }
    const view = value.view;
    const participant: Participant = {
      id,
      ...profile,
      mode: view?.mode === "riding" ? "riding" : "editing",
    };
    if (participant.mode === "riding") {
      participant.ride = readRidePose(view?.ride);
      if (
        typeof view?.rideRevision === "string" &&
        /^[a-f0-9]{8}$/.test(view.rideRevision)
      )
        participant.rideRevision = view.rideRevision;
      participant.collectedApples = readCollectedApples(view?.collectedApples);
      if (Number.isSafeInteger(view?.rideTime) && view.rideTime >= 0)
        participant.rideTime = view.rideTime;
    }
    if (validPoint(view?.cursor)) participant.cursor = view.cursor;
    if (participant.mode === "editing")
      participant.draft = readDraft(view?.draft);
    if (
      validPoint(view?.camera?.center) &&
      Number.isFinite(view.camera.zoom) &&
      view.camera.zoom > 0 &&
      view.camera.zoom < 10000
    )
      participant.camera = view.camera;
    if (Number.isInteger(view?.following))
      participant.following = view.following;
    participants.push(participant);
  }
  return { participants, localProfile };
}
