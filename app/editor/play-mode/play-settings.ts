export type PlayKeyBindings = {
  throttle: string;
  brake: string;
  brakeAlias: string;
  turn: string;
  voltLeft: string;
  voltRight: string;
  aloVolt: string;
  escapeAlias: string;
  restart: string;
  rewind: string;
  captureStart: string;
  zoomIn: string;
  zoomOut: string;
};

export type PlayRunEndBehavior = "restart" | "pause" | "exit";

export type PlayVideoDetail = "high" | "low";

export const MIN_PLAY_FPS_LIMIT = 1;
export const MAX_PLAY_FPS_LIMIT = 999;

export type PlaySettings = {
  runEndBehavior: PlayRunEndBehavior;
  showCollectedApples: boolean;
  videoDetail: PlayVideoDetail;
  animatedObjects: boolean;
  stillObjects: boolean;
  picturesInBackground: boolean;
  gravityArrows: boolean;
  showFps: boolean;
  limitFps: boolean;
  fpsLimit: number;
  keyBindings: PlayKeyBindings;
};

export const PLAY_MODE_PIXELS_PER_METER = 48;
export const PLAY_MODE_MIN_ZOOM = 0.2;
export const PLAY_MODE_MAX_ZOOM = 5;
export const DEFAULT_PLAY_MODE_ZOOM = 1.6;

export const defaultPlaySettings: PlaySettings = {
  runEndBehavior: "pause",
  showCollectedApples: false,
  videoDetail: "high",
  animatedObjects: true,
  stillObjects: false,
  picturesInBackground: false,
  gravityArrows: true,
  showFps: false,
  limitFps: false,
  fpsLimit: 60,
  keyBindings: {
    throttle: "ArrowUp",
    brake: "ArrowDown",
    brakeAlias: "",
    turn: "Space",
    voltLeft: "ArrowLeft",
    voltRight: "ArrowRight",
    aloVolt: "KeyA",
    escapeAlias: "",
    restart: "Enter",
    rewind: "KeyR",
    captureStart: "KeyS",
    zoomIn: "Equal",
    zoomOut: "Minus",
  },
};

/** Preserve existing custom controls when introducing new shortcuts. */
export function loadPlayKeyBindings(
  saved: Partial<PlayKeyBindings> = {},
): PlayKeyBindings {
  const bindings = { ...defaultPlaySettings.keyBindings, ...saved };
  for (const key of [
    "restart",
    "rewind",
    "captureStart",
    "zoomIn",
    "zoomOut",
  ] as const) {
    if (
      saved[key] === undefined &&
      Object.values(saved).includes(bindings[key])
    ) {
      bindings[key] = "";
    }
  }
  return bindings;
}
