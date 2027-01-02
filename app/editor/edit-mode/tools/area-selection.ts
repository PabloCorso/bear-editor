import {
  findSessionArtifact,
  getSessionArtifacts,
} from "~/editor/session-artifacts";
import type { Picture, Polygon, Position } from "~/editor/elma-types";
import type { EditorState } from "~/editor/editor-state";
import type { PictureSelectionMode } from "~/editor/editor-preference-types";
import {
  circleIntersectsLasso,
  isPointInLasso,
  rectIntersectsLasso,
} from "~/editor/helpers/lasso-selection";
import {
  getSelectionBounds,
  isPointInRect,
} from "~/editor/helpers/selection-helpers";
import {
  isPointStrictlyInPolygon,
  isPolygonWithinPolygon,
} from "~/editor/helpers/polygon-helpers";
import { getKuskiSelectionCircles } from "~/editor/kuski-geometry";
import { getObjectBoundsRadius } from "~/editor/render/object-assets";
import { rectsIntersect, type WorldRect } from "~/editor/render/world-geometry";

import type { SelectToolState } from "./select-tool";
import { SelectionVisibility } from "./selection-visibility";

export type PictureDimensionsResolver = (picture: {
  name?: string;
  texture?: string;
  mask?: string;
}) => { width: number; height: number } | null;

type AreaSelectionOptions = {
  state: EditorState;
  start: Position;
  end: Position;
  lassoPath: Position[] | null;
  pictureDimensions: PictureDimensionsResolver;
  pictureSelectable: (picture: Picture) => boolean;
};

export function findAreaSelection({
  state,
  start,
  end,
  lassoPath,
  pictureDimensions,
  pictureSelectable,
}: AreaSelectionOptions): Pick<
  SelectToolState,
  "selectedVertices" | "selectedObjects" | "selectedPictures"
> {
  const bounds = getSelectionBounds(start, end);
  const selectedVertices: Array<{ polygon: Polygon; vertex: Position }> = [];
  const selectedObjects: Position[] = [];
  const selectedPictures: Position[] = [];

  const visibility = new SelectionVisibility(state);
  for (const polygon of visibility.selectablePolygons()) {
    for (const vertex of polygon.vertices) {
      if (
        lassoPath
          ? isPointInLasso(vertex, lassoPath)
          : isPointInRect(vertex, bounds)
      ) {
        selectedVertices.push({ polygon, vertex });
      }
    }
  }

  for (const obj of visibility.selectableLevelObjects()) {
    if (
      lassoPath
        ? objectIntersectsLasso(state, obj, lassoPath)
        : objectIntersectsRect(state, obj, bounds)
    ) {
      selectedObjects.push(obj);
    }
  }

  for (const artifact of getSessionArtifacts(state)) {
    if (!visibility.artifactSelectable(artifact)) continue;
    if (
      artifact.intersectsRect?.(bounds) ??
      objectIntersectsRect(state, artifact.position, bounds)
    ) {
      selectedObjects.push(artifact.position);
    }
  }

  for (const picture of state.pictures.filter(pictureSelectable)) {
    if (
      pictureIntersectsArea(
        picture,
        bounds,
        lassoPath,
        pictureDimensions,
        state.pictureSelectionMode,
      )
    ) {
      selectedPictures.push(picture.position);
    }
  }

  return { selectedVertices, selectedObjects, selectedPictures };
}

/** Select the actual level elements belonging to a polygon, not their visual bounds. */
export function findPolygonContentsSelection(
  state: EditorState,
  polygon: Polygon,
): Pick<
  SelectToolState,
  "selectedVertices" | "selectedObjects" | "selectedPictures"
> {
  const visibility = new SelectionVisibility(state);
  const boundary = polygon.vertices;
  const contains = (point: Position) =>
    isPointStrictlyInPolygon(point, boundary);

  return {
    selectedVertices: visibility
      .selectablePolygons()
      .filter(
        (candidate) =>
          candidate === polygon ||
          isPolygonWithinPolygon(candidate.vertices, boundary),
      )
      .flatMap((candidate) =>
        candidate.vertices.map((vertex) => ({ polygon: candidate, vertex })),
      ),
    selectedObjects: visibility.selectableLevelObjects().filter(contains),
    selectedPictures: state.pictures
      .filter(
        (picture) =>
          visibility.pictureSelectable(picture) && contains(picture.position),
      )
      .map((picture) => picture.position),
  };
}

function objectIntersectsLasso(
  state: EditorState,
  object: Position,
  path: Position[],
): boolean {
  if (object === state.start || findSessionArtifact(state, object)) {
    return getObjectSelectionCircles(state, object).some((circle) =>
      circleIntersectsLasso(circle, circle.radius, path),
    );
  }
  return circleIntersectsLasso(object, getObjectBoundsRadius(), path);
}

function objectIntersectsRect(
  state: EditorState,
  object: Position,
  bounds: WorldRect,
): boolean {
  const artifact = findSessionArtifact(state, object);
  if (artifact?.intersectsRect) return artifact.intersectsRect(bounds);
  if (object === state.start || artifact) {
    return getObjectSelectionCircles(state, object).some((circle) =>
      circleIntersectsRect(circle, circle.radius, bounds),
    );
  }
  return circleIntersectsRect(object, getObjectBoundsRadius(), bounds);
}

function getObjectSelectionCircles(state: EditorState, position: Position) {
  return (
    findSessionArtifact(state, position)?.selectionCircles ??
    getKuskiSelectionCircles({ start: position })
  );
}

function pictureIntersectsArea(
  picture: Picture,
  bounds: WorldRect,
  lassoPath: Position[] | null,
  resolveDimensions: PictureDimensionsResolver,
  mode: PictureSelectionMode,
): boolean {
  const includesAnchor = () =>
    lassoPath
      ? isPointInLasso(picture.position, lassoPath)
      : isPointInRect(picture.position, bounds);
  if (mode === "anchor") return includesAnchor();

  const dimensions = resolveDimensions({
    name: picture.name || undefined,
    texture: picture.texture || undefined,
    mask: picture.mask || undefined,
  });
  if (!dimensions) return includesAnchor();

  const minX = picture.position.x;
  const minY = picture.position.y;
  const maxX = minX + dimensions.width;
  const maxY = minY + dimensions.height;
  const intersects = (rect: WorldRect) =>
    lassoPath
      ? rectIntersectsLasso(rect, lassoPath)
      : rectsIntersect(rect, bounds);
  if (mode === "border") {
    // Treat each edge as a zero-width or zero-height rectangle so a marquee
    // or lasso entirely within the picture does not select it.
    return [
      { minX, minY, maxX, maxY: minY },
      { minX, minY: maxY, maxX, maxY },
      { minX, minY, maxX: minX, maxY },
      { minX: maxX, minY, maxX, maxY },
    ].some(intersects);
  }
  return intersects({ minX, minY, maxX, maxY });
}

function circleIntersectsRect(
  center: Position,
  radius: number,
  rect: WorldRect,
): boolean {
  const closestX = Math.max(rect.minX, Math.min(center.x, rect.maxX));
  const closestY = Math.max(rect.minY, Math.min(center.y, rect.maxY));
  const dx = center.x - closestX;
  const dy = center.y - closestY;
  return dx * dx + dy * dy <= radius * radius;
}
