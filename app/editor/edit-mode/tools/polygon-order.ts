import type { Polygon } from "~/editor/elma-types";
import { correctPolygonWinding } from "~/editor/helpers/polygon-helpers";
import type { SelectToolState } from "./select-tool";

export const POLYGON_ORDER_SHORTCUT = "E";

export function getSelectedPolygonForOrdering(
  polygons: Polygon[],
  selection: SelectToolState | undefined,
) {
  if (
    !selection ||
    selection.selectedObjects.length ||
    selection.selectedPictures.length
  )
    return;
  const { selectedVertices } = selection;
  const polygon = selectedVertices[0]?.polygon;
  if (
    !polygon ||
    !polygons.includes(polygon) ||
    polygon.vertices.length < 3 ||
    selectedVertices.length !== polygon.vertices.length ||
    selectedVertices.some((selected) => selected.polygon !== polygon)
  )
    return;
  const vertices = new Set(selectedVertices.map((selected) => selected.vertex));
  if (polygon.vertices.every((vertex) => vertices.has(vertex))) return polygon;
}

export function getLevVertexOrder(polygon: Polygon, polygons: Polygon[]) {
  return polygon.grass
    ? polygon.vertices
    : correctPolygonWinding(polygon, polygons).vertices;
}
