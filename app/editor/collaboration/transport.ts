import YProvider from "y-partyserver/provider";
import type { RoomDocument } from "./document";
import * as Y from "yjs";

export function roomName(value: string) {
  return value.trim().toLowerCase();
}
export function isNamedRoom(value: string) {
  return /^[a-z0-9][a-z0-9-]{0,31}$/.test(value);
}
export function parseInvite(value: string | null): string | null {
  return value &&
    (isNamedRoom(value) || /^[a-f0-9-]{36}\.[a-f0-9-]{36}$/.test(value))
    ? value
    : null;
}
export function inviteFromLocation() {
  const path = location.pathname.match(/^\/meet\/([^/]+)\/?$/);
  if (path) return parseInvite(roomName(path[1]));
  return parseInvite(new URLSearchParams(location.hash.slice(1)).get("room"));
}
export function inviteUrl(invite: string) {
  const url = new URL(location.href);
  if (isNamedRoom(invite)) {
    url.pathname = `/meet/${invite}`;
    url.hash = "";
    url.search = "";
  } else url.hash = new URLSearchParams({ room: invite }).toString();
  return url.toString();
}
function endpointUrl() {
  const endpoint =
    import.meta.env.VITE_COLLABORATION_URL ||
    (import.meta.env.DEV ? "http://localhost:8787" : "");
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
export async function prepareRoom(invite: string, candidate: RoomDocument) {
  const url = endpointUrl();
  url.pathname = `/parties/rooms/${roomKey(invite)}`;
  const response = await fetch(url, {
    method: "POST",
    body: new Uint8Array(Y.encodeStateAsUpdate(candidate.doc)),
    headers: { "Content-Type": "application/octet-stream" },
  });
  if (!response.ok)
    throw new Error(
      response.status === 410
        ? "Room recently ended. Choose another name."
        : "Could not open room.",
    );
  return (await response.json()) as { created: boolean; generation: string };
}
export function createTransport(
  room: RoomDocument,
  invite: string,
  generation?: string,
) {
  if (!parseInvite(invite)) throw new Error("This session link is invalid.");
  const url = endpointUrl();
  return new YProvider(url.host, roomKey(invite), room.doc, {
    party: "rooms",
    protocol: url.protocol === "https:" ? "wss" : "ws",
    disableBc: true,
    maxBackoffTime: 5000,
    params: generation ? { generation } : {},
  });
}
