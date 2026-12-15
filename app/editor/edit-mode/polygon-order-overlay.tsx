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
  const { minX, minY } = getPolygonBounds(polygon.vertices);
  const label = worldToScreen({ x: minX, y: minY }, offset, zoom);
  return (
    <div className="pointer-events-none absolute inset-0 z-10 overflow-hidden select-none">
      <span
        className="absolute -translate-y-full rounded border border-white/40 bg-slate-950 px-2 py-0.5 text-xs font-semibold whitespace-nowrap text-white shadow-sm"
        style={{ left: label.x, top: label.y - 20 }}
      >
        Polygon {polygons.indexOf(polygon) + 1} / {polygons.length}
      </span>
      {vertices.map((vertex, index) => {
        const next = vertices[(index + 1) % vertices.length];
        const dx = next.x - vertex.x;
        const dy = next.y - vertex.y;
        const angle = Math.atan2(dy, dx);
        const center = worldToScreen(
          { x: (vertex.x + next.x) / 2, y: (vertex.y + next.y) / 2 },
          offset,
          zoom,
        );
        // Put the badges on opposite sides of antiparallel edges, even when the
        // edges are close enough to appear as one line.
        const left = center.x - Math.sin(angle) * 15;
        const top = center.y + Math.cos(angle) * 15;
        return (
          <span
            key={index}
            className={`absolute inline-flex -translate-x-1/2 -translate-y-1/2 items-center gap-1 rounded border border-white/40 px-1.5 py-0.5 text-xs font-semibold tabular-nums shadow-sm ${index === 0 ? "bg-sky-700 text-white" : "bg-slate-950 text-white"}`}
            style={{ left, top }}
          >
            {index + 1}
            <span
              aria-hidden="true"
              style={{ transform: `rotate(${angle}rad)` }}
            >
              →
            </span>
          </span>
        );
      })}
    </div>
  );
}
