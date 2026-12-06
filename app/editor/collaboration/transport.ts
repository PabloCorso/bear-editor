import YProvider from "y-partyserver/provider";
import type { RoomDocument } from "./document";

export function createInvite() {
  return `${crypto.randomUUID()}.${crypto.randomUUID()}`;
}
export function parseInvite(value: string | null): string | null {
  return value && /^[a-f0-9-]{36}\.[a-f0-9-]{36}$/.test(value) ? value : null;
}
export function inviteFromLocation() {
  return parseInvite(new URLSearchParams(location.hash.slice(1)).get("room"));
}
export function inviteUrl(invite: string) {
  const url = new URL(location.href);
  url.hash = new URLSearchParams({ room: invite }).toString();
  return url.toString();
}
export function createTransport(room: RoomDocument, invite: string) {
  if (!parseInvite(invite)) throw new Error("This session link is invalid.");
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
  return new YProvider(url.host, `bear-editor-v1-${invite}`, room.doc, {
    party: "rooms",
    protocol: url.protocol === "https:" ? "wss" : "ws",
    disableBc: true,
    maxBackoffTime: 5000,
    resyncInterval: 10000,
  });
}
