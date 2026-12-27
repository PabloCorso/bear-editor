import type { LgrAssets } from "~/components/lgr-assets";
import {
  colors,
  GRASS_FILL_DEPTH,
  uiColors,
  uiStrokeWidths,
} from "~/editor/constants";
import {
  composeGrassTexture,
  type GrassTextureComposition,
  pixelsToWorldUnits,
} from "~/editor/render/grass-renderer";
import { PICTURE_SCALE } from "~/editor/render/picture-metrics";
import {
  colorToRgba,
  type WebGLRenderContext,
} from "~/editor/render/webgl-render-context";
import {
  appendLineVertices,
  getSimpleGrassFillQuads,
} from "~/editor/render/webgl-geometry";
import { WebGLShapeDrawer } from "~/editor/render/webgl-shape-drawer";
import { writeLegacyScanlineStencil } from "./webgl-legacy-scanlines";
import type { WorldRenderScene } from "~/editor/render/world-scene";

const MIN_ZOOM_EPSILON = 0.0001;
const GRASS_COVERAGE_STENCIL_BIT = 0x02;
const DRAFT_COVERAGE_STENCIL_BIT = 0x02;
const GRASS_CACHE_PIXEL_BUDGET = 8 * 1024 * 1024;
const GRASS_CACHE_MAX_ENTRIES = 256;

export class WebGLPolygonDrawer {
  private shapes: WebGLShapeDrawer;
  private grassTextures = new Map<string, GrassTextureComposition | null>();
  private grassCachePixels = 0;

  constructor(
    private context: WebGLRenderContext,
    private lgrAssets: LgrAssets | null,
  ) {
    this.shapes = new WebGLShapeDrawer(context);
  }

  setLgrAssets(lgrAssets: LgrAssets | null) {
    if (this.lgrAssets === lgrAssets) return;
    this.clearGrassTextures();
    this.lgrAssets = lgrAssets;
  }

  clearGrassTextures() {
    for (const key of this.grassTextures.keys()) this.evictGrassTexture(key);
  }

  private evictGrassTexture(key: string) {
    const composition = this.grassTextures.get(key);
    if (composition) {
      const { canvas } = composition;
      this.grassCachePixels -= canvas.width * canvas.height;
      this.context.releaseTexture(canvas);
      canvas.width = canvas.height = 0;
    }
    this.grassTextures.delete(key);
  }

  private getGrassTexture(
    vertices: WorldRenderScene["polygons"][number]["vertices"],
  ) {
    const key = vertices
      .map(({ x, y }) => `${x.toFixed(4)},${y.toFixed(4)}`)
      .join(";");
    const cached = this.grassTextures.get(key);
    if (cached !== undefined) {
      this.grassTextures.delete(key);
      this.grassTextures.set(key, cached);
      return cached;
    }
    const composition = composeGrassTexture({
      lgrAssets: this.lgrAssets,
      vertices,
    });
    const pixels = composition
      ? composition.canvas.width * composition.canvas.height
      : 0;
    while (
      this.grassTextures.size >= GRASS_CACHE_MAX_ENTRIES ||
      this.grassCachePixels + pixels > GRASS_CACHE_PIXEL_BUDGET
    ) {
      const oldest = this.grassTextures.keys().next().value;
      if (oldest === undefined) break;
      this.evictGrassTexture(oldest);
    }
    this.grassTextures.set(key, composition);
    this.grassCachePixels += pixels;
    return composition;
  }

  drawWorldFill(
    scene: WorldRenderScene,
    textureName: string,
    lgrAssets: LgrAssets | null,
    fallbackColor: string,
    opacity = 1,
  ) {
    const textureSprite =
      scene.visibility.useGroundSkyTextures && lgrAssets
        ? lgrAssets.getSprite(textureName)
        : null;

    if (!textureSprite) {
      this.shapes.drawRect(
        scene.viewport.rect.minX,
        scene.viewport.rect.minY,
        scene.viewport.rect.maxX - scene.viewport.rect.minX,
        scene.viewport.rect.maxY - scene.viewport.rect.minY,
        colors[textureName as keyof typeof colors] ?? fallbackColor,
        scene,
        opacity,
      );
      return;
    }

    const rect = scene.viewport.rect;
    const { tileWidth, tileHeight } = getTextureTileSize(textureSprite, scene);
    const texture = this.context.getTexture(textureSprite);
    const points = [
      {
        x: rect.minX,
        y: rect.minY,
        u: rect.minX / tileWidth,
        v: rect.minY / tileHeight,
      },
      {
        x: rect.maxX,
        y: rect.minY,
        u: rect.maxX / tileWidth,
        v: rect.minY / tileHeight,
      },
      {
        x: rect.minX,
        y: rect.maxY,
        u: rect.minX / tileWidth,
        v: rect.maxY / tileHeight,
      },
      {
        x: rect.minX,
        y: rect.maxY,
        u: rect.minX / tileWidth,
        v: rect.maxY / tileHeight,
      },
      {
        x: rect.maxX,
        y: rect.minY,
        u: rect.maxX / tileWidth,
        v: rect.minY / tileHeight,
      },
      {
        x: rect.maxX,
        y: rect.maxY,
        u: rect.maxX / tileWidth,
        v: rect.maxY / tileHeight,
      },
    ];

    this.context.drawVertices({
      vertices: points.flatMap((point) => [point.x, point.y, point.u, point.v]),
      color: [1, 1, 1, opacity],
      texture,
      scene,
      repeatTexture: true,
    });
  }

  writeSkyStencil(scene: WorldRenderScene) {
    const gl = this.context.gl;
    gl.clear(gl.STENCIL_BUFFER_BIT);
    gl.enable(gl.STENCIL_TEST);
    gl.colorMask(false, false, false, false);
    // Reserve the other stencil bits for temporary grass coverage.
    gl.stencilMask(0x01);
    gl.stencilFunc(gl.ALWAYS, 1, 0xff);
    gl.stencilOp(gl.KEEP, gl.KEEP, gl.INVERT);

    for (const polygon of scene.polygons) {
      if (
        polygon.vertices.length < 3 ||
        polygon.isGrass ||
        (polygon.opacity ?? 1) < 1
      )
        continue;
      this.shapes.drawPolygon(polygon.vertices, "#ffffff", scene);
    }

    if (scene.legacyScanlines)
      writeLegacyScanlineStencil(this.context, scene, scene.legacyScanlines);
    gl.colorMask(true, true, true, true);
    gl.stencilMask(0x00);
    gl.disable(gl.STENCIL_TEST);
  }

  drawGroundFillFromStencil(
    scene: WorldRenderScene,
    textureName: string,
    lgrAssets: LgrAssets | null,
    fallbackColor: string,
    opacity: number,
  ) {
    const gl = this.context.gl;
    gl.enable(gl.STENCIL_TEST);
    gl.stencilMask(0x00);
    gl.stencilFunc(gl.EQUAL, 0, 0x01);
    this.drawWorldFill(scene, textureName, lgrAssets, fallbackColor, opacity);
    gl.disable(gl.STENCIL_TEST);
  }

  drawSkyFillFromStencil(
    scene: WorldRenderScene,
    textureName: string,
    lgrAssets: LgrAssets | null,
    fallbackColor: string,
    opacity = 1,
  ) {
    const gl = this.context.gl;
    gl.enable(gl.STENCIL_TEST);
    gl.stencilMask(0x00);
    gl.stencilFunc(gl.NOTEQUAL, 0, 0xff);
    this.drawWorldFill(scene, textureName, lgrAssets, fallbackColor, opacity);
    gl.disable(gl.STENCIL_TEST);
  }

  drawDraftGroundSkyPolygons(
    scene: WorldRenderScene,
    groundTextureName: string,
    skyTextureName: string,
    lgrAssets: LgrAssets | null,
    groundFallbackColor: string,
    skyFallbackColor: string,
  ) {
    const draftsByOpacity = new Map<
      number,
      Array<WorldRenderScene["polygons"][number]>
    >();
    for (const polygon of scene.polygons) {
      const opacity = polygon.opacity ?? 1;
      if (polygon.isGrass || polygon.vertices.length < 3 || opacity >= 1)
        continue;
      const group = draftsByOpacity.get(opacity) ?? [];
      group.push(polygon);
      draftsByOpacity.set(opacity, group);
    }
    if (!draftsByOpacity.size) return;

    const gl = this.context.gl;
    gl.enable(gl.STENCIL_TEST);
    for (const [opacity, polygons] of draftsByOpacity) {
      gl.stencilMask(DRAFT_COVERAGE_STENCIL_BIT);
      gl.clear(gl.STENCIL_BUFFER_BIT);
      gl.colorMask(false, false, false, false);
      gl.stencilFunc(gl.ALWAYS, DRAFT_COVERAGE_STENCIL_BIT, 0xff);
      gl.stencilOp(gl.KEEP, gl.KEEP, gl.INVERT);
      for (const polygon of polygons) {
        this.shapes.drawPolygon(polygon.vertices, "#ffffff", scene);
      }

      gl.colorMask(true, true, true, true);
      gl.stencilMask(0x00);
      // Draft polygons invert the committed ground/sky topology. Render the
      // resulting ground where both the committed sky bit and draft coverage
      // bit are set, then render sky where only draft coverage is set.
      gl.stencilFunc(
        gl.EQUAL,
        0x01 | DRAFT_COVERAGE_STENCIL_BIT,
        0x01 | DRAFT_COVERAGE_STENCIL_BIT,
      );
      gl.stencilOp(gl.KEEP, gl.KEEP, gl.KEEP);
      this.drawWorldFill(
        scene,
        groundTextureName,
        lgrAssets,
        groundFallbackColor,
        opacity,
      );
      gl.stencilFunc(
        gl.EQUAL,
        DRAFT_COVERAGE_STENCIL_BIT,
        0x01 | DRAFT_COVERAGE_STENCIL_BIT,
      );
      this.drawWorldFill(
        scene,
        skyTextureName,
        lgrAssets,
        skyFallbackColor,
        opacity,
      );
    }

    gl.stencilMask(DRAFT_COVERAGE_STENCIL_BIT);
    gl.clear(gl.STENCIL_BUFFER_BIT);
    gl.stencilMask(0x00);
    gl.stencilFunc(gl.ALWAYS, 0, 0xff);
    gl.stencilOp(gl.KEEP, gl.KEEP, gl.KEEP);
    gl.disable(gl.STENCIL_TEST);
  }

  drawGrassPolygons(scene: WorldRenderScene) {
    for (const polygon of scene.polygons) {
      if (!polygon.isGrass || polygon.vertices.length < 3) continue;
      this.context.withLayerFade(polygon.layerFade, () => {
        this.drawGrassPolygon(polygon, scene);
      });
    }
  }

  drawPolygonEdges(scene: WorldRenderScene) {
    if (
      !scene.visibility.showGroundBounds &&
      !scene.visibility.showGrassBounds
    ) {
      return;
    }

    for (const polygon of scene.polygons) {
      if (polygon.vertices.length < 2) continue;

      const lineWidth =
        uiStrokeWidths.boundsIdleScreen / Math.max(scene.viewport.zoom, 1);
      const idlePolygonBoundsOpacity = 0.5;
      const boundsOpacity =
        (polygon.opacity ??
          (polygon.isGrass
            ? (polygon.layerFade ?? 1)
            : (scene.visibility.groundOpacity ?? 1))) *
        idlePolygonBoundsOpacity;
      if (
        polygon.isGrass
          ? !scene.visibility.showGrassBounds
          : !scene.visibility.showGroundBounds
      )
        continue;
      const vertices: number[] = [];
      const appendEdge = (index: number) => {
        appendLineVertices(
          vertices,
          polygon.vertices[index]!,
          polygon.vertices[(index + 1) % polygon.vertices.length]!,
          lineWidth,
        );
      };
      if (polygon.isGrass) {
        for (const index of polygon.grassEdgeIndices) appendEdge(index);
      } else {
        for (let index = 0; index < polygon.vertices.length; index++)
          appendEdge(index);
      }
      this.context.drawVertices({
        vertices,
        color: colorToRgba(
          polygon.isGrass ? colors.grass : uiColors.boundsIdle,
          boundsOpacity,
        ),
        scene,
      });
    }
  }

  private drawGrassPolygon(
    polygon: WorldRenderScene["polygons"][number],
    scene: WorldRenderScene,
  ) {
    const gl = this.context.gl;
    const grassTexture =
      scene.visibility.useGrassTextures &&
      this.lgrAssets &&
      !polygon.simpleGrassPreview
        ? this.getGrassTexture(polygon.vertices)
        : null;

    gl.enable(gl.STENCIL_TEST);
    gl.stencilMask(0x00);
    gl.stencilFunc(gl.EQUAL, 0, 0xff);

    if (grassTexture) {
      this.drawGrassTexture(grassTexture, scene, polygon.opacity);
      gl.disable(gl.STENCIL_TEST);
      return;
    }

    const trackCoverage = (polygon.opacity ?? 1) < 1;
    if (trackCoverage) {
      // Blend overlapping segments only once within each translucent polygon.
      gl.stencilMask(GRASS_COVERAGE_STENCIL_BIT);
      gl.clear(gl.STENCIL_BUFFER_BIT);
      gl.stencilOp(gl.KEEP, gl.KEEP, gl.INVERT);
    }

    const vertices: number[] = [];
    for (const [from, to, innerTo, innerFrom] of getSimpleGrassFillQuads({
      vertices: polygon.vertices,
      grassEdgeIndices: polygon.grassEdgeIndices,
      zoom: scene.viewport.zoom,
      depth: polygon.grassDepth ?? GRASS_FILL_DEPTH,
    })) {
      vertices.push(
        from.x,
        from.y,
        0,
        0,
        to.x,
        to.y,
        0,
        0,
        innerTo.x,
        innerTo.y,
        0,
        0,
        from.x,
        from.y,
        0,
        0,
        innerTo.x,
        innerTo.y,
        0,
        0,
        innerFrom.x,
        innerFrom.y,
        0,
        0,
      );
    }
    this.context.drawVertices({
      vertices,
      color: colorToRgba(colors.grass, polygon.opacity),
      scene,
    });

    if (trackCoverage) {
      gl.clear(gl.STENCIL_BUFFER_BIT);
      gl.stencilMask(0x00);
      gl.stencilOp(gl.KEEP, gl.KEEP, gl.KEEP);
    }
    gl.disable(gl.STENCIL_TEST);
  }

  private drawGrassTexture(
    composed: {
      canvas: HTMLCanvasElement;
      minXPx: number;
      minYPx: number;
    },
    scene: WorldRenderScene,
    opacity = 1,
  ) {
    const texture = this.context.getTexture(composed.canvas, {
      immutable: true,
    });
    const minX = pixelsToWorldUnits(composed.minXPx);
    const minY = pixelsToWorldUnits(composed.minYPx);
    const width = pixelsToWorldUnits(composed.canvas.width);
    const height = pixelsToWorldUnits(composed.canvas.height);

    this.context.drawVertices({
      vertices: [
        minX,
        minY,
        0,
        0,
        minX + width,
        minY,
        1,
        0,
        minX,
        minY + height,
        0,
        1,
        minX,
        minY + height,
        0,
        1,
        minX + width,
        minY,
        1,
        0,
        minX + width,
        minY + height,
        1,
        1,
      ],
      color: [1, 1, 1, opacity],
      texture,
      scene,
    });
  }
}

function getTextureTileSize(
  sprite: ImageBitmap | HTMLCanvasElement,
  scene: WorldRenderScene,
) {
  if (scene.visibility.zoomTextures) {
    return {
      tileWidth: sprite.width * PICTURE_SCALE || 1,
      tileHeight: sprite.height * PICTURE_SCALE || 1,
    };
  }

  return {
    tileWidth: sprite.width / Math.max(scene.viewport.zoom, MIN_ZOOM_EPSILON),
    tileHeight: sprite.height / Math.max(scene.viewport.zoom, MIN_ZOOM_EPSILON),
  };
}
