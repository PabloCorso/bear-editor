export const artworkAnchors = [
  { value: "center", label: "Center", x: 0.5, y: 0.5 },
  { value: "top-left", label: "Top left", x: 0, y: 0 },
  { value: "top-right", label: "Top right", x: 1, y: 0 },
  { value: "bottom-right", label: "Bottom right", x: 1, y: 1 },
  { value: "bottom-left", label: "Bottom left", x: 0, y: 1 },
] as const;
export type ArtworkAnchor = (typeof artworkAnchors)[number]["value"];
export function normalizeArtworkAnchor(value: unknown): ArtworkAnchor {
  return (
    artworkAnchors.find((anchor) => anchor.value === value)?.value ?? "center"
  );
}
