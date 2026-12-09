import type { EditorStore } from "../editor-store";
import type { CollaborationState, Participant } from "./types";

export function canFollowCamera(
  participant: Participant,
): participant is Participant & { camera: NonNullable<Participant["camera"]> } {
  return (
    participant.camera !== undefined && participant.following === undefined
  );
}

export function stopFollowingCamera(store: EditorStore) {
  const { collaboration } = store.getState();
  if (collaboration?.following !== undefined)
    store.setState({
      collaboration: { ...collaboration, following: undefined },
    });
}

export function toggleFollowingCamera(store: EditorStore, id: number) {
  const { collaboration, actions, isPlayMode } = store.getState();
  if (!collaboration?.initialized) return;
  if (collaboration.following === id) {
    stopFollowingCamera(store);
    return;
  }
  const target = collaboration.participants.find((person) => person.id === id);
  if (!target || !canFollowCamera(target)) return;
  if (isPlayMode) actions.stopPlayMode();
  store.setState({ collaboration: { ...collaboration, following: id } });
}

function getFollowedRide(room: CollaborationState | undefined) {
  const target = room?.participants.find(
    (person) => person.id === room.following,
  );
  if (
    target?.mode === "riding" &&
    target.ride &&
    target.rideRevision &&
    canFollowCamera(target)
  )
    return { ...target, ride: target.ride, rideRevision: target.rideRevision };
}

export function getSpectatedRider(room: CollaborationState | undefined) {
  const rider = getFollowedRide(room);
  if (rider && rider.rideRevision === room?.levelRevision) return rider;
}

export function isFollowedRideOnDifferentLevel(
  room: CollaborationState | undefined,
) {
  if (room?.levelRevision === undefined) return false;
  const rider = getFollowedRide(room);
  return rider !== undefined && rider.rideRevision !== room.levelRevision;
}
