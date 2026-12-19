import type { LgrAssets } from "~/components/lgr-assets";
import { uiColors } from "~/editor/constants";
import type { Picture, Polygon, Position } from "~/editor/elma-types";
import type { EventContext } from "~/editor/helpers/event-handler";
import type { EditorHistoryActionKind } from "~/editor/history/editor-history-actions";
import type { WorldRenderOverlayItem } from "~/editor/render/world-scene";
import { EOL_LEVEL_LIMITS } from "~/editor/helpers/level-limits";
import { buildFillPenalty } from "~/editor/helpers/smart-fill";
import { isPointInPolygon } from "~/editor/helpers/polygon-helpers";
import { findPolygonEdgeNearPosition } from "~/editor/helpers/selection-helpers";
import {
  generateTextureFill,
  polygonArea,
  type FillMask,
  type FillPlacement,
} from "~/editor/helpers/texture-fill";
import { Tool } from "./tool-interface";

export type ArtworkFillState = Pick<Picture, "distance" | "clip">;
type FillPreview = { pictures: Picture[]; error?: string };

export abstract class ArtworkFillTool<
  T extends ArtworkFillState,
> extends Tool<T> {
  private resolveAssets: () => LgrAssets | null = () => null;
  private target?: Polygon;
  private cached?: {
    target: Polygon;
    polygons: Polygon[];
    assets: LgrAssets;
    material: string;
    distance: number;
    clip: number;
    preview: FillPreview;
  };

  protected abstract materialKey(settings: T): string;
  protected abstract getMasks(
    assets: LgrAssets,
    settings: T,
  ): FillMask[] | string;
  protected abstract createPicture(
    placement: FillPlacement,
    settings: T,
  ): Picture;
  protected abstract readonly fillAction: EditorHistoryActionKind;

  setAssetsResolver(resolver: () => LgrAssets | null) {
    this.resolveAssets = resolver;
  }

  clear() {
    this.cached = undefined;
    this.target = undefined;
  }

  onDeactivate() {
    this.clear();
  }

  private geometryVisible() {
    const { state } = this.getState();
    return (
      state.levelVisibility.showPolygons ||
      state.levelVisibility.showGroundBounds
    );
  }

  getFillPreview(position?: Position): FillPreview | null {
    const { state, toolState } = this.getState();
    if (
      (!position && !state.mouseOnCanvas) ||
      !toolState ||
      !this.geometryVisible()
    )
      return null;
    try {
      const point = position ?? state.mousePosition;
      const candidates = state.polygons.filter(
        (polygon) => !polygon.grass && polygon.vertices.length >= 3,
      );
      this.target =
        candidates
          .filter((polygon) => isPointInPolygon(point, polygon.vertices))
          .sort(
            (a, b) => polygonArea(a.vertices) - polygonArea(b.vertices),
          )[0] ??
        findPolygonEdgeNearPosition(
          point,
          candidates,
          12 / Math.max(state.zoom, 1e-6),
        ) ??
        undefined;
      if (!this.target) return null;
      const preview = this.previewPolygon(this.target, toolState);
      if (
        state.pictures.length + preview.pictures.length >
        EOL_LEVEL_LIMITS.pictures
      )
        return {
          pictures: [],
          error: "This fill exceeds the level picture limit.",
        };
      return preview;
    } catch {
      return { pictures: [], error: "Could not resolve this fill area." };
    }
  }

  previewPolygon(target: Polygon, settings: T): FillPreview {
    const { state } = this.getState();
    const assets = this.resolveAssets();
    if (!assets?.isReady())
      return { pictures: [], error: "LGR assets are loading." };
    const { distance, clip } = settings;
    const material = this.materialKey(settings);
    const cached = this.cached;
    if (
      cached?.target === target &&
      cached.polygons === state.polygons &&
      cached.assets === assets &&
      cached.material === material &&
      cached.distance === distance &&
      cached.clip === clip
    )
      return cached.preview;

    const masks = this.getMasks(assets, settings);
    if (typeof masks === "string") return { pictures: [], error: masks };
    if (!masks.length)
      return { pictures: [], error: "No usable masks in this LGR." };
    let preview: FillPreview;
    try {
      const padding = Math.max(
        ...masks.map((mask) => Math.max(mask.width, mask.height)),
      );
      const penalty = buildFillPenalty(target, state.polygons, clip, padding);
      const result = generateTextureFill(target, masks, penalty);
      preview = {
        pictures: result.placements.map((placement) =>
          this.createPicture(placement, settings),
        ),
        error: result.error,
      };
    } catch {
      preview = { pictures: [], error: "Could not calculate this fill." };
    }
    this.cached = {
      target,
      polygons: state.polygons,
      assets,
      material,
      distance,
      clip,
      preview,
    };
    return preview;
  }

  onPointerDown(event: PointerEvent, context: EventContext): boolean {
    if (event.button !== 0) return false;
    const { state } = this.getState();
    const preview = this.getFillPreview(context.worldPos);
    if (!preview?.pictures.length || preview.error) return false;
    if (
      state.pictures.length + preview.pictures.length >
      EOL_LEVEL_LIMITS.pictures
    )
      return false;
    this.edit(this.fillAction, () =>
      state.actions.setPictures([...state.pictures, ...preview.pictures]),
    );
    return true;
  }

  getCursor() {
    return this.getFillPreview()?.pictures.length ? "crosshair" : "not-allowed";
  }

  getDrafts() {
    return {
      pictures: this.getFillPreview()?.pictures ?? [],
      showPictureBounds: false,
    };
  }

  getWorldOverlays(): WorldRenderOverlayItem[] {
    const { state } = this.getState();
    if (!this.getFillPreview() || !this.target) return [];
    return [
      {
        type: "polyline",
        points: this.target.vertices,
        closed: true,
        color: uiColors.boundsSelected,
        width: 1 / state.zoom,
        layer: "top",
      },
    ];
  }
}
