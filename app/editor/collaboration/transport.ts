import YProvider from "y-partyserver/provider";
import type { RoomDocument } from "./document";
import * as Y from "yjs";

export const ROOM_NAME_MAX_LENGTH = 32;

export function roomName(value: string) {
  return value.trim().toLowerCase();
}
export function isNamedRoom(value: string) {
  return (
    value.length <= ROOM_NAME_MAX_LENGTH && /^[a-z0-9][a-z0-9-]*$/.test(value)
  );
}
export function parseInvite(value: string | null): string | null {
  return value &&
    (isNamedRoom(value) || /^[a-f0-9-]{36}\.[a-f0-9-]{36}$/.test(value))
    ? value
    : null;
}
export function inviteFromLocation() {
  const path = location.pathname.match(/^\/room\/([^/]+)\/?$/);
  if (path) return parseInvite(roomName(path[1]));
  return parseInvite(new URLSearchParams(location.hash.slice(1)).get("room"));
}
export function editorUrlWithoutInvite() {
  const { pathname, search, hash } = location;
  if (pathname.startsWith("/room/")) return "/" + search;
  const params = new URLSearchParams(hash.slice(1));
  if (!params.has("room")) return pathname + search + hash;
  params.delete("room");
  return pathname + search + (params.size ? `#${params}` : "");
}
export function inviteUrl(invite: string) {
  const url = new URL(location.href);
  if (isNamedRoom(invite)) {
    url.pathname = `/room/${invite}`;
    url.hash = "";
    url.search = "";
  } else url.hash = new URLSearchParams({ room: invite }).toString();
  return url.toString();
}
function endpointUrl() {
  const endpoint =
    import.meta.env.VITE_COLLABORATION_URL ||
    (import.meta.env.DEV ? "http://127.0.0.1:8787" : "");
  if (!endpoint) throw new Error("The collaboration server is not configured.");
  const url = new URL(endpoint);
  if (
    url.protocol !== "https:" &&
    !(import.meta.env.DEV && url.protocol === "http:")
  )
    throw new Error("The collaboration server must use HTTPS.");
  return url;
}
function roomKey(invite: string) {
  return isNamedRoom(invite)
    ? `bear-editor-name-${invite}`
    : `bear-editor-v1-${invite}`;
}
export class RoomPasswordRequired extends Error {}
export class RoomNotFound extends Error {}
export type RoomAccess = {
  playerNumber?: number;
  generation: string;
  token: string;
  owner: boolean;
  locked: boolean;
};
function roomToken(invite: string) {
  const key = `bear-room-token:${invite}`;
  try {
    const existing = localStorage.getItem(key);
    if (existing) return existing;
    const token = crypto.randomUUID();
    localStorage.setItem(key, token);
    return token;
  } catch {
    return crypto.randomUUID();
  }
}
export async function prepareRoom(
  invite: string,
  {
    password,
    signal,
    creation,
  }: {
    password: string;
    signal: AbortSignal;
    creation?: { document: RoomDocument; locked: boolean };
  },
) {
  const url = endpointUrl();
  url.pathname = `/parties/rooms/${roomKey(invite)}`;
  // Serialize the first credential write when several tabs open the invite.
  const token = navigator.locks
    ? await navigator.locks.request(
        `bear-room-token:${invite}`,
        { signal },
        () => roomToken(invite),
      )
    : roomToken(invite);
  const response = await fetch(url, {
    method: "POST",
    signal,
    body: creation
      ? new Uint8Array(Y.encodeStateAsUpdate(creation.document.doc))
      : undefined,
    headers: {
      "X-Room-Token": token,
      "X-Room-Password": encodeURIComponent(password),
      ...(creation && {
        "Content-Type": "application/octet-stream",
        "X-Room-Action": creation.locked ? "create-locked" : "create",
      }),
    },
  }).catch((cause: unknown) => {
    signal.throwIfAborted();
    throw new Error("Couldn’t connect to room.", { cause });
  });
  if (response.status === 404 && !creation)
    throw new RoomNotFound("This room is unavailable. It may have expired.");
  if (response.status === 401)
    throw new RoomPasswordRequired(
      password ? "Incorrect password." : "Password required.",
    );
  if (response.status === 429)
    throw new Error("Too many room requests. Try again in a minute.");
  if (response.status === 503)
    throw new Error("Could not save the room. Try again later.");
  if (!response.ok)
    throw new Error(
      response.status === 410
        ? "Room recently ended. Choose another name."
        : response.status === 409 && creation?.locked
          ? "That room already exists. Choose another name or turn off the lock to join."
          : response.status === 403 && !creation?.locked
            ? "You were removed from this room."
            : response.status === 413
              ? "This level is too large for a room."
              : "Could not open room.",
    );
  return {
    ...((await response.json()) as Omit<RoomAccess, "token"> & {
      created: boolean;
    }),
    token,
  };
}
export async function manageRoom(
  invite: string,
  access: RoomAccess,
  action: "lock" | "kick" | "end",
  value = "",
) {
  const url = endpointUrl();
  url.pathname = `/parties/rooms/${roomKey(invite)}`;
  const response = await fetch(url, {
    method: "POST",
    headers: {
      "X-Room-Token": access.token,
      "X-Room-Generation": access.generation,
      "X-Room-Action": action,
    },
    body: value,
  });
  if (action === "kick" && response.status === 422)
    throw new Error("Can't remove a tab using your room owner access.");
  if (!response.ok) throw new Error("Could not update room.");
  return response.json();
}
export function createTransport(
  room: RoomDocument,
  invite: string,
  access?: RoomAccess,
) {
  if (!parseInvite(invite)) throw new Error("This session link is invalid.");
  const url = endpointUrl();
  return new YProvider(url.host, roomKey(invite), room.doc, {
    party: "rooms",
    protocol: url.protocol === "https:" ? "wss" : "ws",
    disableBc: true,
    maxBackoffTime: 5000,
    params: access
      ? { generation: access.generation, token: access.token }
      : {},
  });
}
