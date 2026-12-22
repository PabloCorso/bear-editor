import {
  type LayerKind,
  layerKindSubject,
  layerSubjectEnabled,
  pictureLayerKind,
  pictureLayerSubject,
  type LayerScope,
  layerPictureEnabled,
} from "~/editor/layer-controls";
import { rebindSelectedVertices } from "./selection-identity";
import {
  findSessionArtifact,
  getSessionArtifacts,
  type SessionArtifact,
} from "~/editor/session-artifacts";
import type { Picture, Polygon, Position } from "~/editor/elma-types";
import type { EditorState } from "~/editor/editor-state";

import type { SelectToolState } from "./select-tool";

export type SelectSelectionKind =
  | LayerKind
  | "sessionArtifacts"
  | "referenceImages";

function artifactKind(artifact: SessionArtifact): SelectSelectionKind {
  return artifact.kind === "referenceImage"
    ? "referenceImages"
    : "sessionArtifacts";
}

export type SelectionSnapshot = Pick<
  SelectToolState,
  "selectedVertices" | "selectedObjects" | "selectedPictures"
>;

export class SelectionVisibility {
  constructor(private readonly state: EditorState) {}

  kindEnabled(kind: SelectSelectionKind): boolean {
    const subject = layerKindSubject(
      kind === "sessionArtifacts" ? "start" : kind,
    );
    return (
      layerSubjectEnabled(this.state.layerControls.visibility, subject) &&
      layerSubjectEnabled(this.state.layerControls.selection, subject)
    );
  }

  polygonSelectable(polygon: Polygon): boolean {
    return (
      this.polygonsSelectable() &&
      this.kindEnabled(polygon.grass ? "grassVertices" : "groundVertices")
    );
  }

  selectablePolygons(): Polygon[] {
    if (!this.polygonsSelectable()) return [];
    if (this.kindEnabled("groundVertices") && this.kindEnabled("grassVertices"))
      return this.state.polygons;
    return this.state.polygons.filter((polygon) =>
      this.polygonSelectable(polygon),
    );
  }

  artifactSelectable(artifact: SessionArtifact): boolean {
    return this.kindEnabled(artifactKind(artifact));
  }

  objectSelectable(object: Position): boolean {
    const artifact = findSessionArtifact(this.state, object);
    if (artifact) return this.artifactSelectable(artifact);
    if (!this.objectsSelectable()) return false;
    const kind = this.objectKind(object);
    return kind !== undefined && this.kindEnabled(kind);
  }

  private objectKind(object: Position): SelectSelectionKind | undefined {
    if (object === this.state.start) return "start";
    if (this.state.apples.some((apple) => apple.position === object))
      return "apples";
    if (this.state.killers.includes(object)) return "killers";
    if (this.state.flowers.includes(object)) return "flowers";
    return undefined;
  }

  selectableLevelObjects(): Position[] {
    if (!this.objectsSelectable()) return [];
    return [
      ...(this.kindEnabled("apples")
        ? this.state.apples.map((apple) => apple.position)
        : []),
      ...(this.kindEnabled("killers") ? this.state.killers : []),
      ...(this.kindEnabled("flowers") ? this.state.flowers : []),
      ...(this.kindEnabled("start") ? [this.state.start] : []),
    ];
  }

  polygonsSelectable(): boolean {
    const {
      showPolygons,
      showGroundBounds,
      showGrassBounds,
      showPolygonHandles,
    } = this.state.levelVisibility;
    return (
      (showPolygons ||
        showGroundBounds ||
        showGrassBounds ||
        showPolygonHandles) &&
      (this.kindEnabled("groundVertices") || this.kindEnabled("grassVertices"))
    );
  }

  objectsSelectable(): boolean {
    const { showObjects, showObjectBounds } = this.state.levelVisibility;
    return (
      (showObjects || showObjectBounds) &&
      (this.kindEnabled("apples") ||
        this.kindEnabled("killers") ||
        this.kindEnabled("flowers") ||
        this.kindEnabled("start"))
    );
  }

  pictureSelectable(picture: Omit<Picture, "position">): boolean {
    if (
      !layerPictureEnabled(this.state.layerControls.visibility, picture) ||
      !layerPictureEnabled(this.state.layerControls.selection, picture)
    )
      return false;
    const { showPictureBounds, showTextureBounds, showPictures, showTextures } =
      this.state.levelVisibility;
    const hasTexture = Boolean(picture.texture && picture.mask);
    return hasTexture
      ? showTextures || showTextureBounds
      : showPictures || showPictureBounds;
  }

  objectPresent(object: Position): boolean {
    return (
      Boolean(findSessionArtifact(this.state, object)) ||
      this.state.start === object ||
      this.state.killers.includes(object) ||
      this.state.flowers.includes(object) ||
      this.state.apples.some((apple) => apple.position === object)
    );
  }

  hasLevelObjects(): boolean {
    return Boolean(
      this.state.apples.length ||
      this.state.killers.length ||
      this.state.flowers.length ||
      this.state.start,
    );
  }

  filterKinds(
    kinds: ReadonlySet<SelectSelectionKind>,
    source: SelectionSnapshot,
  ): SelectionSnapshot | null {
    const selectedVertices = source.selectedVertices.filter(({ polygon }) =>
      kinds.has(polygon.grass ? "grassVertices" : "groundVertices"),
    );
    const selectedObjects = source.selectedObjects.filter((object) => {
      const artifact = findSessionArtifact(this.state, object);
      const kind = artifact ? artifactKind(artifact) : this.objectKind(object);
      return kind !== undefined && kinds.has(kind);
    });
    const selectedPictures = source.selectedPictures.filter((position) => {
      if (
        !kinds.has("pictures") &&
        !kinds.has("colors") &&
        !kinds.has("textures")
      )
        return false;
      const picture = this.state.pictures.find(
        (entry) => entry.position === position,
      );
      return picture !== undefined && kinds.has(pictureLayerKind(picture));
    });
    return selectedVertices.length ||
      selectedObjects.length ||
      selectedPictures.length
      ? { selectedVertices, selectedObjects, selectedPictures }
      : null;
  }

  selectAll(pictureFilter: (picture: Picture) => boolean): SelectionSnapshot {
    return {
      selectedVertices: this.selectablePolygons().flatMap((polygon) =>
        polygon.vertices.map((vertex) => ({ polygon, vertex })),
      ),
      selectedObjects: [
        ...this.selectableLevelObjects(),
        ...getSessionArtifacts(this.state)
          .filter((artifact) => this.artifactSelectable(artifact))
          .map((item) => item.position),
      ],
      selectedPictures: this.state.pictures
        .filter(
          (picture) =>
            this.pictureSelectable(picture) && pictureFilter(picture),
        )
        .map((picture) => picture.position),
    };
  }

  selectLayer(scope: LayerScope): SelectionSnapshot {
    const selection = this.selectAll((picture) =>
      pictureLayerSubject(picture).includes(scope),
    );
    return {
      ...selection,
      selectedVertices: selection.selectedVertices.filter(({ polygon }) =>
        layerKindSubject(
          polygon.grass ? "grassVertices" : "groundVertices",
        ).includes(scope),
      ),
      selectedObjects: selection.selectedObjects.filter((object) => {
        const artifact = findSessionArtifact(this.state, object);
        const kind = artifact
          ? artifactKind(artifact)
          : this.objectKind(object);
        return (
          kind !== undefined &&
          layerKindSubject(
            kind === "sessionArtifacts" ? "start" : kind,
          ).includes(scope)
        );
      }),
    };
  }

  reconcile(selection: SelectionSnapshot): SelectionSnapshot | null {
    const selectedVertices = this.polygonsSelectable()
      ? rebindSelectedVertices(
          this.state.polygons,
          selection.selectedVertices,
        ).filter(({ polygon }) => this.polygonSelectable(polygon))
      : [];
    const selectedObjects = selection.selectedObjects
      .map((object) => this.reconcileObject(object))
      .filter((object): object is Position => object !== null);
    const selectedPictures = selection.selectedPictures
      .map((position) => {
        const picture = this.state.pictures.find(
          (entry) => entry.position === position,
        );
        return picture && this.pictureSelectable(picture)
          ? picture.position
          : null;
      })
      .filter((position): position is Position => position !== null);
    const result = { selectedVertices, selectedObjects, selectedPictures };
    return selectionChanged(selection, result) ? result : null;
  }

  private reconcileObject(object: Position): Position | null {
    const artifact = findSessionArtifact(this.state, object);
    if (artifact)
      return this.artifactSelectable(artifact) ? artifact.position : null;
    return this.objectSelectable(object) ? object : null;
  }
}

function selectionChanged(
  before: SelectionSnapshot,
  after: SelectionSnapshot,
): boolean {
  return (
    before.selectedVertices.length !== after.selectedVertices.length ||
    before.selectedObjects.length !== after.selectedObjects.length ||
    before.selectedPictures.length !== after.selectedPictures.length ||
    after.selectedVertices.some((selected, index) => {
      const previous = before.selectedVertices[index];
      return (
        previous?.polygon !== selected.polygon ||
        previous?.vertex !== selected.vertex
      );
    }) ||
    after.selectedObjects.some(
      (object, index) => object !== before.selectedObjects[index],
    ) ||
    after.selectedPictures.some(
      (position, index) => position !== before.selectedPictures[index],
    )
  );
}
