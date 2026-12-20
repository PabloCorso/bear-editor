import { isColorSpriteName } from "~/components/standard-sprites";
import type { Picture } from "./elma-types";
import type { EditorState } from "./editor-state";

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
  picture: Pick<Picture, "name" | "texture">,
): LayerKind {
  if (picture.texture) return "textures";
  return picture.name && isColorSpriteName(picture.name)
    ? "colors"
    : "pictures";
}

type PictureLayerInput = Omit<Picture, "position">;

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
  const name = picture.texture || picture.name;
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

export function updateLayerRule(
  rules: LayerRules,
  scope: LayerScope,
  enabled: boolean,
): LayerRules {
  if (scope === allLayersScope) return enabled ? [] : [{ scope, enabled }];
  const next = [
    ...rules.filter((rule) => rule.scope !== scope),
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

type LayerContent = Pick<
  EditorState,
  "polygons" | "apples" | "killers" | "flowers" | "referenceImages" | "pictures"
>;

// Re-enabling the final restricted element restores the default state, even
// when a broader rule was overridden through the other grouping.
export function layerRulesRestrictContent(
  state: LayerContent,
  rules: LayerRules,
): boolean {
  if (!rules.some((rule) => !rule.enabled)) return false;
  const restricted = (kind: LayerKind) =>
    !layerSubjectEnabled(rules, layerKindSubject(kind));
  return (
    restricted("start") ||
    (state.polygons.some((polygon) => !polygon.grass) &&
      restricted("groundVertices")) ||
    (state.polygons.some((polygon) => polygon.grass) &&
      restricted("grassVertices")) ||
    (state.apples.length > 0 && restricted("apples")) ||
    (state.killers.length > 0 && restricted("killers")) ||
    (state.flowers.length > 0 && restricted("flowers")) ||
    (state.referenceImages.length > 0 && restricted("pictures")) ||
    state.pictures.some((picture) => !layerPictureEnabled(rules, picture))
  );
}

export function updateLayerControls(
  state: LayerContent,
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
    if (enabled && !layerRulesRestrictContent(state, rules)) rules = [];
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

export function layerPictureVisible(controls: LayerControls, picture: Picture) {
  return layerPictureEnabled(controls.visibility, picture);
}
