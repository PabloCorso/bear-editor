import { useEffect, useRef, type ReactNode } from "react";
import type { Position } from "~/editor/elma-types";
import { useEditor } from "~/editor/use-editor-store";
import { worldToScreen } from "~/editor/helpers/coordinate-helpers";

/** Screen-space toolbar anchored only to established drawing points. */
export function ContextualToolToolbar({
  points,
  children,
}: {
  points: readonly Position[];
  children: ReactNode;
}) {
  const toolbar = useRef<HTMLDivElement>(null);
  const offset = useEditor((state) => state.viewPortOffset);
  const zoom = useEditor((state) => state.zoom);
  const previousCamera = useRef({ x: offset.x, y: offset.y, zoom });
  const navigationUntil = useRef(0);

  useEffect(() => {
    const element = toolbar.current;
    const canvas = document.querySelector<HTMLCanvasElement>("canvas.touch-none");
    if (!element || !canvas) return;

    const previous = previousCamera.current;
    if (previous.x !== offset.x || previous.y !== offset.y || previous.zoom !== zoom) {
      navigationUntil.current = performance.now() + 180;
      previousCamera.current = { x: offset.x, y: offset.y, zoom };
    }

    let timer: number | undefined;
    const place = () => {
      window.clearTimeout(timer);
      const remaining = navigationUntil.current - performance.now();
      if (remaining > 0) {
        element.style.visibility = "hidden";
        timer = window.setTimeout(place, remaining);
        return;
      }
      // Do not move controls while the user is interacting with them.
      if (element.style.visibility === "visible" && element.matches(":hover")) return;
      const rect = canvas.getBoundingClientRect();
      const screen = points.map((point) => worldToScreen(point, offset, zoom));
      if (!screen.length) return;
      let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
      for (const point of screen) {
        minX = Math.min(minX, point.x);
        maxX = Math.max(maxX, point.x);
        minY = Math.min(minY, point.y);
        maxY = Math.max(maxY, point.y);
      }
      const outside = maxX < 0 || minX > rect.width || maxY < 0 || minY > rect.height;
      const margin = 12;
      const safeLeft = rect.left + 72;
      const safeRight = rect.right - margin;
      const safeTop = rect.top + 76;
      const safeBottom = rect.bottom - 100;
      element.style.position = "fixed";
      element.style.maxWidth = Math.max(0, safeRight - safeLeft) + "px";
      const { width, height } = element.getBoundingClientRect();
      if (outside || safeRight - safeLeft < 100 || safeBottom - safeTop < height) {
        element.style.position = "static";
        element.style.maxWidth = "100%";
        element.style.visibility = "visible";
        return;
      }
      const left = rect.left + (Math.max(0, minX) + Math.min(rect.width, maxX)) / 2 - width / 2;
      const above = rect.top + minY - height - margin;
      const below = rect.top + maxY + margin;
      const top = above >= safeTop ? above : below + height <= safeBottom ? below : safeTop;
      element.style.left = Math.max(safeLeft, Math.min(safeRight - width, left)) + "px";
      element.style.top = Math.max(safeTop, Math.min(safeBottom - height, top)) + "px";
      element.style.visibility = "visible";
    };
    const observer = new ResizeObserver(place);
    observer.observe(canvas);
    observer.observe(element);
    element.addEventListener("pointerleave", place);
    window.addEventListener("resize", place);
    place();
    return () => {
      window.clearTimeout(timer);
      observer.disconnect();
      element.removeEventListener("pointerleave", place);
      window.removeEventListener("resize", place);
    };
  }, [points, offset, zoom]);

  return (
    <div
      ref={toolbar}
      role="toolbar"
      aria-label="Drawing properties"
      style={{ visibility: "hidden" }}
      className="pointer-events-auto fixed z-30 max-h-[40vh] overflow-auto rounded-lg border border-default bg-screen p-1.5 shadow-lg"
      onContextMenu={(event) => event.stopPropagation()}
    >
      {children}
    </div>
  );
}
