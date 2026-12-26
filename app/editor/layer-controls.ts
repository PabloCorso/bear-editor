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

/** Layers are derived from the current content, so an empty scope loses its rules. */
export function pruneEmptyLayerRules(state: EditorState): LayerControls {
  const controls = state.layerControls;
  if (!hasLayerRestrictions(controls) && !controls.isolation) return controls;
  // Only look for scopes referenced by current or saved rules. Most locks
  // can be resolved without scanning the whole level on each geometry update.
  const missing = new Set<LayerScope>();
  for (const mode of ["visibility", "selection"] as const) {
    for (const rule of controls[mode]) missing.add(rule.scope);
    const isolated = controls.isolation?.[mode];
    if (isolated) {
      missing.add(isolated.scope);
      missing.add(isolated.parent);
      for (const rule of isolated.previous) missing.add(rule.scope);
    }
  }
  const addSubject = (subject: LayerScope[]) => {
    for (const scope of subject) missing.delete(scope);
  };
  const counts: Partial<Record<LayerKind, boolean>> = {
    groundVertices: state.polygons.some((polygon) => !polygon.grass),
    grassVertices: state.polygons.some((polygon) => polygon.grass),
    apples: Boolean(state.apples.length),
    killers: Boolean(state.killers.length),
    flowers: Boolean(state.flowers.length),
    start: true,
    referenceImages: Boolean(state.referenceImages.length),
  };
  for (const kind of [
    ...polygonKinds,
    ...objectKinds,
    "referenceImages" as const,
  ]) {
    if (counts[kind]) addSubject(layerKindSubject(kind));
  }
  if (!missing.size) return controls;
  for (const picture of state.pictures) {
    addSubject(pictureLayerSubject(picture));
    if (!missing.size) return controls;
  }
  const prune = (rules: LayerRules): LayerRules => {
    if (rules.every((rule) => !missing.has(rule.scope))) return rules;
    const remaining = rules.filter((rule) => !missing.has(rule.scope));
    return remaining.some((rule) => !rule.enabled) ? remaining : [];
  };
  let next = controls;
  for (const mode of ["visibility", "selection"] as const) {
    const isolated = controls.isolation?.[mode];
    const expired =
      isolated && (missing.has(isolated.scope) || missing.has(isolated.parent));
    const rules = prune(expired ? isolated.previous : controls[mode]);
    const previous = isolated && prune(isolated.previous);
    if (
      rules !== controls[mode] ||
      expired ||
      (isolated && previous !== isolated.previous)
    ) {
      const isolation = { ...next.isolation };
      if (expired) delete isolation[mode];
      else if (isolated && previous)
        isolation[mode] = { ...isolated, previous };
      next = {
        ...next,
        [mode]: rules,
        isolation: Object.keys(isolation).length ? isolation : undefined,
      };
    }
  }
  return next;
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
