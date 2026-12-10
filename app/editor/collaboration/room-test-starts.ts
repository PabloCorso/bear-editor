import equal from "fast-deep-equal";
import {
  testStartPrefix,
  validateTestStart,
  type SharedTestStart,
} from "./room-schema";
import { moveTestStart, type TestStartSession } from "../test-starts";
import type { Position } from "../elma-types";
import { Vec2 } from "../play-mode/engine/core/vec2";
import { RideMoment } from "../play-mode/engine/game/ride-history";
import type { SharedRideSnapshot } from "./room-ride-snapshot";

const sharedSnapshots = new WeakMap<
  RideMoment["snapshot"],
  SharedRideSnapshot
>();

function shareRide(ride: RideMoment | undefined) {
  if (!ride) return;
  const source = ride.capturedSnapshot;
  const shared = sharedSnapshots.get(source);
  if (shared) return shared;
  const { collected, ...snapshot } = source;
  // Clone the frame to plain data, leaving the local RideMoment and Vec2s intact.
  const data: SharedRideSnapshot = structuredClone({
    ...snapshot,
    collected: [...collected],
  });
  sharedSnapshots.set(source, data);
  return data;
}

function restoreRide(data: SharedRideSnapshot, position: Position) {
  const { motor, collected, ...timing } = data;
  const vector = ({ x, y }: Position) => new Vec2(x, y);
  const body = (body: SharedRideSnapshot["motor"]["bike"]) => ({
    ...body,
    r: vector(body.r),
    v: vector(body.v),
  });
  const capture = new RideMoment(
    {
      ...timing,
      collected: new Set(collected),
      motor: {
        ...motor,
        bike: body(motor.bike),
        leftWheel: body(motor.leftWheel),
        rightWheel: body(motor.rightWheel),
        headR: vector(motor.headR),
        bodyR: vector(motor.bodyR),
        bodyV: vector(motor.bodyV),
      },
    },
    null,
  );
  sharedSnapshots.set(capture.capturedSnapshot, data);
  return capture.moveTo(position);
}

export type TestStartChange = {
  key: string;
  before?: SharedTestStart;
  after?: SharedTestStart;
};

export function testStartChanges(
  records: ReadonlyMap<string, SharedTestStart>,
  before: TestStartSession,
  after: TestStartSession,
): TestStartChange[] {
  if (before.items === after.items) return [];
  const remaining = new Map(after.items.map((item) => [item.id, item]));
  const changes: TestStartChange[] = [];
  for (const item of before.items) {
    const next = remaining.get(item.id);
    remaining.delete(item.id);
    const key = testStartPrefix + item.id;
    const current = records.get(key);
    // A peer may have deleted this marker while it was being dragged.
    if (!current || next === item) continue;
    const updated = next
      ? {
          ...current,
          name: next.name !== item.name ? next.name : current.name,
          position: equal(next.position, item.position)
            ? current.position
            : next.position,
          color: next.color !== item.color ? next.color : current.color,
          ride:
            next.ride?.capturedSnapshot === item.ride?.capturedSnapshot
              ? current.ride
              : shareRide(next.ride),
        }
      : undefined;
    if (!equal(current, updated))
      changes.push({ key, before: current, after: updated });
  }
  let order = Math.max(before.nextNumber, after.nextNumber - remaining.size);
  for (const { id, name, position, color, ride } of remaining.values()) {
    changes.push({
      key: testStartPrefix + id,
      after: { name, position, color, order, ride: shareRide(ride) },
    });
    order++;
  }
  for (const { key, after } of changes)
    if (after) validateTestStart(key, after);
  return changes;
}

export function applyTestStartRecords(
  records: ReadonlyMap<string, SharedTestStart>,
  session: TestStartSession,
): TestStartSession {
  const previous = new Map(session.items.map((item) => [item.id, item]));
  const items = [...records]
    .sort(
      ([a, first], [b, second]) =>
        first.order - second.order || a.localeCompare(b),
    )
    .map(([key, { name, position, color, ride: sharedRide }]) => {
      const id = key.slice(testStartPrefix.length);
      const item = previous.get(id);
      const samePosition = item && equal(item.position, position);
      const sameRide = equal(sharedRide, shareRide(item?.ride));
      if (
        samePosition &&
        sameRide &&
        item.name === name &&
        item.color === color
      )
        return item;
      const start = {
        id,
        name,
        position: samePosition ? item.position : { ...position },
        color,
        ride: sameRide
          ? item?.ride
          : sharedRide && restoreRide(sharedRide, position),
      };
      return sameRide && !samePosition
        ? moveTestStart(start, start.position)
        : start;
    });
  let nextNumber = session.nextNumber;
  for (const { order } of records.values())
    nextNumber = Math.max(nextNumber, order + 1);
  const activeId = items.some((item) => item.id === session.activeId)
    ? session.activeId
    : null;
  if (
    nextNumber === session.nextNumber &&
    activeId === session.activeId &&
    items.length === session.items.length &&
    items.every((item, index) => item === session.items[index])
  )
    return session;
  return { ...session, items, activeId, nextNumber };
}
