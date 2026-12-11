import type { EditorStore } from "../editor-store";
import type { EditorLevel, Position } from "../elma-types";
import { defaultBikeCoords, type BikeCoords } from "../kuski-geometry";
import { DEFAULT_OBJECT_RENDER_DISTANCE } from "../render/render-constants";
import type { WorldRenderBikeItem } from "../render/world-scene";
import type { Participant } from "./types";
import type { RideApples } from "./ride-apples";
import type { RiderMarker } from "./name-tag";

export type RidePose = Pick<
  WorldRenderBikeItem["fallback"],
  "bike" | "head"
> & {
  coords: BikeCoords;
  color?: WorldRenderBikeItem["color"];
};
type RideView = { camera: NonNullable<Participant["camera"]>; ride: RidePose };

// Keep the latest frame separate from the document and the presence send loop.
type PublishedRideView = RideView & {
  time: number;
  apples: RideApples;
  revision: string;
};

// Hash the ordered level data the rider and spectator both have. The test start
// and title are independent of the terrain and scenery used to render the run.
export function rideLevelRevision({
  polygons,
  apples,
  killers,
  flowers,
  pictures,
  ground,
  sky,
  lgr,
}: EditorLevel) {
  const data = JSON.stringify(
    [polygons, apples, killers, flowers, pictures, ground, sky, lgr],
    (_key, value: unknown) =>
      value && typeof value === "object" && !Array.isArray(value)
        ? Object.fromEntries(
            Object.entries(value).sort(([a], [b]) =>
              a < b ? -1 : Number(a > b),
            ),
          )
        : value,
  );
  let hash = 2166136261;
  for (let i = 0; i < data.length; i++)
    hash = Math.imul(hash ^ data.charCodeAt(i), 16777619);
  return (hash >>> 0).toString(16).padStart(8, "0");
}
const views = new WeakMap<EditorStore, PublishedRideView>();
export function setRideView(store: EditorStore, view?: PublishedRideView) {
  if (view) views.set(store, view);
  else views.delete(store);
}
export function getRideView(store: EditorStore) {
  return views.get(store);
}

const motionKeys = [
  "bikeR",
  "leftX",
  "leftY",
  "leftR",
  "rightX",
  "rightY",
  "rightR",
  "headX",
  "headY",
  "turnProgress",
  "voltProgress",
] as const;

function readPoint(value: unknown): Position | undefined {
  if (!value || typeof value !== "object") return;
  const { x, y } = value as Position;
  if (
    Number.isFinite(x) &&
    Number.isFinite(y) &&
    Math.abs(x) < 1e9 &&
    Math.abs(y) < 1e9
  )
    return { x, y };
}

const parsedPoses = new WeakMap<object, RidePose>();

export function readRidePose(value: unknown): RidePose | undefined {
  if (!value || typeof value !== "object") return;
  const cached = parsedPoses.get(value);
  if (cached) return cached;
  const candidate = value as Partial<RidePose>;
  const bike = readPoint(candidate.bike);
  const head = readPoint(candidate.head);
  const coords = candidate.coords;
  if (!bike || !head || !coords || typeof coords !== "object") return;
  const { turn, voltDirection } = coords;
  if (turn !== 0 && turn !== 1) return;
  if (
    voltDirection !== null &&
    voltDirection !== "left" &&
    voltDirection !== "right"
  )
    return;
  const parsed = { ...defaultBikeCoords, turn, voltDirection };
  for (const key of motionKeys) {
    const number = coords[key];
    if (!Number.isFinite(number) || Math.abs(number) >= 1e9) return;
    parsed[key] = number;
  }
  const { color } = candidate;
  const pose = {
    bike,
    head,
    coords: parsed,
    color:
      typeof color === "string" && /^#[0-9a-f]{6}$/i.test(color)
        ? color
        : undefined,
  };
  parsedPoses.set(value, pose);
  return pose;
}

export function rideBikeItem({
  bike,
  head,
  coords,
  color,
}: RidePose): WorldRenderBikeItem {
  const leftWheel = {
    x: bike.x + coords.leftX / 1000,
    y: bike.y - coords.leftY / 1000,
  };
  const rightWheel = {
    x: bike.x + coords.rightX / 1000,
    y: bike.y - coords.rightY / 1000,
  };
  return {
    type: "bike",
    distance: DEFAULT_OBJECT_RENDER_DISTANCE,
    forceVisible: true,
    start: leftWheel,
    coords,
    color,
    fallback: {
      bike,
      head,
      leftWheel,
      rightWheel,
      flipped: coords.turn === 1,
      rotation: (coords.bikeR * Math.PI * 2) / 10000,
    },
  };
}

export class RideMotion {
  private from: RideView | undefined;
  private target: RideView | undefined;
  private end = 0;
  private duration = 0;

  get animating() {
    return performance.now() < this.end;
  }

  update(view: RideView, now: number, duration = 80): RideView {
    if (
      view.ride !== this.target?.ride ||
      view.camera !== this.target?.camera
    ) {
      this.from = this.sample(now);
      this.target = view;
      this.duration = duration;
      // Restarts and rewinds can jump across the level.
      const { bike } = view.ride;
      this.end =
        this.from &&
        Math.hypot(
          bike.x - this.from.ride.bike.x,
          bike.y - this.from.ride.bike.y,
        ) < 5
          ? now + duration
          : now;
    }
    return this.sample(now) ?? view;
  }

  private sample(now: number): RideView | undefined {
    if (!this.target || !this.from || now >= this.end) return this.target;
    const progress = Math.max(0, 1 - (this.end - now) / this.duration);
    const tween = (a: number, b: number) => a + (b - a) * progress;
    const point = (a: Position, b: Position) => ({
      x: tween(a.x, b.x),
      y: tween(a.y, b.y),
    });
    const coords = { ...this.target.ride.coords };
    for (const key of motionKeys) {
      if (key === "turnProgress" && this.from.ride.coords.turn !== coords.turn)
        continue;
      if (
        key === "voltProgress" &&
        this.from.ride.coords.voltDirection !== coords.voltDirection
      )
        continue;
      coords[key] = tween(this.from.ride.coords[key], coords[key]);
    }
    return {
      ride: {
        ...this.target.ride,
        bike: point(this.from.ride.bike, this.target.ride.bike),
        head: point(this.from.ride.head, this.target.ride.head),
        coords,
      },
      camera: {
        center: point(this.from.camera.center, this.target.camera.center),
        zoom: tween(this.from.camera.zoom, this.target.camera.zoom),
      },
    };
  }
}

export class RemoteRiders {
  private motions = new Map<number, RideMotion>();

  get animating() {
    return [...this.motions.values()].some((motion) => motion.animating);
  }

  sample(participants: Participant[] | undefined, now: number) {
    const active = new Map<number, RideMotion>();
    const riders: RiderMarker[] = [];
    if (participants?.length) {
      const duration = window.matchMedia("(prefers-reduced-motion: reduce)")
        .matches
        ? 0
        : undefined;
      for (const participant of participants) {
        if (!participant.ride || !participant.camera) continue;
        const motion = this.motions.get(participant.id) ?? new RideMotion();
        const { ride } = motion.update(
          { ride: participant.ride, camera: participant.camera },
          now,
          duration,
        );
        active.set(participant.id, motion);
        riders.push({
          id: participant.id,
          name: participant.name,
          color: participant.color,
          bike: rideBikeItem(ride),
        });
      }
    }
    this.motions = active;
    return riders;
  }
}
