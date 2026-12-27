export const artworkAnchors = [
  { value: "center", shortcut: "1", label: "Center", x: 0.5, y: 0.5 },
  { value: "top-left", shortcut: "2", label: "Top left", x: 0, y: 0 },
  { value: "top-right", shortcut: "3", label: "Top right", x: 1, y: 0 },
  { value: "bottom-right", shortcut: "5", label: "Bottom right", x: 1, y: 1 },
  { value: "bottom-left", shortcut: "4", label: "Bottom left", x: 0, y: 1 },
] as const;
export type ArtworkAnchor = (typeof artworkAnchors)[number]["value"];
export function normalizeArtworkAnchor(value: unknown): ArtworkAnchor {
  return (
    artworkAnchors.find((anchor) => anchor.value === value)?.value ?? "center"
  );
}
