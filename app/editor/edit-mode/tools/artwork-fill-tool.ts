import type { LgrAssets } from "~/components/lgr-assets";
import { uiColors } from "~/editor/constants";
import type { Picture, Polygon, Position } from "~/editor/elma-types";
import type { EditorHistoryActionKind } from "~/editor/history/editor-history-actions";
import type { WorldRenderOverlayItem } from "~/editor/render/world-scene";
import { EOL_LEVEL_LIMITS } from "~/editor/helpers/level-limits";
import {
  buildFillPenalty,
  hasIsolatedFillBoundary,
  resolveFillRegion,
  type FillArea,
  type FillRegion,
} from "~/editor/helpers/smart-fill";
import {
  generateTextureFill,
  type FillMask,
  type FillPlacement,
} from "~/editor/helpers/texture-fill";
import type { FillSpill } from "~/editor/helpers/fill-spill";
import { Tool } from "./tool-interface";
import { SelectionVisibility } from "./selection-visibility";

export type ArtworkFillState = Pick<Picture, "distance" | "clip">;
export type FillPreview = { pictures: Picture[] };

export abstract class ArtworkFillTool<
  T extends ArtworkFillState,
> extends Tool<T> {
  private resolveAssets: () => LgrAssets | null = () => null;
  private region?: FillRegion;
  private regionPolygons?: Polygon[];
  private cached?: {
    target: Polygon;
    area?: FillArea;
    protectBoundary: boolean;
    polygons: Polygon[];
    assets: LgrAssets;
    material: string;
    distance: number;
    spill: FillSpill;
    clip: number;
    preview: FillPreview | null;
  };

  protected abstract materialKey(settings: T): string;
  protected abstract getMasks(assets: LgrAssets, settings: T): FillMask[];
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
    this.region = undefined;
    this.regionPolygons = undefined;
  }

  onDeactivate() {
    this.clear();
  }

  previewArea(settings: T, position?: Position): FillPreview | null {
    const { state } = this.getState();
    if (
      (!position && !state.mouseOnCanvas) ||
      !new SelectionVisibility(state).polygonKindVisible(false)
    )
      return null;
    try {
      const previous =
        this.regionPolygons === state.polygons ? this.region : undefined;
      this.regionPolygons = state.polygons;
      this.region =
        resolveFillRegion(
          position ?? state.mousePosition,
          state.polygons,
          previous,
        ) ?? undefined;
      if (!this.region) return null;
      const preview = this.previewPolygon(
        this.region.source,
        { ...settings, clip: this.region.clip },
        this.region.area,
        false,
        state.fillSpill,
      );
      if (
        !preview ||
        state.pictures.length + preview.pictures.length >
          EOL_LEVEL_LIMITS.pictures
      )
        return null;
      return preview;
    } catch {
      return null;
    }
  }

  previewPolygon(
    target: Polygon,
    settings: T,
    area?: FillArea,
    protectBoundary = false,
    spill: FillSpill = "none",
  ): FillPreview | null {
    const { state } = this.getState();
    const assets = this.resolveAssets();
    if (!assets?.isReady()) return null;
    const { distance, clip } = settings;
    const material = this.materialKey(settings);
    const cached = this.cached;
    if (
      cached?.target === target &&
      cached.area === area &&
      cached.protectBoundary === protectBoundary &&
      cached.polygons === state.polygons &&
      cached.assets === assets &&
      cached.material === material &&
      cached.distance === distance &&
      cached.spill === spill &&
      cached.clip === clip
    )
      return cached.preview;

    let preview: FillPreview | null = null;
    try {
      const masks = this.getMasks(assets, settings);
      if (masks.length) {
        const padding = Math.max(
          ...masks.map((mask) => Math.max(mask.width, mask.height)),
        );
        const penalty = buildFillPenalty(
          target,
          state.polygons,
          clip,
          padding,
          area,
          spill,
        );
        const result = generateTextureFill(
          target,
          masks,
          penalty,
          area,
          undefined,
          protectBoundary &&
            hasIsolatedFillBoundary(target, state.polygons, padding, area),
        );
        if (!result.error && result.placements.length) {
          preview = {
            pictures: result.placements.map((placement) =>
              this.createPicture(placement, settings),
            ),
          };
        }
      }
    } catch {
      // Unavailable fills have no preview or action.
    }
    this.cached = {
      target,
      area,
      protectBoundary,
      polygons: state.polygons,
      assets,
      material,
      distance,
      spill,
      clip,
      preview,
    };
    return preview;
  }

  commitArea(settings: T, position: Position): boolean {
    const { state } = this.getState();
    const preview = this.previewArea(settings, position);
    if (!preview) return false;
    this.edit(this.fillAction, () =>
      state.actions.setPictures([...state.pictures, ...preview.pictures]),
    );
    return true;
  }

  areaOverlays(settings: T, position?: Position): WorldRenderOverlayItem[] {
    const { state } = this.getState();
    if (!this.previewArea(settings, position) || !this.region) return [];
    return this.region.area.flatMap((polygon) =>
      polygon.map((points) => ({
        type: "polyline" as const,
        points,
        closed: true,
        color: uiColors.boundsSelected,
        width: 1 / state.zoom,
        layer: "top" as const,
      })),
    );
  }
}
