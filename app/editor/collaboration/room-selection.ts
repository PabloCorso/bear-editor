import type { SelectToolState } from "../edit-mode/tools/select-tool";
import type { EditorState } from "../editor-state";
import type { EditorLevel, Position } from "../elma-types";
import { getRoomId, identify } from "./identity";

export function identifyRoomObjectPositions(
  level: Pick<EditorLevel, "start" | "apples" | "pictures">,
) {
  identify(level.start, "start");
  for (const apple of level.apples) identify(apple.position, getRoomId(apple)!);
  for (const picture of level.pictures)
    identify(picture.position, getRoomId(picture)!);
}

export function remapRoomSelection(
  toolState: EditorState["toolState"],
  testStartPositions: ReadonlyMap<Position, Position | undefined>,
  level?: EditorLevel,
) {
  const selection = toolState.select as SelectToolState | undefined;
  const previouslySelectedObjects = selection?.selectedObjects ?? [];

  if (!level) {
    return {
      ...toolState,
      select: {
        ...selection,
        selectedObjects: previouslySelectedObjects.flatMap((position) =>
          testStartPositions.has(position)
            ? (testStartPositions.get(position) ?? [])
            : [position],
        ),
        hoveredObject: undefined,
      },
    };
  }

  const vertexIds = new Set(
    selection?.selectedVertices?.map(({ vertex }) => getRoomId(vertex)),
  );
  const objectIds = new Set(previouslySelectedObjects.map(getRoomId));
  const pictureIds = new Set(selection?.selectedPictures?.map(getRoomId));

  return {
    ...toolState,
    select: {
      ...selection,
      selectedVertices: level.polygons.flatMap((polygon) =>
        polygon.vertices
          .filter((vertex) => vertexIds.has(getRoomId(vertex)))
          .map((vertex) => ({ polygon, vertex })),
      ),
      selectedObjects: [
        level.start,
        ...level.apples.map((apple) => apple.position),
        ...level.killers,
        ...level.flowers,
      ]
        .filter((position) => objectIds.has(getRoomId(position)))
        .concat(
          previouslySelectedObjects.flatMap(
            (position) => testStartPositions.get(position) ?? [],
          ),
        ),
      selectedPictures: level.pictures
        .map((picture) => picture.position)
        .filter((position) => pictureIds.has(getRoomId(position))),
      hoveredObject: undefined,
      hoveredPictureBounds: undefined,
    },
  };
}
