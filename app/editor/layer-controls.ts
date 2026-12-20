import { isColorSpriteName } from "~/components/standard-sprites";
import type { Picture } from "./elma-types";

export type LayerKind =
  | "groundVertices"
  | "grassVertices"
  | "apples"
  | "killers"
  | "flowers"
  | "start"
  | "pictures"
  | "textures"
  | "colors";

export type LayerScope = string;
export type LayerRule = { scope: LayerScope; enabled: boolean };
export type LayerRules = readonly LayerRule[];
export type LayerControlMode = "visibility" | "selection";
export type LayerControls = Record<LayerControlMode, LayerRules>;

export const emptyLayerControls: LayerControls = {
  visibility: [],
  selection: [],
};

export const allLayersScope = "all";
export const allArtworkScope = "artwork";
export const layerTypeScope = (kind: LayerKind) =>
  JSON.stringify(["type", kind]);
export const layerDistanceScope = (distance: number) =>
  JSON.stringify(["distance", distance]);
export const layerAssetScope = (
  kind: LayerKind,
  name: string,
  distance?: number,
) =>
  JSON.stringify(
    distance === undefined
      ? ["asset", kind, name]
      : ["distanceAsset", distance, kind, name],
  );
export const layerMaskScope = (name: string, mask: string, distance?: number) =>
  JSON.stringify(
    distance === undefined
      ? ["mask", name, mask]
      : ["distanceMask", distance, name, mask],
  );

export function layerKindSubject(kind: LayerKind): LayerScope[] {
  return [allLayersScope, layerTypeScope(kind)];
}

export function pictureLayerKind(
  picture: Pick<Picture, "name" | "texture">,
): LayerKind {
  if (picture.texture) return "textures";
  return picture.name && isColorSpriteName(picture.name)
    ? "colors"
    : "pictures";
}

export function pictureLayerSubject(
  picture: Omit<Picture, "position">,
): LayerScope[] {
  const kind = pictureLayerKind(picture);
  const name = picture.texture || picture.name;
  return [
    ...layerKindSubject(kind),
    allArtworkScope,
    layerDistanceScope(picture.distance),
    layerAssetScope(kind, name),
    layerAssetScope(kind, name, picture.distance),
    ...(picture.texture && picture.mask
      ? [
          layerMaskScope(name, picture.mask),
          layerMaskScope(name, picture.mask, picture.distance),
        ]
      : []),
  ];
}

// Last applicable rule wins, so either grouping can override a broader rule
// without modifying the actual picture or distance.
export function layerSubjectEnabled(
  rules: LayerRules,
  subject: readonly LayerScope[],
): boolean {
  for (let index = rules.length - 1; index >= 0; index--) {
    const rule = rules[index]!;
    if (subject.includes(rule.scope)) return rule.enabled;
  }
  return true;
}

export function updateLayerRule(
  rules: LayerRules,
  scope: LayerScope,
  enabled: boolean,
): LayerRules {
  if (scope === allLayersScope) return enabled ? [] : [{ scope, enabled }];
  return [...rules.filter((rule) => rule.scope !== scope), { scope, enabled }];
}

export function layerKindVisible(controls: LayerControls, kind: LayerKind) {
  return layerSubjectEnabled(controls.visibility, layerKindSubject(kind));
}

export function layerPictureVisible(controls: LayerControls, picture: Picture) {
  return (
    controls.visibility.length === 0 ||
    layerSubjectEnabled(controls.visibility, pictureLayerSubject(picture))
  );
}
