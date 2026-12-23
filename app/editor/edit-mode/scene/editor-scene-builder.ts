import {
  emptyLayerControls,
  layerKindVisible,
  layerKindOpacity,
  layerPictureOpacity,
  layerPictureVisible,
} from "~/editor/layer-controls";
import { compareEditorDrawItems } from "~/editor/render/picture-layering";
import { getScanlineDemoSky } from "~/editor/scanline-demo";
import { buildGridOverlays } from "~/editor/grid";
import {
  DRAFT_PREVIEW_OPACITY,
  uiColors,
  uiStrokeWidths,
} from "~/editor/constants";
import type { EditorState } from "~/editor/editor-state";
import { DEFAULT_REFERENCE_IMAGE_OPACITY } from "~/editor/reference-images";
import { testStartGhostOpacity } from "~/editor/test-starts";
import { Clip, type Picture } from "~/editor/elma-types";
import type { VertexToolState } from "~/editor/edit-mode/tools/vertex-tool";
import {
  type EditorHoverableWorldItem,
  type EditorWorldDrawItem,
  type EditorWorldScene,
} from "./editor-scene";
import { DEFAULT_OBJECT_RENDER_DISTANCE } from "~/editor/render/render-constants";
import { buildRideMomentBikeSceneItem } from "~/editor/play-mode/scene/live-bike";
import type { WorldRect } from "~/editor/render/world-geometry";
import type { WorldPoint } from "~/editor/render/world-scene";
import {
  getCachedPolygonDerivedData,
  isPictureVisible,
  isPointVisible,
  isPolygonVisible,
} from "~/editor/render/world-derived-data-cache";

type ScenePolygon = {
  vertices: WorldPoint[];
  grass?: boolean;
  grassDepth?: number;
  opacity?: number;
};

const DEFAULT_DISTANCE_AND_CLIP = {
  distance: DEFAULT_OBJECT_RENDER_DISTANCE,
  clip: Clip.Unclipped,
} as const;

export function buildEditorWorldScene({
  state,
  viewportSize,
  viewportRect,
  resolvePictureDimensions,
  includeDrafts = true,
}: {
  state: EditorState;
  includeDrafts?: boolean;
  viewportSize: { width: number; height: number };
  viewportRect: WorldRect;
  resolvePictureDimensions?: (picture: {
    name?: string;
    texture?: string;
    mask?: string;
  }) => { width: number; height: number } | null;
}): EditorWorldScene {
  const scenePolygons = getScenePolygons(state, includeDrafts);
  const layers = includeDrafts ? state.layerControls : emptyLayerControls;
  const groundVisible = layerKindVisible(layers, "groundVertices");
  const grassVisible = layerKindVisible(layers, "grassVertices");

  return {
    referenceImages:
      includeDrafts && layerKindVisible(layers, "referenceImages")
        ? layerKindOpacity(layers, "referenceImages") === 1
          ? state.referenceImages
          : state.referenceImages.map((image) => ({
              ...image,
              opacity:
                (image.opacity ?? DEFAULT_REFERENCE_IMAGE_OPACITY) *
                layerKindOpacity(layers, "referenceImages"),
            }))
        : undefined,
    clearColor: "#1a1a2e",
    backgroundOverlays: buildGridOverlays(state.grid, viewportRect, state.zoom),
    ground: state.ground,
    sky: state.sky,
    animateSprites: state.animateSprites,
    visibility: {
      useGroundSkyTextures: state.levelVisibility.useGroundSkyTextures,
      useGrassTextures: state.levelVisibility.useGrassTextures,
      zoomTextures: state.levelVisibility.zoomTextures,
      showObjectAnimations: state.levelVisibility.showObjectAnimations,
      showObjects: state.levelVisibility.showObjects,
      showPictures: state.levelVisibility.showPictures,
      showTextures: state.levelVisibility.showTextures,
      showPolygons: state.levelVisibility.showPolygons,
      showGroundFill: groundVisible,
      groundOpacity: groundVisible
        ? layerKindOpacity(layers, "groundVertices")
        : 1,
      showGrassFill: grassVisible,
      showGroundBounds: state.levelVisibility.showGroundBounds && groundVisible,
      showGrassBounds: state.levelVisibility.showGrassBounds && grassVisible,
    },
    viewport: {
      width: viewportSize.width,
      height: viewportSize.height,
      center: {
        x: viewportRect.minX + viewportSize.width / (2 * state.zoom),
        y: viewportRect.minY + viewportSize.height / (2 * state.zoom),
      },
      rect: viewportRect,
      zoom: state.zoom,
    },
    skyStencilRects: getScanlineDemoSky(scenePolygons),
    polygons: scenePolygons
      .filter((polygon) => isPolygonVisible(polygon, viewportRect))
      .map((polygon) => {
        const { grassEdgeIndices } = getCachedPolygonDerivedData(polygon);
        return {
          vertices: polygon.vertices,
          isGrass: Boolean(polygon.grass),
          grassEdgeIndices,
          grassDepth: polygon.grassDepth,
          opacity: polygon.opacity,
          layerFade:
            polygon.grass && polygon.opacity === undefined
              ? layerKindOpacity(layers, "grassVertices")
              : undefined,
        };
      }),
    drawItems: getDrawItemQueue(
      state,
      viewportRect,
      resolvePictureDimensions,
      includeDrafts,
    ),
  };
}

export function getEditorHoverableItems(
  state: EditorState,
): EditorHoverableWorldItem[] {
  const hoverableItems: EditorHoverableWorldItem[] = [];
  for (const item of getDrawItemQueue(state)) {
    // Recorded test starts are bikes in the draw queue, but session artifacts
    // provide their stable selection identity and pose-aware hit area.
    if (item.type === "bike") continue;
    if (
      item.type === "start" &&
      state.testStarts.items.some((test) => test.position === item.position)
    )
      continue;
    if (item.type === "picture") {
      hoverableItems.push({
        kind: "picture",
        picture: {
          clip: item.clip,
          distance: item.distance,
          mask: item.mask ?? "",
          name: item.name ?? "",
          position: item.position,
          texture: item.texture ?? "",
        } as Picture,
      });
      continue;
    }

    hoverableItems.push({
      kind: "object",
      type: item.type === "start" ? "start" : item.objectKind,
      position: item.position,
    });
  }
  return hoverableItems;
}

function getDrawItemQueue(
  state: EditorState,
  viewportRect?: WorldRect,
  resolvePictureDimensions?: (picture: {
    name?: string;
    texture?: string;
    mask?: string;
  }) => { width: number; height: number } | null,
  includeDrafts = true,
): EditorWorldDrawItem[] {
  const layers = includeDrafts ? state.layerControls : emptyLayerControls;
  const activeTool = includeDrafts ? state.actions.getActiveTool() : undefined;
  const drafts = activeTool?.getDrafts?.() ?? {};
  const {
    showObjects,
    showPictures,
    showTextures,
    showObjectBounds,
    showPictureBounds,
    showTextureBounds,
  } = state.levelVisibility;
  const showAnyObjects = showObjects || showObjectBounds;
  const showAnyPictures =
    showPictures || showTextures || showPictureBounds || showTextureBounds;
  const idleBoundsLineWidth = uiStrokeWidths.boundsIdleScreen / state.zoom;
  const idleBoundsColor = uiColors.boundsIdle;
  const idleBoundsOpacity = 0.5;
  return [
    ...(showAnyPictures
      ? state.pictures
          .filter(
            (picture) =>
              layerPictureVisible(layers, picture) &&
              (!viewportRect ||
                isPictureVisible(
                  picture,
                  viewportRect,
                  resolvePictureDimensions,
                )),
          )
          // Draw earlier level entries last when their distances tie.
          .reverse()
          .map((picture) => ({
            type: "picture" as const,
            name: picture.name || undefined,
            texture: picture.texture || undefined,
            mask: picture.mask || undefined,
            position: picture.position,
            distance: picture.distance,
            clip: picture.clip,
            cacheKey: picture,
            layerFade: layerPictureOpacity(layers, picture),
            showBounds:
              picture.texture && picture.mask
                ? showTextureBounds
                : showPictureBounds,
            boundsLineWidth: idleBoundsLineWidth,
            boundsColor: idleBoundsColor,
            boundsOpacity:
              idleBoundsOpacity * layerPictureOpacity(layers, picture),
          }))
      : []),
    ...(drafts.pictures ?? []).map((picture) => ({
      type: "picture" as const,
      name: picture.name || undefined,
      texture: picture.texture || undefined,
      mask: picture.mask || undefined,
      position: picture.position,
      distance: picture.distance,
      clip: picture.clip,
      draft: true,
      opacity: DRAFT_PREVIEW_OPACITY,
      showBounds: drafts.showPictureBounds ?? true,
      boundsLineWidth: idleBoundsLineWidth,
      boundsColor: idleBoundsColor,
      boundsOpacity: idleBoundsOpacity,
      forceVisible: true,
    })),
    ...(showAnyObjects && layerKindVisible(layers, "killers")
      ? state.killers
          .filter(
            (killer) => !viewportRect || isPointVisible(killer, viewportRect),
          )
          .map((killer) => ({
            type: "object" as const,
            objectKind: "killer" as const,
            ...DEFAULT_DISTANCE_AND_CLIP,
            position: killer,
            layerFade: layerKindOpacity(layers, "killers"),
            showBounds: showObjectBounds,
            boundsLineWidth: idleBoundsLineWidth,
            boundsColor: idleBoundsColor,
            boundsOpacity:
              idleBoundsOpacity * layerKindOpacity(layers, "killers"),
          }))
      : []),
    ...(drafts.killers ?? []).map((killer) => ({
      type: "object" as const,
      objectKind: "killer" as const,
      ...DEFAULT_DISTANCE_AND_CLIP,
      position: killer,
      opacity: DRAFT_PREVIEW_OPACITY,
      forceVisible: true,
      showBounds: showObjectBounds,
      boundsLineWidth: idleBoundsLineWidth,
      boundsColor: idleBoundsColor,
      boundsOpacity: idleBoundsOpacity,
    })),
    ...(showAnyObjects && layerKindVisible(layers, "apples")
      ? state.apples
          .filter(
            (apple) =>
              !viewportRect || isPointVisible(apple.position, viewportRect),
          )
          .map((apple) => ({
            type: "object" as const,
            objectKind: "apple" as const,
            ...DEFAULT_DISTANCE_AND_CLIP,
            position: apple.position,
            animation: apple.animation,
            gravity: apple.gravity,
            layerFade: layerKindOpacity(layers, "apples"),
            showBounds: showObjectBounds,
            boundsLineWidth: idleBoundsLineWidth,
            boundsColor: idleBoundsColor,
            boundsOpacity:
              idleBoundsOpacity * layerKindOpacity(layers, "apples"),
          }))
      : []),
    ...(drafts.apples ?? []).map((apple) => ({
      type: "object" as const,
      objectKind: "apple" as const,
      ...DEFAULT_DISTANCE_AND_CLIP,
      position: apple.position,
      animation: apple.animation,
      gravity: apple.gravity,
      opacity: DRAFT_PREVIEW_OPACITY,
      forceVisible: true,
      showBounds: showObjectBounds,
      boundsLineWidth: idleBoundsLineWidth,
      boundsColor: idleBoundsColor,
      boundsOpacity: idleBoundsOpacity,
    })),
    ...(showAnyObjects && layerKindVisible(layers, "flowers")
      ? state.flowers
          .filter(
            (flower) => !viewportRect || isPointVisible(flower, viewportRect),
          )
          .map((flower) => ({
            type: "object" as const,
            objectKind: "flower" as const,
            ...DEFAULT_DISTANCE_AND_CLIP,
            position: flower,
            layerFade: layerKindOpacity(layers, "flowers"),
            showBounds: showObjectBounds,
            boundsLineWidth: idleBoundsLineWidth,
            boundsColor: idleBoundsColor,
            boundsOpacity:
              idleBoundsOpacity * layerKindOpacity(layers, "flowers"),
          }))
      : []),
    ...(drafts.flowers ?? []).map((flower) => ({
      type: "object" as const,
      objectKind: "flower" as const,
      ...DEFAULT_DISTANCE_AND_CLIP,
      position: flower,
      opacity: DRAFT_PREVIEW_OPACITY,
      forceVisible: true,
      showBounds: showObjectBounds,
      boundsLineWidth: idleBoundsLineWidth,
      boundsColor: idleBoundsColor,
      boundsOpacity: idleBoundsOpacity,
    })),
    ...(showAnyObjects &&
    (drafts.start || layerKindVisible(layers, "start")) &&
    (!viewportRect || isPointVisible(drafts.start ?? state.start, viewportRect))
      ? [
          {
            type: "start" as const,
            ...DEFAULT_DISTANCE_AND_CLIP,
            position: drafts.start ?? state.start,
            opacity: drafts.start
              ? DRAFT_PREVIEW_OPACITY
              : state.testStarts.activeId
                ? testStartGhostOpacity.editor
                : 1,
            layerFade: drafts.start ? 1 : layerKindOpacity(layers, "start"),
            color: state.testStarts.levelColor,
            forceVisible: !!drafts.start,
            showBounds: showObjectBounds,
            boundsLineWidth: idleBoundsLineWidth,
            boundsColor: idleBoundsColor,
            boundsOpacity:
              idleBoundsOpacity *
              (drafts.start ? 1 : layerKindOpacity(layers, "start")),
          },
        ]
      : []),
    ...(showAnyObjects && layerKindVisible(layers, "start")
      ? state.testStarts.items.map((item) => {
          const appearance = {
            color: item.color,
            opacity:
              item.id === state.testStarts.activeId
                ? 1
                : testStartGhostOpacity.editor,
            layerFade: layerKindOpacity(layers, "start"),
            showBounds: showObjectBounds,
            boundsLineWidth: idleBoundsLineWidth,
            boundsColor: idleBoundsColor,
            boundsOpacity:
              idleBoundsOpacity * layerKindOpacity(layers, "start"),
          };
          return item.ride
            ? {
                ...buildRideMomentBikeSceneItem(item.ride),
                ...appearance,
              }
            : {
                type: "start" as const,
                ...DEFAULT_DISTANCE_AND_CLIP,
                position: item.position,
                ...appearance,
              };
        })
      : []),
  ].sort(compareEditorDrawItems);
}

function getScenePolygons(
  state: EditorState,
  includeDrafts: boolean,
): ScenePolygon[] {
  if (!includeDrafts) return state.polygons;
  const activeTool = state.actions.getActiveTool();
  const drafts = activeTool?.getDrafts?.();
  if (drafts?.replacementPolygons) return drafts.replacementPolygons;
  const draftPolygons: ScenePolygon[] =
    drafts?.polygons?.map((polygon) => ({
      ...polygon,
      opacity: drafts.polygonOpacity,
    })) || [];
  const vertexToolState = state.actions.getToolState<VertexToolState>("vertex");
  const scenePolygons: ScenePolygon[] = vertexToolState?.editingPolygon
    ? state.polygons.filter(
        (polygon) => polygon !== vertexToolState.editingPolygon,
      )
    : state.polygons;
  return [
    ...scenePolygons.filter(
      (polygon) =>
        !drafts?.hiddenPolygons?.some((hidden) => hidden === polygon),
    ),
    ...draftPolygons,
  ];
}
