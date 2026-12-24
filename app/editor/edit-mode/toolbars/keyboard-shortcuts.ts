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

export const FIT_TO_VIEW_SHORTCUT = "Z";
export const TOGGLE_BOUNDS_SHORTCUT = "B";
export const AI_GUIDE_SHORTCUT = "Shift + A";
export const OPEN_KEYBOARD_SHORTCUTS_SHORTCUT = "?";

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
  if (code === "ArrowLeft") return "←";
  if (code === "ArrowUp") return "↑";
  if (code === "ArrowRight") return "→";
  if (code === "ArrowDown") return "↓";
  if (code === "Equal") return "=";
  if (code === "Minus") return "-";
  if (code.startsWith("Key")) return code.slice(3);
  return code;
}
