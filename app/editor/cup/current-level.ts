import type { EditorLevel } from "~/editor/elma-types";

const key = "bear-cup-current-level";
let current: EditorLevel | undefined;

export function setCupCurrentLevel(level: EditorLevel) {
  current = structuredClone(level);
  try {
    sessionStorage.setItem(key, JSON.stringify(current));
  } catch {
    // The in-memory snapshot still works when storage is unavailable.
  }
}

export function readCupCurrentLevel(): EditorLevel | undefined {
  if (current) return current;
  try {
    const saved = sessionStorage.getItem(key);
    return saved ? JSON.parse(saved) as EditorLevel : undefined;
  } catch {
    return undefined;
  }
}
