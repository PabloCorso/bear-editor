import type { EditorStore } from "../editor-store";
import type { Participant } from "./types";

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
