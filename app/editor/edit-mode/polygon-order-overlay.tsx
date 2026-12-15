import { useMemo } from "react";
import { worldToScreen } from "~/editor/helpers/coordinate-helpers";
import { getPolygonBounds } from "~/editor/render/world-derived-data-cache";
import { useEditor } from "~/editor/use-editor-store";
import {
  getLevVertexOrder,
  getSelectedPolygonForOrdering,
} from "./tools/polygon-order";
import type { SelectToolState } from "./tools/select-tool";
import type { Polygon } from "~/editor/elma-types";

export function PolygonOrderOverlay() {
  const polygon = useEditor((state) => {
    if (state.isPlayMode || state.activeToolId !== "select") return;
    const selection = state.actions.getToolState<SelectToolState>("select");
    if (selection?.showPolygonOrder)
      return getSelectedPolygonForOrdering(state.polygons, selection);
  });
  return polygon ? <PolygonOrderLabels polygon={polygon} /> : null;
}

function PolygonOrderLabels({ polygon }: { polygon: Polygon }) {
  const polygons = useEditor((state) => state.polygons);
  const offset = useEditor((state) => state.viewPortOffset);
  const zoom = useEditor((state) => state.zoom);
  const vertices = useMemo(
    () => getLevVertexOrder(polygon, polygons),
    [polygon, polygons],
  );
  const { minX, minY, maxX, maxY } = getPolygonBounds(polygon.vertices);
  const center = worldToScreen(
    { x: (minX + maxX) / 2, y: (minY + maxY) / 2 },
    offset,
    zoom,
  );
  const polygonNumber = polygons.indexOf(polygon) + 1;
  return (
    <div className="pointer-events-none absolute inset-0 z-10 overflow-hidden select-none">
      <span
        role="img"
        aria-label={`Polygon ${polygonNumber}`}
        className="absolute min-w-8 -translate-x-1/2 -translate-y-1/2 rounded-full bg-white px-2 py-1 text-center text-base font-semibold text-slate-950 tabular-nums shadow-sm"
        style={{ left: center.x, top: center.y }}
      >
        {polygonNumber}
      </span>
      {vertices.map((vertex, index) => {
        const next = vertices[(index + 1) % vertices.length];
        const dx = next.x - vertex.x;
        const dy = next.y - vertex.y;
        const length = Math.hypot(dx, dy) || 1;
        const midpoint = worldToScreen(
          { x: (vertex.x + next.x) / 2, y: (vertex.y + next.y) / 2 },
          offset,
          zoom,
        );
        // Put the badges on opposite sides of antiparallel edges, even when the
        // edges are close enough to appear as one line.
        const left = midpoint.x - (dy / length) * 15;
        const top = midpoint.y + (dx / length) * 15;
        return (
          <span
            key={index}
            className={`absolute min-w-5 -translate-x-1/2 -translate-y-1/2 rounded border border-white/40 px-1 py-0.5 text-center text-xs font-semibold tabular-nums shadow-sm ${index === 0 ? "bg-sky-700 text-white" : "bg-slate-950 text-white"}`}
            style={{ left, top }}
          >
            {index + 1}
          </span>
        );
      })}
    </div>
  );
}
