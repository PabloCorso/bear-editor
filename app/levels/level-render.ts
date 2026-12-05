import type { SelectionClipboard } from "~/editor/edit-mode/tools/selection-clipboard";
import type { Position } from "~/editor/elma-types";

export const levelRenderPath = "/_level-render";

export type PreviewAppearance = "editor" | "game";

export type LevelRenderInput = {
  selection: SelectionClipboard;
  start?: Position;
  ground?: string;
  sky?: string;
  appearance: PreviewAppearance;
  flat?: boolean;
};

export function parsePreviewAppearance(value: unknown = "editor") {
  return value === "editor" || value === "game" ? value : undefined;
}

declare global {
  interface Window {
    renderBearLevelPreview?: (input: LevelRenderInput) => Promise<string>;
  }
}
