import type { LgrAssets } from "~/components/lgr-assets";
import { uiColors } from "~/editor/constants";
import type { Picture, Polygon, Position } from "~/editor/elma-types";
import type { EventContext } from "~/editor/helpers/event-handler";
import type { EditorHistoryActionKind } from "~/editor/history/editor-history-actions";
import type { WorldRenderOverlayItem } from "~/editor/render/world-scene";
import { EOL_LEVEL_LIMITS } from "~/editor/helpers/level-limits";
import {
  buildFillPenalty,
  nearestFillEdge,
  polygonFillTarget,
  resolveFillTarget,
  sameFillEdge,
  type FillSettings,
  type FillTarget,
} from "~/editor/helpers/fill-target";
import {
  generateTextureFill,
  type FillMask,
  type FillPlacement,
} from "~/editor/helpers/texture-fill";
import { Tool } from "./tool-interface";

export type ArtworkFillState = Pick<Picture, "distance" | "clip"> &
  FillSettings;
type FillPreview = { pictures: Picture[]; error?: string };

export abstract class ArtworkFillTool<
  T extends ArtworkFillState,
> extends Tool<T> {
  private resolveAssets: () => LgrAssets | null = () => null;
  private target?: FillTarget;
  private polygons?: Polygon[];
  private cached?: {
    target: FillTarget;
    polygons: Polygon[];
    assets: LgrAssets;
    material: string;
    distance: number;
    clip: number;
    strategy: FillSettings["strategy"];
    edges: FillSettings["protectedEdges"];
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
    this.polygons = undefined;
    this.getState().setToolState({
      protecting: false,
      protectedEdges: undefined,
    } as Partial<T>);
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

  private nearestEdge(point: Position) {
    const { state } = this.getState();
    return nearestFillEdge(
      point,
      state.polygons,
      14 / Math.max(state.zoom, 1e-6),
    );
  }

  getFillPreview(position?: Position): FillPreview | null {
    const { state, toolState } = this.getState();
    if (
      (!position && !state.mouseOnCanvas) ||
      !toolState ||
      !this.geometryVisible() ||
      toolState.protecting
    )
      return null;
    try {
      const previous =
        this.polygons === state.polygons ? this.target : undefined;
      this.polygons = state.polygons;
      this.target =
        resolveFillTarget(
          position ?? state.mousePosition,
          state.polygons,
          state.zoom,
          toolState,
          previous,
        ) ?? undefined;
      if (!this.target) return null;
      const preview = this.previewTarget(this.target, toolState);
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

  previewPolygon(polygon: Polygon, toolState: T): FillPreview {
    return this.previewTarget(polygonFillTarget(polygon), toolState);
  }

  private previewTarget(target: FillTarget, settings: T): FillPreview {
    const { state } = this.getState();
    const assets = this.resolveAssets();
    if (!assets?.isReady())
      return { pictures: [], error: "LGR assets are loading." };
    const { distance, clip, strategy = "smart", protectedEdges } = settings;
    const material = this.materialKey(settings);
    const cached = this.cached;
    if (
      cached?.target === target &&
      cached.polygons === state.polygons &&
      cached.assets === assets &&
      cached.material === material &&
      cached.distance === distance &&
      cached.clip === clip &&
      cached.strategy === strategy &&
      cached.edges === protectedEdges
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
        strategy,
        protectedEdges ?? [],
        padding,
      );
      const result = generateTextureFill(target.source, masks, {
        area: target.area,
        penalty,
        strategy,
      });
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
      strategy,
      edges: protectedEdges,
      preview,
    };
    return preview;
  }

  onPointerDown(event: PointerEvent, context: EventContext): boolean {
    if (event.button !== 0) return false;
    const { state, toolState, setToolState } = this.getState();
    if (toolState?.protecting && this.geometryVisible()) {
      const hit = this.nearestEdge(context.worldPos);
      if (hit) {
        const edges = toolState.protectedEdges ?? [];
        const existing = edges.some((edge) => sameFillEdge(edge, hit.edge));
        setToolState({
          protectedEdges: existing
            ? edges.filter((edge) => !sameFillEdge(edge, hit.edge))
            : [...edges, hit.edge],
        } as Partial<T>);
      }
      return true;
    }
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
    const { state, toolState } = this.getState();
    if (toolState?.protecting)
      return this.nearestEdge(state.mousePosition)
        ? "crosshair"
        : "not-allowed";
    return this.getFillPreview()?.pictures.length ? "crosshair" : "not-allowed";
  }

  getDrafts() {
    return {
      pictures: this.getFillPreview()?.pictures ?? [],
      showPictureBounds: false,
    };
  }

  getWorldOverlays(): WorldRenderOverlayItem[] {
    const { state, toolState } = this.getState();
    if (!this.geometryVisible() || !toolState) return [];
    const overlays: WorldRenderOverlayItem[] = [];
    if (toolState.protecting && state.mouseOnCanvas) {
      const hover = this.nearestEdge(state.mousePosition);
      if (hover)
        overlays.push({
          type: "line",
          ...hover.edge,
          color: uiColors.boundsSelected,
          width: 3 / state.zoom,
          layer: "top",
        });
    } else if (this.getFillPreview() && this.target) {
      for (const polygon of this.target.area) {
        for (const points of polygon)
          overlays.push({
            type: "polyline",
            points,
            closed: true,
            color: uiColors.boundsSelected,
            width: 1 / state.zoom,
            layer: "top",
          });
      }
    }
    for (const edge of toolState.protectedEdges ?? [])
      overlays.push({
        type: "line",
        ...edge,
        color: "#f59e0b",
        width: 3 / state.zoom,
        layer: "top",
      });
    return overlays;
  }
}
