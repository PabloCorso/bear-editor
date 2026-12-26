import type { LgrAssets } from "~/components/lgr-assets";
import { uiColors } from "~/editor/constants";
import {
  Clip,
  type Picture,
  type Polygon,
  type Position,
} from "~/editor/elma-types";
import type { EditorHistoryActionKind } from "~/editor/history/editor-history-actions";
import type { WorldRenderOverlayItem } from "~/editor/render/world-scene";
import { EOL_LEVEL_LIMITS } from "~/editor/helpers/level-limits";
import {
  resolveFillRegion,
  type FillArea,
  type FillRegion,
} from "~/editor/helpers/smart-fill";
import {
  type TextureFillResult,
  type FillMask,
  type FillPlacement,
} from "~/editor/helpers/texture-fill";
import {
  generateRegionFill,
  type RegionFillRequest,
} from "~/editor/helpers/region-fill";
import { requestRegionFill } from "~/editor/helpers/request-region-fill";
import {
  resolveArtworkGrass,
  type ArtworkGrassRegion,
} from "~/editor/helpers/artwork-grass";
import type { AutoGrassOptions } from "~/editor/helpers/auto-grass";
import type { FillSpill } from "~/editor/helpers/fill-spill";
import { Tool } from "./tool-interface";
import { SelectionVisibility } from "./selection-visibility";

export type ArtworkFillState = Pick<Picture, "distance" | "clip">;
export type FillPreview = {
  pictures: Picture[];
  error?: string;
  pending?: boolean;
};

export const failedFill = (error: string): FillPreview => ({
  pictures: [],
  error,
});

export abstract class ArtworkFillTool<
  T extends ArtworkFillState,
> extends Tool<T> {
  private onPreviewReady: () => void = () => {};
  private resolveAssets: () => LgrAssets | null = () => null;
  private region?: FillRegion;
  private regionPolygons?: Polygon[];
  private pending?: AbortController;
  private grass?: {
    target: Polygon;
    polygons: Polygon[];
    options: AutoGrassOptions;
    region: ArtworkGrassRegion | null;
  };
  private cached?: {
    grass?: ArtworkGrassRegion;
    target: Polygon;
    area?: FillArea;
    protectBoundary: boolean;
    polygons: Polygon[];
    assets: LgrAssets;
    material: string;
    distance: number;
    spill: FillSpill;
    clip: number;
    preview: FillPreview;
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

  setPreviewListener(listener: () => void) {
    this.onPreviewReady = listener;
  }

  clear() {
    this.pending?.abort();
    this.pending = undefined;
    this.cached = undefined;
    this.grass = undefined;
    this.region = undefined;
    this.regionPolygons = undefined;
  }

  onDeactivate() {
    this.clear();
  }

  previewArea(
    settings: T,
    position?: Position,
    grassOptions?: AutoGrassOptions,
    immediate = false,
  ): FillPreview | null {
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
      let grass: ArtworkGrassRegion | undefined;
      if (grassOptions !== undefined) {
        const target = this.region.source;
        if (
          this.grass?.target !== target ||
          this.grass.polygons !== state.polygons ||
          this.grass.options.depth !== grassOptions.depth ||
          this.grass.options.endInset !== grassOptions.endInset
        ) {
          this.grass = {
            target,
            polygons: state.polygons,
            options: grassOptions,
            region: resolveArtworkGrass(target, state.polygons, grassOptions),
          };
        }
        grass = this.grass.region ?? undefined;
        if (!grass) return null;
      }
      const preview = this.previewPolygon(
        this.region.source,
        { ...settings, clip: grass ? Clip.Ground : this.region.clip },
        grass?.area ?? this.region.area,
        false,
        grass ? "none" : state.fillSpill,
        immediate,
        grass,
      );
      if (
        state.pictures.length + preview.pictures.length >
        EOL_LEVEL_LIMITS.pictures
      )
        return failedFill("This fill exceeds the level picture limit.");
      return preview;
    } catch {
      return failedFill("Could not fill this area.");
    }
  }

  private getRequest(
    target: Polygon,
    settings: T,
    area?: FillArea,
    protectBoundary = false,
    spill: FillSpill = "none",
    grass?: ArtworkGrassRegion,
  ): RegionFillRequest | null {
    const { state } = this.getState();
    const assets = this.resolveAssets();
    if (!assets?.isReady()) return null;
    return {
      target,
      polygons: state.polygons,
      masks: this.getMasks(assets, settings),
      clip: settings.clip,
      area,
      protectBoundary,
      spill,
      grass,
    };
  }

  private toPreview(
    result: TextureFillResult,
    settings: T,
    grass = false,
  ): FillPreview {
    if (result.error) return failedFill(result.error);
    if (!result.placements.length)
      return grass
        ? { pictures: [] }
        : failedFill("No artwork fits this area.");
    return {
      pictures: result.placements.map((placement) =>
        this.createPicture(placement, settings),
      ),
    };
  }

  async previewSelectedPolygon(
    target: Polygon,
    settings: T,
    area: FillArea,
    protectBoundary: boolean,
    signal: AbortSignal,
  ): Promise<FillPreview> {
    const request = this.getRequest(target, settings, area, protectBoundary);
    if (!request) return failedFill("The active LGR is still loading.");
    return this.toPreview(await requestRegionFill(request, signal), settings);
  }

  private previewPolygon(
    target: Polygon,
    settings: T,
    area?: FillArea,
    protectBoundary = false,
    spill: FillSpill = "none",
    immediate = false,
    grass?: ArtworkGrassRegion,
  ): FillPreview {
    const { state } = this.getState();
    const assets = this.resolveAssets();
    if (!assets?.isReady())
      return failedFill("The active LGR is still loading.");
    const { distance, clip } = settings;
    const material = this.materialKey(settings);
    const cached = this.cached;
    if (
      cached?.target === target &&
      cached.grass === grass &&
      cached.area === area &&
      cached.protectBoundary === protectBoundary &&
      cached.polygons === state.polygons &&
      cached.assets === assets &&
      cached.material === material &&
      cached.distance === distance &&
      cached.spill === spill &&
      cached.clip === clip &&
      !(immediate && cached.preview.pending)
    )
      return cached.preview;

    this.pending?.abort();
    this.pending = undefined;
    const entry = {
      grass,
      target,
      area,
      protectBoundary,
      polygons: state.polygons,
      assets,
      material,
      distance,
      spill,
      clip,
      preview: { pictures: [], pending: true } as FillPreview,
    };
    this.cached = entry;
    try {
      const request = this.getRequest(
        target,
        settings,
        area,
        protectBoundary,
        spill,
        grass,
      );
      if (!request) {
        entry.preview = failedFill("The active LGR is still loading.");
      } else if (immediate) {
        // Touch and direct clicks need to work even without a hover preview.
        entry.preview = this.toPreview(
          generateRegionFill(request),
          settings,
          !!grass,
        );
      } else {
        const controller = new AbortController();
        this.pending = controller;
        const finish = (preview: FillPreview) => {
          if (controller.signal.aborted || this.cached !== entry) return;
          this.pending = undefined;
          entry.preview = preview;
          // Notify the canvas and tool info that the current preview is ready.
          const activeId = this.getState().state.activeToolId;
          if (activeId === "texture" || activeId === "color")
            this.getState().state.actions.setToolState(activeId, {});
          this.onPreviewReady();
        };
        void requestRegionFill(request, controller.signal).then(
          (result) => finish(this.toPreview(result, settings, !!grass)),
          () => finish(failedFill("Could not fill this area.")),
        );
      }
    } catch {
      entry.preview = failedFill("Could not fill this area.");
    }
    return entry.preview;
  }

  commitArea(
    settings: T,
    position: Position,
    grassOptions?: AutoGrassOptions,
  ): boolean {
    const { state } = this.getState();
    const preview = this.previewArea(settings, position, grassOptions, true);
    if (!preview?.pictures.length || preview.error) return false;
    this.edit(this.fillAction, () =>
      state.actions.setPictures([...state.pictures, ...preview.pictures]),
    );
    return true;
  }

  areaOverlays(
    settings: T,
    position?: Position,
    grassOptions?: AutoGrassOptions,
  ): WorldRenderOverlayItem[] {
    const { state } = this.getState();
    if (!this.previewArea(settings, position, grassOptions) || !this.region)
      return [];
    return (
      grassOptions !== undefined
        ? (this.grass?.region?.area ?? [])
        : this.region.area
    ).flatMap((polygon) =>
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
