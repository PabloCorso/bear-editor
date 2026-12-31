import type { Position } from "~/editor/elma-types";
import {
  getResizeTransform,
  getSkewTransform,
  getTransformCenter,
  rotateTransformPoint,
  transformControls,
  type TransformFrameCorners,
  type TransformHandle,
} from "~/editor/helpers/selection-transform";
import type { WorldRect } from "~/editor/render/world-geometry";

import type { EditorState } from "~/editor/editor-state";
import { findSessionArtifact } from "~/editor/session-artifacts";
import type { PictureDimensionsResolver } from "./area-selection";
import type { SelectionMutations } from "./selection-mutations";
import type { SelectToolState } from "./select-tool";

export type TransformFrame = {
  bounds: WorldRect;
  angle: number;
  corners?: TransformFrameCorners;
};

export function getFrameCorners(frame: TransformFrame): TransformFrameCorners {
  if (frame.corners) return frame.corners;
  const { minX, minY, maxX, maxY } = frame.bounds;
  const center = getTransformCenter(frame.bounds);
  return [
    { x: minX, y: minY },
    { x: maxX, y: minY },
    { x: maxX, y: maxY },
    { x: minX, y: maxY },
  ].map((point) =>
    rotateTransformPoint(point, center, frame.angle),
  ) as TransformFrameCorners;
}

export type ArtifactTransform = {
  start: number;
  length: number;
  apply: (points: Position[]) => void;
  restore?: () => void;
};

type TransformSessionOptions = {
  frame: TransformFrame;
  handle: TransformHandle | "rotate" | "move";
  points: Position[];
  artifacts: ArtifactTransform[];
  selection: SelectToolState;
};

type UpdateOptions = {
  startPosition: Position;
  constrain: boolean;
  snapTranslation: (anchor: Position, delta: Position) => Position;
};

export function getTransformGeometry(
  state: EditorState,
  selection: SelectToolState,
  pictureDimensionsResolver: PictureDimensionsResolver,
): { points: Position[]; artifacts: ArtifactTransform[] } {
  const points = [
    ...selection.selectedVertices.map(({ vertex }) => vertex),
    ...selection.selectedObjects,
    ...selection.selectedPictures.map((position) => {
      const picture = state.pictures.find(
        (entry) => entry.position === position,
      );
      const size = picture && pictureDimensionsResolver(picture);
      return size
        ? { x: position.x + size.width / 2, y: position.y + size.height / 2 }
        : position;
    }),
  ];
  const artifacts: ArtifactTransform[] = [];
  for (const object of selection.selectedObjects) {
    const artifact = findSessionArtifact(state, object);
    if (!artifact?.transformPoints?.length || !artifact.transform) continue;
    const start = points.length;
    points.push(...artifact.transformPoints);
    artifacts.push({
      start,
      length: artifact.transformPoints.length,
      apply: artifact.transform,
      restore: artifact.restoreTransform,
    });
  }
  return { points, artifacts };
}

export class TransformSession {
  readonly frame: TransformFrame;
  readonly handle: TransformHandle | "rotate" | "move";
  readonly points: Position[];
  readonly artifacts: ArtifactTransform[];
  readonly selection: SelectToolState;
  previewFrame: TransformFrame;
  private map: (point: Position) => Position = (point) => point;

  constructor(options: TransformSessionOptions) {
    this.frame = options.frame;
    this.previewFrame = options.frame;
    this.handle = options.handle;
    this.points = options.points;
    this.artifacts = options.artifacts;
    this.selection = options.selection;
  }

  update(worldPosition: Position, options: UpdateOptions): void {
    if (
      this.handle !== "move" &&
      worldPosition.x === options.startPosition.x &&
      worldPosition.y === options.startPosition.y
    ) {
      this.map = (point) => point;
      this.previewFrame = this.frame;
      return;
    }
    const center = getTransformCenter(this.frame.bounds);
    let angle = this.frame.angle;
    if (this.handle === "move") {
      const delta = {
        x: worldPosition.x - options.startPosition.x,
        y: worldPosition.y - options.startPosition.y,
      };
      const anchor = this.points[0];
      const translation = anchor
        ? options.snapTranslation(anchor, delta)
        : delta;
      this.map = (point) => ({
        x: point.x + translation.x,
        y: point.y + translation.y,
      });
    } else if (this.selection.skewMode && typeof this.handle === "object") {
      this.map = getSkewTransform(getFrameCorners(this.frame), this.handle, {
        x: worldPosition.x - options.startPosition.x,
        y: worldPosition.y - options.startPosition.y,
      });
    } else if (this.handle === "rotate") {
      let delta =
        Math.atan2(worldPosition.y - center.y, worldPosition.x - center.x) -
        Math.atan2(
          options.startPosition.y - center.y,
          options.startPosition.x - center.x,
        );
      if (options.constrain) {
        delta =
          Math.round(delta / transformControls.rotationSnap) *
          transformControls.rotationSnap;
      }
      if (delta === 0) {
        this.map = (point) => point;
        this.previewFrame = this.frame;
        return;
      }
      angle += delta;
      this.map = (point) => rotateTransformPoint(point, center, delta);
    } else {
      const local = rotateTransformPoint(worldPosition, center, -angle);
      const start = rotateTransformPoint(options.startPosition, center, -angle);
      const resize = getResizeTransform(
        this.frame.bounds,
        this.handle,
        { x: local.x - start.x, y: local.y - start.y },
        !options.constrain,
      );
      this.map = (point) =>
        rotateTransformPoint(
          resize(rotateTransformPoint(point, center, -angle)),
          center,
          angle,
        );
    }
    this.previewFrame = this.createPreviewFrame(center, angle);
  }

  getPositions(): Position[] {
    return this.points.map(this.map);
  }

  apply(mutations: SelectionMutations, positions = this.getPositions()): void {
    const vertices = this.selection.selectedVertices.length;
    const objects = this.selection.selectedObjects.length;
    if (vertices) mutations.moveVertices(positions.slice(0, vertices));
    if (objects)
      mutations.moveObjects(positions.slice(vertices, vertices + objects));
    const pictures = this.selection.selectedPictures.length;
    if (pictures) {
      mutations.movePictures(
        positions
          .slice(vertices + objects, vertices + objects + pictures)
          .map((point, index) => {
            // Picture anchors stay offset from their transformed visual centres.
            const origin = this.selection.selectedPictures[index];
            const center = this.points[vertices + objects + index];
            return {
              x: origin.x + (point.x - center.x),
              y: origin.y + (point.y - center.y),
            };
          }),
      );
    }
    for (const artifact of this.artifacts) {
      artifact.apply(
        positions.slice(artifact.start, artifact.start + artifact.length),
      );
    }
  }

  private createPreviewFrame(center: Position, angle: number): TransformFrame {
    if (this.selection.skewMode) {
      return {
        ...this.frame,
        corners: getFrameCorners(this.frame).map(
          this.map,
        ) as TransformFrameCorners,
      };
    }
    const bounds = this.frame.bounds;
    const toWorld = (point: Position) =>
      rotateTransformPoint(point, center, this.frame.angle);
    const left = this.map(toWorld({ x: bounds.minX, y: center.y }));
    const right = this.map(toWorld({ x: bounds.maxX, y: center.y }));
    const top = this.map(toWorld({ x: center.x, y: bounds.minY }));
    const bottom = this.map(toWorld({ x: center.x, y: bounds.maxY }));
    const nextCenter = this.map(center);
    const halfWidth = Math.hypot(right.x - left.x, right.y - left.y) / 2;
    const halfHeight = Math.hypot(bottom.x - top.x, bottom.y - top.y) / 2;
    return {
      angle,
      bounds: {
        minX: nextCenter.x - halfWidth,
        maxX: nextCenter.x + halfWidth,
        minY: nextCenter.y - halfHeight,
        maxY: nextCenter.y + halfHeight,
      },
    };
  }
}
