import { readRoomAvatar, roomAvatars, type Avatar } from "./types";

export const avatarChoices = Object.keys(roomAvatars) as Avatar[];

type RoomProfile = { name: string; avatar: Avatar };

export function initialRoomProfile(playerNumber?: number): RoomProfile {
  let name: string | undefined;
  let avatar: string | null | undefined;
  try {
    name = localStorage.getItem("bear-room-nickname")?.trim().slice(0, 24);
    if (!name) {
      const legacyName = localStorage.getItem("bear-room-name")?.trim();
      // Older versions stored generated names in the same key as custom names.
      if (legacyName && !/^Player [1-9]\d{0,2}$/.test(legacyName))
        name = legacyName.slice(0, 24);
    }
    avatar = localStorage.getItem("bear-room-avatar");
  } catch {
    /* Storage may be unavailable. */
  }

  return {
    name:
      name ||
      (playerNumber === undefined ? "Player" : `Player ${playerNumber}`),
    avatar: avatar
      ? readRoomAvatar(avatar)
      : avatarChoices[Math.floor(Math.random() * avatarChoices.length)],
  };
}

export function rememberRoomProfile({ name, avatar }: Partial<RoomProfile>) {
  try {
    if (name !== undefined) localStorage.setItem("bear-room-nickname", name);
    if (avatar !== undefined) localStorage.setItem("bear-room-avatar", avatar);
  } catch {
    /* Storage may be unavailable. */
  }
}
