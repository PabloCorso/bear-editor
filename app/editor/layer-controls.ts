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
type LayerIsolation = { scope: LayerScope; previous: LayerRules };
export type LayerControls = Record<LayerControlMode, LayerRules> & {
  isolation?: Partial<Record<LayerControlMode, LayerIsolation>>;
};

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
  picture: Partial<Pick<Picture, "name" | "texture">>,
): LayerKind {
  if (picture.texture) return "textures";
  return picture.name && isColorSpriteName(picture.name)
    ? "colors"
    : "pictures";
}

type PictureLayerInput = Pick<Picture, "distance"> &
  Partial<Pick<Picture, "name" | "texture" | "mask">>;

// Pictures and rule arrays are immutable editor snapshots. Weak keys let
// history and replaced content be collected without manual invalidation.
const pictureSubjects = new WeakMap<PictureLayerInput, LayerScope[]>();
const pictureRuleResults = new WeakMap<
  LayerRules,
  WeakMap<PictureLayerInput, boolean>
>();

export function pictureLayerSubject(picture: PictureLayerInput): LayerScope[] {
  const cached = pictureSubjects.get(picture);
  if (cached) return cached;
  const kind = pictureLayerKind(picture);
  const name = picture.texture || picture.name || "";
  const subject = [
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
  pictureSubjects.set(picture, subject);
  return subject;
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

export function layerPictureEnabled(
  rules: LayerRules,
  picture: PictureLayerInput,
): boolean {
  if (!rules.length) return true;
  let results = pictureRuleResults.get(rules);
  if (!results) {
    results = new WeakMap();
    pictureRuleResults.set(rules, results);
  }
  const cached = results.get(picture);
  if (cached !== undefined) return cached;
  const enabled = layerSubjectEnabled(rules, pictureLayerSubject(picture));
  results.set(picture, enabled);
  return enabled;
}

type ScopedLayer =
  | ["type", LayerKind]
  | ["distance", number]
  | ["asset", LayerKind, string]
  | ["distanceAsset", number, LayerKind, string]
  | ["mask", string, string]
  | ["distanceMask", number, string, string];

// A newer rule supersedes an older rule only if it covers its entire scope.
function layerScopeContains(parent: LayerScope, child: LayerScope): boolean {
  if (parent === child || parent === allLayersScope) return true;
  if (child === allLayersScope || child === allArtworkScope) return false;
  const scope = JSON.parse(child) as ScopedLayer;
  switch (scope[0]) {
    case "type":
      return (
        parent === allArtworkScope &&
        ["pictures", "textures", "colors"].includes(scope[1])
      );
    case "distance":
      return parent === allArtworkScope;
    case "asset":
      return parent === allArtworkScope || parent === layerTypeScope(scope[1]);
    case "distanceAsset": {
      const [, distance, kind, name] = scope;
      return (
        parent === allArtworkScope ||
        parent === layerTypeScope(kind) ||
        parent === layerDistanceScope(distance) ||
        parent === layerAssetScope(kind, name)
      );
    }
    case "mask":
      return (
        parent === allArtworkScope ||
        parent === layerTypeScope("textures") ||
        parent === layerAssetScope("textures", scope[1])
      );
    case "distanceMask": {
      const [, distance, name, mask] = scope;
      return (
        parent === allArtworkScope ||
        parent === layerTypeScope("textures") ||
        parent === layerDistanceScope(distance) ||
        parent === layerAssetScope("textures", name) ||
        parent === layerAssetScope("textures", name, distance) ||
        parent === layerMaskScope(name, mask)
      );
    }
  }
}

export function updateLayerRule(
  rules: LayerRules,
  scope: LayerScope,
  enabled: boolean,
): LayerRules {
  if (scope === allLayersScope) return enabled ? [] : [{ scope, enabled }];
  const next = [
    ...rules.filter((rule) => !layerScopeContains(scope, rule.scope)),
    { scope, enabled },
  ];
  return next.some((rule) => !rule.enabled) ? next : [];
}

export function hasLayerRestrictions(controls: LayerControls): boolean {
  return (
    controls.visibility.some((rule) => !rule.enabled) ||
    controls.selection.some((rule) => !rule.enabled)
  );
}

export function updateLayerControls(
  controls: LayerControls,
  mode: LayerControlMode,
  scope: LayerScope,
  enabled: boolean,
  isolate = false,
): LayerControls {
  const isolation = { ...controls.isolation };
  const current = isolation[mode];
  let rules: LayerRules;
  if (isolate && scope !== allLayersScope) {
    if (current?.scope === scope) {
      rules = current.previous;
      delete isolation[mode];
    } else {
      // Apply both rules atomically so selection in the target is preserved.
      rules = [
        { scope: allLayersScope, enabled: false },
        { scope, enabled: true },
      ];
      isolation[mode] = {
        scope,
        previous: current?.previous ?? controls[mode],
      };
    }
  } else {
    rules = updateLayerRule(controls[mode], scope, enabled);
    delete isolation[mode];
  }
  return {
    ...controls,
    [mode]: rules,
    isolation: Object.keys(isolation).length ? isolation : undefined,
  };
}

export function layerKindVisible(controls: LayerControls, kind: LayerKind) {
  return layerSubjectEnabled(controls.visibility, layerKindSubject(kind));
}

export function layerPictureVisible(
  controls: LayerControls,
  picture: PictureLayerInput,
) {
  return layerPictureEnabled(controls.visibility, picture);
}
