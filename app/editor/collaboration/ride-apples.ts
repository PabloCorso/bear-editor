import type { GameObject } from "../play-mode/engine/level";

// Leave room in the 1 KiB awareness packet for the rider pose and profile.
// This covers 480 apples, above Classic's 252-object limit.
const MAX_MASK_BYTES = 60;
const MAX_PAYLOAD_LENGTH = 9 + (MAX_MASK_BYTES / 3) * 4;

export function readCollectedApples(value: unknown) {
  return typeof value === "string" &&
    value.length <= MAX_PAYLOAD_LENGTH &&
    /^[a-f0-9]{8}:(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(
      value,
    )
    ? value
    : undefined;
}

export class RideApples {
  private readonly apples: GameObject[];
  private readonly layout: string;
  private applied: string | undefined;

  constructor(objects: GameObject[]) {
    // Gameplay sorting preserves the relative order of apples.
    this.apples = objects.filter((object) => object.type === "food");
    let hash = 2166136261;
    for (const apple of this.apples) {
      const entry = `${apple.r.x},${apple.r.y},${apple.animation},${apple.property};`;
      for (let index = 0; index < entry.length; index++)
        hash = Math.imul(hash ^ entry.charCodeAt(index), 16777619);
    }
    this.layout = (hash >>> 0).toString(16).padStart(8, "0");
  }

  capture() {
    const bytes = Math.ceil(this.apples.length / 8);
    if (bytes > MAX_MASK_BYTES) return;
    const mask = new Uint8Array(bytes);
    let collected = false;
    for (const [index, apple] of this.apples.entries()) {
      if (apple.active) continue;
      mask[index >> 3] |= 1 << (index & 7);
      collected = true;
    }
    if (collected)
      return `${this.layout}:${btoa(String.fromCharCode(...mask))}`;
  }

  apply(payload: string | undefined) {
    if (payload === this.applied) return;
    this.applied = payload;
    // If the rider and spectator loaded different apple layouts, the
    // rider's indices cannot identify apples in this scene.
    const mask = payload?.startsWith(`${this.layout}:`)
      ? atob(payload.slice(9))
      : "";
    const matches = mask.length === Math.ceil(this.apples.length / 8);
    for (const [index, apple] of this.apples.entries()) {
      apple.active =
        !matches || (mask.charCodeAt(index >> 3) & (1 << (index & 7))) === 0;
    }
  }
}
