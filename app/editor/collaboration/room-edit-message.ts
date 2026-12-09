// Binary messages 0–3 belong to the Yjs provider. Replies use PartyServer's
// custom message channel so the provider can keep handling document and presence.
export const roomEditMessage = 4;
export const confirmedEditsReady = "room-edits:1";
export const confirmedEditId = /^[a-f0-9]{32}$/;
const headerLength = 37;
const encoder = new TextEncoder();
const decoder = new TextDecoder();

type RoomEditMessage = {
  id: string;
  update: Uint8Array;
  retryFrom?: Uint8Array;
};

export function encodeRoomEdit({ id, update, retryFrom }: RoomEditMessage) {
  const baseLength = retryFrom?.length ?? 0;
  const bytes = new Uint8Array(headerLength + baseLength + update.length);
  bytes[0] = roomEditMessage;
  bytes.set(encoder.encode(id), 1);
  new DataView(bytes.buffer).setUint32(33, baseLength);
  if (retryFrom) bytes.set(retryFrom, headerLength);
  bytes.set(update, headerLength + baseLength);
  return bytes;
}

export function decodeRoomEdit(bytes: Uint8Array): RoomEditMessage {
  if (bytes.length <= headerLength) throw new Error("Incomplete room edit");
  const id = decoder.decode(bytes.subarray(1, 33));
  const baseLength = new DataView(
    bytes.buffer,
    bytes.byteOffset,
    bytes.byteLength,
  ).getUint32(33);
  const updateOffset = headerLength + baseLength;
  if (!confirmedEditId.test(id) || updateOffset >= bytes.length)
    throw new Error("Invalid room edit");
  return {
    id,
    update: bytes.subarray(updateOffset),
    retryFrom: baseLength
      ? bytes.subarray(headerLength, updateOffset)
      : undefined,
  };
}
