import type { LgrAssets } from "~/components/lgr-assets";
import { uiColors } from "~/editor/constants";
import type { Picture, Polygon, Position } from "~/editor/elma-types";
import type { EditorHistoryActionKind } from "~/editor/history/editor-history-actions";
import type { WorldRenderOverlayItem } from "~/editor/render/world-scene";
import { EOL_LEVEL_LIMITS } from "~/editor/helpers/level-limits";
import {
  buildFillPenalty,
  resolveFillRegion,
  type FillArea,
  type FillRegion,
} from "~/editor/helpers/smart-fill";
import {
  generateTextureFill,
  type FillMask,
  type FillPlacement,
} from "~/editor/helpers/texture-fill";
import { Tool } from "./tool-interface";

export type ArtworkFillState = Pick<Picture, "distance" | "clip">;
export type FillPreview = { pictures: Picture[]; error?: string };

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
    this.region = undefined;
    this.regionPolygons = undefined;
  }

  onDeactivate() {
    this.clear();
  }

  previewArea(settings: T, position?: Position): FillPreview | null {
    const { state } = this.getState();
    if (!position && !state.mouseOnCanvas) return null;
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
      );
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

  previewPolygon(
    target: Polygon,
    settings: T,
    area?: FillArea,
    protectBoundary = false,
  ): FillPreview {
    const { state } = this.getState();
    const assets = this.resolveAssets();
    if (!assets?.isReady())
      return { pictures: [], error: "LGR assets are loading." };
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
      const penalty = buildFillPenalty(
        target,
        state.polygons,
        clip,
        padding,
        area,
        protectBoundary,
      );
      const result = generateTextureFill(target, masks, penalty, area);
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
      area,
      protectBoundary,
      polygons: state.polygons,
      assets,
      material,
      distance,
      clip,
      preview,
    };
    return preview;
  }

  commitArea(settings: T, position: Position): boolean {
    const { state } = this.getState();
    const preview = this.previewArea(settings, position);
    if (!preview?.pictures.length || preview.error) return false;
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
