import { readRoomAvatar, roomAvatars, type Avatar } from "./types";

export const avatarChoices = Object.keys(roomAvatars) as Avatar[];

type RoomProfile = { name: string; avatar: Avatar };

export function initialRoomProfile(): RoomProfile {
  let name: string | undefined;
  let avatar: string | null | undefined;
  try {
    name = localStorage.getItem("bear-room-name")?.trim().slice(0, 24);
    avatar = localStorage.getItem("bear-room-avatar");
  } catch {
    /* Storage may be unavailable. */
  }

  return {
    name: name || `Player ${Math.floor(Math.random() * 999) + 1}`,
    avatar: avatar
      ? readRoomAvatar(avatar)
      : avatarChoices[Math.floor(Math.random() * avatarChoices.length)],
  };
}

export function rememberRoomProfile({ name, avatar }: RoomProfile) {
  try {
    localStorage.setItem("bear-room-name", name);
    localStorage.setItem("bear-room-avatar", avatar);
  } catch {
    /* Storage may be unavailable. */
  }
}
