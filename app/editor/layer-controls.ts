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
  | "colors"
  | "referenceImages";

export type LayerScope = string;
export type LayerRule = { scope: LayerScope; enabled: boolean };
export type LayerRules = readonly LayerRule[];
export type LayerControlMode = "visibility" | "selection";
type LayerIsolation = {
  scope: LayerScope;
  parent: LayerScope;
  previous: LayerRules;
};
export type LayerControls = Record<LayerControlMode, LayerRules> & {
  isolation?: Partial<Record<LayerControlMode, LayerIsolation>>;
  fadeLockedLayers?: boolean;
};

export const emptyLayerControls: LayerControls = {
  visibility: [],
  selection: [],
};

export const allLayersScope = "all";
export const allArtworkScope = "artwork";
export const allPolygonsScope = "polygons";
export const allObjectsScope = "objects";
const artworkKinds: LayerKind[] = ["pictures", "textures", "colors"];
const polygonKinds: LayerKind[] = ["groundVertices", "grassVertices"];
const objectKinds: LayerKind[] = ["apples", "killers", "flowers", "start"];
export const layerTypeScope = (kind: LayerKind) =>
  JSON.stringify(["type", kind]);
export const layerDistanceScope = (distance: number) =>
  JSON.stringify(["distance", distance]);
export const layerDistanceTypeScope = (distance: number, kind: LayerKind) =>
  JSON.stringify(["distanceType", distance, kind]);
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
  return [
    allLayersScope,
    ...(polygonKinds.includes(kind) ? [allPolygonsScope] : []),
    ...(objectKinds.includes(kind) ? [allObjectsScope] : []),
    ...(artworkKinds.includes(kind) ? [allArtworkScope] : []),
    layerTypeScope(kind),
  ];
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
    layerDistanceScope(picture.distance),
    layerDistanceTypeScope(picture.distance, kind),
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
  | ["distanceType", number, LayerKind]
  | ["asset", LayerKind, string]
  | ["distanceAsset", number, LayerKind, string]
  | ["mask", string, string]
  | ["distanceMask", number, string, string];

/** Keep a restricted scope reachable even after its last element is removed. */
export function layerRuleSubject(scope: LayerScope): LayerScope[] {
  if (scope === allLayersScope) return [allLayersScope];
  if ([allArtworkScope, allPolygonsScope, allObjectsScope].includes(scope))
    return [allLayersScope, scope];
  const parsed = JSON.parse(scope) as ScopedLayer;
  switch (parsed[0]) {
    case "type":
      return layerKindSubject(parsed[1]);
    case "distance":
      return [allLayersScope, allArtworkScope, scope];
    case "distanceType":
      return [
        ...layerKindSubject(parsed[2]),
        layerDistanceScope(parsed[1]),
        scope,
      ];
    case "asset":
      return [...layerKindSubject(parsed[1]), scope];
    case "distanceAsset":
      return [
        ...layerKindSubject(parsed[2]),
        layerDistanceScope(parsed[1]),
        layerDistanceTypeScope(parsed[1], parsed[2]),
        layerAssetScope(parsed[2], parsed[3]),
        scope,
      ];
    case "mask":
      return [
        ...layerKindSubject("textures"),
        layerAssetScope("textures", parsed[1]),
        scope,
      ];
    case "distanceMask":
      return [
        ...layerKindSubject("textures"),
        layerDistanceScope(parsed[1]),
        layerDistanceTypeScope(parsed[1], "textures"),
        layerAssetScope("textures", parsed[2]),
        layerAssetScope("textures", parsed[2], parsed[1]),
        layerMaskScope(parsed[2], parsed[3]),
        scope,
      ];
  }
}

export function retainedLayerSubjects(
  controls: LayerControls,
  subjects: readonly LayerScope[][],
): LayerScope[][] {
  const restrictions = [...controls.visibility, ...controls.selection].filter(
    (rule) => !rule.enabled,
  );
  const scopes = new Set(restrictions.map((rule) => rule.scope));
  scopes.delete(allLayersScope);
  scopes.delete(allArtworkScope);
  scopes.delete(allPolygonsScope);
  scopes.delete(allObjectsScope);
  return [...scopes]
    .filter((scope) => !subjects.some((subject) => subject.includes(scope)))
    .map(layerRuleSubject);
}

export function retainedLayerDistances(
  subjects: readonly LayerScope[][],
): number[] {
  const distances = new Set<number>();
  for (const subject of subjects) {
    for (const scope of subject) {
      if (
        [
          allLayersScope,
          allArtworkScope,
          allPolygonsScope,
          allObjectsScope,
        ].includes(scope)
      )
        continue;
      const parsed = JSON.parse(scope) as ScopedLayer;
      if (parsed[0] === "distance") distances.add(parsed[1]);
    }
  }
  return [...distances];
}

// A newer rule supersedes an older rule only if it covers its entire scope.
function layerScopeContains(parent: LayerScope, child: LayerScope): boolean {
  if (parent === child || parent === allLayersScope) return true;
  if (
    [
      allLayersScope,
      allArtworkScope,
      allPolygonsScope,
      allObjectsScope,
    ].includes(child)
  )
    return false;
  const scope = JSON.parse(child) as ScopedLayer;
  switch (scope[0]) {
    case "type":
      return (
        (parent === allArtworkScope && artworkKinds.includes(scope[1])) ||
        (parent === allPolygonsScope && polygonKinds.includes(scope[1])) ||
        (parent === allObjectsScope && objectKinds.includes(scope[1]))
      );
    case "distance":
      return parent === allArtworkScope;
    case "distanceType":
      return (
        parent === allArtworkScope ||
        parent === layerTypeScope(scope[2]) ||
        parent === layerDistanceScope(scope[1])
      );
    case "asset":
      return parent === allArtworkScope || parent === layerTypeScope(scope[1]);
    case "distanceAsset": {
      const [, distance, kind, name] = scope;
      return (
        parent === allArtworkScope ||
        parent === layerTypeScope(kind) ||
        parent === layerDistanceScope(distance) ||
        parent === layerDistanceTypeScope(distance, kind) ||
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
        parent === layerDistanceTypeScope(distance, "textures") ||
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
  parent = allLayersScope,
): LayerControls {
  const isolation = { ...controls.isolation };
  const current = isolation[mode];
  let rules: LayerRules;
  if (isolate && scope !== allLayersScope) {
    if (current?.scope === scope && current.parent === parent) {
      rules = current.previous;
      delete isolation[mode];
    } else {
      // Apply both rules atomically so selection in the target is preserved.
      const previous = current?.previous ?? controls[mode];
      rules = updateLayerRule(
        updateLayerRule(previous, parent, false),
        scope,
        true,
      );
      isolation[mode] = {
        scope,
        parent,
        previous: current?.previous ?? controls[mode],
      };
    }
  } else {
    rules = updateLayerRule(controls[mode], scope, enabled);
    // Independent top-level changes survive restoration of a scoped isolation.
    const rootGroup = (value: LayerScope) =>
      [
        allArtworkScope,
        allPolygonsScope,
        allObjectsScope,
        layerTypeScope("referenceImages"),
      ].find((group) => layerScopeContains(group, value));
    const isolatedGroup = current && rootGroup(current.parent);
    const changedGroup = rootGroup(scope);
    if (
      current &&
      isolatedGroup &&
      changedGroup &&
      isolatedGroup !== changedGroup
    ) {
      isolation[mode] = {
        ...current,
        previous: updateLayerRule(current.previous, scope, enabled),
      };
    } else {
      delete isolation[mode];
    }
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

export const LOCKED_LAYER_OPACITY = 0.3;
export function layerKindOpacity(controls: LayerControls, kind: LayerKind) {
  return controls.fadeLockedLayers &&
    !layerSubjectEnabled(controls.selection, layerKindSubject(kind))
    ? LOCKED_LAYER_OPACITY
    : 1;
}
export function layerPictureOpacity(
  controls: LayerControls,
  picture: PictureLayerInput,
) {
  return controls.fadeLockedLayers &&
    !layerPictureEnabled(controls.selection, picture)
    ? LOCKED_LAYER_OPACITY
    : 1;
}
