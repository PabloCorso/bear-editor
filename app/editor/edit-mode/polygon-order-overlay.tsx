import { useMemo } from "react";
import { worldToScreen } from "~/editor/helpers/coordinate-helpers";
import { getPolygonBounds } from "~/editor/render/world-derived-data-cache";
import {
  Toolbar,
  ToolbarButton,
  ToolbarSeparator,
} from "~/components/ui/toolbar";
import {
  CaretLeftIcon,
  CaretRightIcon,
  CaretUpIcon,
  CaretDownIcon,
  CheckIcon,
  XIcon,
} from "@phosphor-icons/react/dist/ssr";
import { useEditor, useEditorActiveTool } from "~/editor/use-editor-store";
import {
  getLevVertexOrder,
  getSelectedPolygonForOrdering,
} from "./tools/polygon-order";
import type { SelectTool, SelectToolState } from "./tools/select-tool";
import type { Polygon } from "~/editor/elma-types";

export function PolygonOrderOverlay() {
  const polygon = useEditor((state) => {
    if (
      !state.experimentalPolygonTools ||
      state.isPlayMode ||
      state.activeToolId !== "select"
    )
      return;
    const selection = state.actions.getToolState<SelectToolState>("select");
    if (selection?.showPolygonOrder)
      return getSelectedPolygonForOrdering(state.polygons, selection);
  });
  const tool = useEditorActiveTool<SelectTool>();
  const polygons = useEditor((state) => state.polygons);
  if (!polygon || !tool) return null;
  return (
    <>
      <PolygonOrderLabels polygon={polygon} />
      <div className="pointer-events-none absolute inset-x-0 top-3 z-20 flex justify-center">
        <Toolbar
          aria-label="Polygon order"
          className="pointer-events-auto flex-wrap justify-center"
        >
          <ToolbarButton
            aria-label="Move polygon earlier"
            disabled={polygons.indexOf(polygon) === 0}
            onClick={() => tool.changePolygonOrder("ArrowUp")}
          >
            <CaretUpIcon />
          </ToolbarButton>
          <ToolbarButton
            aria-label="Move polygon later"
            disabled={polygons.indexOf(polygon) === polygons.length - 1}
            onClick={() => tool.changePolygonOrder("ArrowDown")}
          >
            <CaretDownIcon />
          </ToolbarButton>
          <ToolbarSeparator />
          <ToolbarButton
            aria-label="Previous first edge"
            onClick={() => tool.changePolygonOrder("ArrowLeft")}
          >
            <CaretLeftIcon />
          </ToolbarButton>
          <ToolbarButton
            aria-label="Next first edge"
            onClick={() => tool.changePolygonOrder("ArrowRight")}
          >
            <CaretRightIcon />
          </ToolbarButton>
          <ToolbarSeparator />
          <ToolbarButton
            aria-label="Cancel polygon order"
            onClick={() => tool.finishPolygonOrder(false)}
          >
            <XIcon />
          </ToolbarButton>
          <ToolbarButton
            aria-label="Apply polygon order"
            onClick={() => tool.finishPolygonOrder(true)}
          >
            <CheckIcon />
          </ToolbarButton>
        </Toolbar>
      </div>
    </>
  );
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
