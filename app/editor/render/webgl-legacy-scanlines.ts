import type { LegacyScanlineRect } from "~/editor/helpers/legacy-scanline";
import { appendRectVertices } from "./webgl-geometry";
import type { WebGLRenderContext } from "./webgl-render-context";
import type { WorldRenderScene } from "./world-scene";

/** Rewrite the ground/sky bit before textures, grass and pictures are drawn. */
export function writeLegacyScanlineStencil(
  context: WebGLRenderContext,
  scene: WorldRenderScene,
  rects: LegacyScanlineRect[],
) {
  if (!rects.length) return;
  const { gl } = context;
  const viewport = scene.viewport.rect;
  const ground: number[] = [];
  const sky: number[] = [];
  for (const rect of rects) {
    const minX = Math.max(rect.from, viewport.minX);
    const maxX = Math.min(rect.to, viewport.maxX);
    const minY = Math.max(rect.minY, viewport.minY);
    const maxY = Math.min(rect.maxY, viewport.maxY);
    if (minX >= maxX || minY >= maxY) continue;
    appendRectVertices(
      rect.ground ? ground : sky,
      minX,
      minY,
      maxX - minX,
      maxY - minY,
    );
  }
  gl.stencilMask(1);
  gl.stencilOp(gl.KEEP, gl.KEEP, gl.REPLACE);
  for (const [bit, vertices] of [
    [0, ground],
    [1, sky],
  ] as const) {
    if (!vertices.length) continue;
    gl.stencilFunc(gl.ALWAYS, bit, 1);
    context.drawVertices({ vertices, scene, color: [1, 1, 1, 1] });
  }
  gl.stencilOp(gl.KEEP, gl.KEEP, gl.KEEP);
}
