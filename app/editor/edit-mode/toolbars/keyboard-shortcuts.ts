// A Shift key assigned to turning must be available when entering play mode.
function getGoToPlayStartShift(turnKey: string) {
  if (turnKey === "ShiftRight") return "ShiftLeft";
  if (turnKey === "ShiftLeft") return "ShiftRight";
  return undefined;
}

export function getGoToPlayStartShortcut(turnKey: string) {
  const shift = getGoToPlayStartShift(turnKey);
  const label =
    shift === "ShiftLeft"
      ? "Left Shift"
      : shift === "ShiftRight"
        ? "Right Shift"
        : "Shift";
  return `${label} + Enter`;
}
export function isGoToPlayStartShortcut(
  event: KeyboardEvent,
  turnKey: string,
  pressedKeys: ReadonlySet<string>,
) {
  const navigationShift = getGoToPlayStartShift(turnKey);
  return (
    event.key === "Enter" &&
    event.shiftKey &&
    (!navigationShift || pressedKeys.has(navigationShift)) &&
    !event.metaKey &&
    !event.ctrlKey &&
    !event.altKey &&
    !event.isComposing
  );
}

export const FIT_TO_VIEW_SHORTCUT = "Z";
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
