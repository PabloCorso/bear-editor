import type { PlayKeyBindings } from "~/editor/play-mode/play-settings";

function isRightShiftRideKey(bindings: PlayKeyBindings) {
  return [
    bindings.throttle,
    bindings.brake,
    bindings.brakeAlias,
    bindings.turn,
    bindings.voltLeft,
    bindings.voltRight,
    bindings.aloVolt,
  ].includes("ShiftRight");
}

export function getGoToPlayStartShortcut(bindings: PlayKeyBindings) {
  return isRightShiftRideKey(bindings) ? "Left Shift + Enter" : "Shift + Enter";
}

export function isGoToPlayStartShortcut(
  event: KeyboardEvent,
  bindings: PlayKeyBindings,
  pressedKeys: ReadonlySet<string>,
) {
  return (
    event.key === "Enter" &&
    event.shiftKey &&
    !event.metaKey &&
    !event.ctrlKey &&
    !event.altKey &&
    !event.isComposing &&
    // Left Shift stays an editor modifier, including when both keys are held.
    (pressedKeys.has("ShiftLeft") ||
      !pressedKeys.has("ShiftRight") ||
      !isRightShiftRideKey(bindings))
  );
}

// Shared decrease/increase pairs for tool adjustments, in priority order.
export const adjustmentShortcuts = {
  primary: { decrease: ["-", "_"], increase: ["+", "="] },
  secondary: { decrease: ["["], increase: ["]"] },
  tertiary: { decrease: [","], increase: ["."] },
};

export type AdjustmentPriority = keyof typeof adjustmentShortcuts;

export function getAdjustmentDelta(key: string, priority: AdjustmentPriority) {
  const { decrease, increase } = adjustmentShortcuts[priority];
  if (decrease.includes(key)) return -1;
  if (increase.includes(key)) return 1;
  return 0;
}

export function getAdjustmentShortcutKeys(priority: AdjustmentPriority) {
  const { decrease, increase } = adjustmentShortcuts[priority];
  return [decrease[0], increase[0]];
}

export const FIT_TO_VIEW_SHORTCUT = "Z";
export const TOGGLE_BOUNDS_SHORTCUT = "B";
export const IN_GAME_PREVIEW_SHORTCUT = "Shift + I";
export const AI_GUIDE_SHORTCUT = "Shift + A";
export const OPEN_KEYBOARD_SHORTCUTS_SHORTCUT = "?";
export const PREVIOUS_LEVEL_SHORTCUT = "PageUp";
export const NEXT_LEVEL_SHORTCUT = "PageDown";
export const LEVEL_PROPERTIES_SHORTCUT = "L";
export const TOPOLOGY_CHECK_SHORTCUT = "Shift + C";

export function getLevelGrassShortcut(
  alternateModifier: string,
  clear = false,
) {
  return `${alternateModifier} + ${clear ? "Shift + " : ""}G`;
}

export function isLevelGrassShortcut(event: KeyboardEvent) {
  // Option modifies event.key on macOS; use the physical G key instead.
  return (
    event.code === "KeyG" &&
    event.altKey &&
    !event.ctrlKey &&
    !event.metaKey &&
    !event.isComposing
  );
}

export function matchesKeyboardShortcut(
  event: KeyboardEvent,
  shortcut: string,
) {
  const normalized = shortcut.toUpperCase();
  const shiftPrefix = "SHIFT + ";
  const requiresShift = normalized.startsWith(shiftPrefix);
  const key = requiresShift ? normalized.slice(shiftPrefix.length) : normalized;

  return (
    key !== "" &&
    event.key.toUpperCase() === key &&
    event.shiftKey === requiresShift &&
    !event.metaKey &&
    !event.ctrlKey &&
    !event.altKey &&
    !event.isComposing
  );
}

export function isAiGuideShortcut(event: KeyboardEvent) {
  return (
    event.key.toLowerCase() === "a" &&
    event.shiftKey &&
    !event.metaKey &&
    !event.ctrlKey &&
    !event.altKey &&
    !event.isComposing
  );
}

export function getNewLevelShortcut(isMac: boolean) {
  if (typeof window !== "undefined" && window.bearDesktop)
    return isMac ? "⌘ + N" : "Ctrl + N";
  return isMac ? "Ctrl + N" : "Ctrl + Alt + N";
}

export function isNewLevelShortcut(event: KeyboardEvent, isMac: boolean) {
  if (typeof window !== "undefined" && window.bearDesktop) {
    return (
      event.key.toLowerCase() === "n" &&
      !event.shiftKey &&
      !event.altKey &&
      event.metaKey === isMac &&
      event.ctrlKey === !isMac
    );
  }
  return (
    event.key.toLowerCase() === "n" &&
    event.ctrlKey &&
    !event.metaKey &&
    !event.shiftKey &&
    event.altKey === !isMac
  );
}

export function formatShortcutCode(code: string): string {
  if (code === "") return "Unassigned";
  if (code === "PageUp") return "Page Up";
  if (code === "PageDown") return "Page Down";
  if (code === "ArrowLeft") return "←";
  if (code === "ArrowUp") return "↑";
  if (code === "ArrowRight") return "→";
  if (code === "ArrowDown") return "↓";
  if (code === "Equal") return "=";
  if (code === "Minus") return "-";
  if (code.startsWith("Key")) return code.slice(3);
  return code;
}
