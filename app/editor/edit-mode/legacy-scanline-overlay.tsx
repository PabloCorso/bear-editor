import { useEffect, useMemo, useRef } from "react";
import {
  getLegacyScanlineDifferences,
  getLegacyScanlinePolygons,
  LEGACY_SCANLINE_SCALE,
} from "~/editor/helpers/legacy-scanline";
import { useEditor } from "~/editor/use-editor-store";

export function LegacyScanlineOverlay() {
  const visible = useEditor(
    (state) =>
      state.experimentalPolygonTools &&
      !state.isPlayMode &&
      state.showLegacyScanlines,
  );
  return visible ? <ScanlineCanvas /> : null;
}

function ScanlineCanvas() {
  const ref = useRef<HTMLCanvasElement>(null);
  const polygons = useEditor((state) => state.polygons);
  const offset = useEditor((state) => state.viewPortOffset);
  const zoom = useEditor((state) => state.zoom);
  const exported = useMemo(
    () => getLegacyScanlinePolygons(polygons),
    [polygons],
  );
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    let frame = 0;
    const draw = () => {
      const width = canvas.clientWidth;
      const height = canvas.clientHeight;
      if (!width || !height || zoom <= 0) return;
      canvas.width = width;
      canvas.height = height;
      const scale = LEGACY_SCANLINE_SCALE;
      const first = Math.floor((-offset.y / zoom) * scale);
      const last = Math.ceil(((height - offset.y) / zoom) * scale);
      const edges = exported.reduce(
        (sum, polygon) => sum + polygon.vertices.length,
        0,
      );
      // Bound work on zoomed-out or heavily detailed levels, sampling rows if necessary.
      const maxRows = Math.max(
        1,
        Math.min(height, Math.floor(2_000_000 / Math.max(edges, 1))),
      );
      const step = Math.max(1, Math.ceil((last - first + 1) / maxRows));
      const minX = -offset.x / zoom;
      const maxX = (width - offset.x) / zoom;
      for (let row = first; row <= last; row += step) {
        const y = row / scale;
        for (const span of getLegacyScanlineDifferences(exported, y)) {
          const left = Math.max(minX, span.from);
          const right = Math.min(maxX, span.to);
          if (right <= left) continue;
          ctx.fillStyle = span.ground
            ? "rgba(245, 158, 11, .38)"
            : "rgba(56, 189, 248, .38)";
          ctx.fillRect(
            left * zoom + offset.x,
            (y - 0.5 / scale) * zoom + offset.y,
            (right - left) * zoom,
            Math.max(1, (step / scale) * zoom),
          );
        }
      }
    };
    const schedule = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(draw);
    };
    schedule();
    const observer = new ResizeObserver(schedule);
    observer.observe(canvas);
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
    };
  }, [exported, offset, zoom]);
  return (
    <canvas
      ref={ref}
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 z-[5] size-full"
    />
  );
}
