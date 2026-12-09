type Field<T> = (value: unknown) => value is T;

function record<T>(fields: { [Key in keyof T]: Field<T[Key]> }): Field<T> {
  const entries = Object.entries<Field<unknown>>(fields);
  return (value): value is T => {
    if (!value || typeof value !== "object") return false;
    const data = value as Record<string, unknown>;
    return (
      Object.keys(data).length === entries.length &&
      entries.every(
        ([key, check]) => Object.hasOwn(data, key) && check(data[key]),
      )
    );
  };
}

const number = (value: unknown): value is number =>
  typeof value === "number" && Number.isFinite(value) && Math.abs(value) <= 1e9;
const boolean = (value: unknown) => typeof value === "boolean";
const positive = (value: unknown): value is number =>
  number(value) && value > 0;
const vector = record({ x: number, y: number });
const body = record({
  r: vector,
  v: vector,
  rotation: number,
  angularVelocity: number,
  radius: positive,
  mass: positive,
  inertia: positive,
});
const motor = record({
  bike: body,
  leftWheel: body,
  rightWheel: body,
  headR: vector,
  bodyR: vector,
  bodyV: vector,
  flippedBike: boolean,
  flippedCamera: boolean,
  gravityDirection: (value: unknown) =>
    value === 0 || value === 1 || value === 2 || value === 3,
  appleCount: number,
  lastAppleTime: number,
  prevBrake: boolean,
  leftWheelBrakeRotation: number,
  rightWheelBrakeRotation: number,
  voltingRight: boolean,
  voltingLeft: boolean,
  rightVoltTime: number,
  leftVoltTime: number,
  angularVelocityPreRightVolt: number,
  angularVelocityPreLeftVolt: number,
});

// A captured frame is enough to resume riding. The preceding rewind history is local.
export const isSharedRideSnapshot = record({
  motor,
  gameTime: number,
  accumulator: number,
  result: (value: unknown) =>
    value === "playing" ||
    value === "dead" ||
    value === "won" ||
    value === "escaped",
  winTime: number,
  lastVoltTime: number,
  lastVoltDirection: (value: unknown) =>
    value === null || value === "left" || value === "right",
  lastTurnTime: number,
  flipFactor: number,
  cameraFlipFactor: number,
  collected: (value: unknown): value is string[] =>
    Array.isArray(value) &&
    value.length <= 50000 &&
    Array.from(value).every(
      (key) => typeof key === "string" && key.length <= 100,
    ),
});

export type SharedRideSnapshot =
  typeof isSharedRideSnapshot extends Field<infer T> ? T : never;
