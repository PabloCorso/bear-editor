import { pointSegmentDistance } from "~/editor/helpers/level-topology";
import { EOL_LEVEL_LIMITS } from "~/editor/helpers/level-limits";
import type { LgrAssets } from "~/components/lgr-assets";
import { ELMA_PIXEL_SCALE, uiColors, uiStrokeWidths } from "~/editor/constants";
import {
  Clip,
  type Picture,
  type Polygon,
  type Position,
} from "~/editor/elma-types";
import type { EventContext } from "~/editor/helpers/event-handler";
import { isPointInPolygon } from "~/editor/helpers/polygon-helpers";
import { findPolygonEdgeNearPosition } from "~/editor/helpers/selection-helpers";
import {
  generateTextureFill,
  polygonArea,
} from "~/editor/helpers/texture-fill";
import { defaultTools } from "./default-tools";
import { defaultPictureState } from "./picture-tool";
import {
  planColorFill,
  type ColorFillQuality,
} from "~/editor/helpers/color-fill";
import { isPictureLayerVisible } from "~/editor/picture-layer-visibility";
import type { WorldRenderOverlayItem } from "~/editor/render/world-scene";
import type { SelectTool } from "./select-tool";
import { Tool } from "./tool-interface";

export type SceneryFillToolState = Pick<
  Picture,
  "name" | "distance" | "clip"
> & {
  region?: { vertices: Position[]; closed: boolean; preferredEdge?: number };
  quality?: ColorFillQuality;
};
type FillPreview = { pictures: Picture[]; error?: string; warning?: string };

/** Repeat ordinary picture/color tiles across a polygon.
 * Elma has no arbitrary polygon-clipped picture primitive; boundary tiles may spill.
 */
export abstract class SceneryFillTool extends Tool<SceneryFillToolState> {
  protected resolveAssets: () => LgrAssets | null = () => null;
  private cached?: {
    polygon: Polygon;
    assets: LgrAssets;
    name: string;
    distance: number;
    clip: number;
    preview: FillPreview;
  };

  setAssetsResolver(resolver: () => LgrAssets | null) {
    this.resolveAssets = resolver;
  }

  onActivate() {
    const { toolState, setToolState } = this.getState();
    if (!toolState) {
      setToolState({
        name:
          this.meta.id === defaultTools.pictureFill.id
            ? defaultPictureState.name
            : "",
        distance: defaultPictureState.distance,
        clip: defaultPictureState.clip,
      });
    }
  }

  clear() {
    this.cached = undefined;
  }

  onDeactivate() {
    this.clear();
  }

  getFillPreview(position?: Position): FillPreview | null {
    const { state, toolState } = this.getState();
    if ((!position && !state.mouseOnCanvas) || !toolState) return null;
    if (
      !state.levelVisibility.showPolygons &&
      !state.levelVisibility.showGroundBounds
    )
      return null;
    if (!toolState.name)
      return { pictures: [], error: "Choose a picture or color." };
    const point = position ?? state.mousePosition;
    const candidates = state.polygons.filter(
      (polygon) => !polygon.grass && polygon.vertices.length >= 3,
    );
    const polygon =
      candidates
        .filter((item) => isPointInPolygon(point, item.vertices))
        .sort((a, b) => polygonArea(a.vertices) - polygonArea(b.vertices))[0] ??
      findPolygonEdgeNearPosition(point, candidates);
    return polygon ? this.previewPolygon(polygon, toolState) : null;
  }

  previewPolygon(
    polygon: Polygon,
    toolState: SceneryFillToolState,
  ): FillPreview {
    const assets = this.resolveAssets();
    if (!assets?.isReady())
      return { pictures: [], error: "LGR assets are loading." };
    const sprite = assets.getSpritePixels(toolState.name);
    if (!sprite)
      return { pictures: [], error: "This picture is missing from the LGR." };
    if (sprite.width <= 0 || sprite.height <= 0)
      return { pictures: [], error: "This picture has no visible size." };
    const { name, distance, clip } = toolState;
    if (
      this.cached?.polygon === polygon &&
      this.cached.assets === assets &&
      this.cached.name === name &&
      this.cached.distance === distance &&
      this.cached.clip === clip
    )
      return this.cached.preview;

    const width = sprite.width * ELMA_PIXEL_SCALE;
    const height = sprite.height * ELMA_PIXEL_SCALE;
    // The tile footprint (not the opacity outline) defines repeated-picture coverage.
    const result = generateTextureFill(polygon, [
      {
        mask: name,
        width,
        height,
        core: { minX: 0, minY: 0, maxX: width, maxY: height },
      },
    ]);
    const preview: FillPreview = {
      error: result.error,
      pictures: result.placements.map(({ position }) => ({
        name,
        texture: "",
        mask: "",
        distance,
        clip,
        position,
      })),
    };
    this.cached = { polygon, assets, name, distance, clip, preview };
    return preview;
  }

  onPointerDown(event: PointerEvent, context: EventContext): boolean {
    if (event.button !== 0) return false;
    const preview = this.getFillPreview(context.worldPos);
    if (!preview?.pictures.length || preview.error) return false;
    const { state } = this.getState();
    if (
      state.pictures.length + preview.pictures.length >
      EOL_LEVEL_LIMITS.pictures
    )
      return false;
    this.edit(
      this.meta.id === defaultTools.colorFill.id
        ? "color.fill"
        : "picture.fill",
      () => state.actions.setPictures([...state.pictures, ...preview.pictures]),
    );
    return true;
  }

  getCursor(): string {
    return this.getFillPreview()?.pictures.length ? "crosshair" : "not-allowed";
  }

  getDrafts() {
    return {
      pictures: this.getFillPreview()?.pictures ?? [],
      showPictureBounds: false,
    };
  }
}

export class PictureFillTool extends SceneryFillTool {
  readonly meta = defaultTools.pictureFill;
}

export class ColorFillTool extends SceneryFillTool {
  readonly meta = defaultTools.colorFill;
  private regionPlan?: {
    vertices: Position[];
    preferredEdge?: number;
    polygons: Polygon[];
    budget: number;
    clip: Clip;
    quality: ColorFillQuality;
    width: number;
    height: number;
    result: ReturnType<typeof planColorFill>;
  };

  startRegion({ name, distance, clip }: SceneryFillToolState) {
    const { state, setToolState } = this.getState();
    setToolState({ name, distance, clip });
    state.actions.activateTool(this.meta.id, "region");
  }

  onActivate(variant?: string) {
    super.onActivate();
    this.getState().setToolState({
      region:
        variant === "region" ? { vertices: [], closed: false } : undefined,
    });
  }

  clear() {
    super.clear();
    this.regionPlan = undefined;
    const { toolState, setToolState } = this.getState();
    if (toolState?.region)
      setToolState({ region: { vertices: [], closed: false } });
  }

  onDeactivate() {
    super.clear();
    this.regionPlan = undefined;
    this.getState().setToolState({ region: undefined });
  }

  getFillPreview(position?: Position): FillPreview | null {
    const { toolState } = this.getState();
    if (!toolState?.region) return super.getFillPreview(position);
    const { region } = toolState;
    return region.closed
      ? this.previewOutline(region.vertices, toolState, region.preferredEdge)
      : null;
  }

  previewPolygon(
    polygon: Polygon,
    toolState: SceneryFillToolState,
  ): FillPreview {
    return this.previewOutline(polygon.vertices, toolState);
  }

  private previewOutline(
    vertices: Position[],
    { name, distance, clip, quality = "edge" }: SceneryFillToolState,
    preferredEdge?: number,
  ): FillPreview {
    const { state } = this.getState();
    const sprite = this.resolveAssets()?.getSpritePixels(name);
    if (!sprite)
      return { pictures: [], error: "This color is missing from the LGR." };
    const width = sprite.width * ELMA_PIXEL_SCALE;
    const height = sprite.height * ELMA_PIXEL_SCALE;
    const budget = EOL_LEVEL_LIMITS.pictures - state.pictures.length;
    const previous = this.regionPlan;
    if (
      previous?.vertices !== vertices ||
      previous.preferredEdge !== preferredEdge ||
      previous.polygons !== state.polygons ||
      previous.budget !== budget ||
      previous.clip !== clip ||
      previous.quality !== quality ||
      previous.width !== width ||
      previous.height !== height
    ) {
      this.regionPlan = {
        vertices,
        preferredEdge,
        polygons: state.polygons,
        clip,
        quality,
        width,
        height,
        budget,
        result: planColorFill(
          vertices,
          state.polygons,
          width,
          height,
          clip,
          quality,
          budget,
          preferredEdge,
        ),
      };
    }
    const result = this.regionPlan!.result;
    const pictures = result.positions.map(
      (position): Picture => ({
        position,
        name,
        texture: "",
        mask: "",
        distance,
        clip,
      }),
    );
    return {
      pictures,
      error: result.error,
      warning:
        pictures.length &&
        !isPictureLayerVisible(state.pictureLayerVisibility, pictures[0])
          ? "This color is hidden at this distance."
          : undefined,
    };
  }

  onPointerDown(event: PointerEvent, context: EventContext): boolean {
    const { state, toolState, setToolState } = this.getState();
    const region = toolState?.region;
    if (!region) return super.onPointerDown(event, context);
    if (event.button !== 0) return false;
    if (region.closed) {
      let closest = 8 / state.zoom;
      let preferredEdge: number | undefined;
      region.vertices.forEach((point, index) => {
        const end = region.vertices[(index + 1) % region.vertices.length];
        const distance = pointSegmentDistance(context.worldPos, point, end);
        if (distance <= closest) {
          closest = distance;
          preferredEdge = index;
        }
      });
      if (preferredEdge !== undefined)
        setToolState({
          region: {
            ...region,
            preferredEdge:
              preferredEdge === region.preferredEdge
                ? undefined
                : preferredEdge,
          },
        });
      return true;
    }
    const position = this.snapPosition(context.worldPos, event.altKey);
    const first = region.vertices[0];
    if (
      first &&
      region.vertices.length >= 3 &&
      Math.hypot(first.x - context.worldPos.x, first.y - context.worldPos.y) *
        state.zoom <=
        10
    ) {
      this.closeRegion();
    } else {
      const last = region.vertices.at(-1);
      if (!last || last.x !== position.x || last.y !== position.y)
        setToolState({
          region: { vertices: [...region.vertices, position], closed: false },
        });
    }
    return true;
  }

  closeRegion() {
    const { toolState, setToolState } = this.getState();
    const region = toolState?.region;
    if (region && !region.closed && region.vertices.length >= 3)
      setToolState({ region: { ...region, closed: true } });
  }

  editOutline() {
    const { toolState, setToolState } = this.getState();
    if (toolState?.region?.closed)
      setToolState({ region: { ...toolState.region, closed: false } });
  }

  applyRegion() {
    const { state } = this.getState();
    const preview = this.getFillPreview();
    if (!preview?.pictures.length || preview.error) return;
    this.edit("color.fill", () => {
      state.actions.setPictures([...state.pictures, ...preview.pictures]);
      state.actions.activateTool("select");
      state.actions
        .getTool<SelectTool>("select")
        ?.selectPlacedPictures(preview.pictures);
    });
  }

  onKeyDown(event: KeyboardEvent): boolean {
    const { state, toolState, setToolState } = this.getState();
    const region = toolState?.region;
    if (!region) return false;
    if (event.key === "Enter") {
      if (!event.repeat) {
        if (region.closed) this.applyRegion();
        else this.closeRegion();
      }
    } else if (event.key === "Backspace" && !region.closed) {
      setToolState({
        region: { vertices: region.vertices.slice(0, -1), closed: false },
      });
    } else if (event.key === "Escape") {
      if (region.vertices.length) this.clear();
      else state.actions.activateTool("color");
    } else return false;
    event.preventDefault();
    return true;
  }

  getCursor() {
    const region = this.getState().toolState?.region;
    return region
      ? region.closed
        ? "default"
        : "crosshair"
      : super.getCursor();
  }

  getDrafts() {
    if (!this.getState().toolState?.region) return super.getDrafts();
    return {
      pictures: this.getFillPreview()?.pictures ?? [],
      previewPicturesAsPlaced: true,
      showPictureBounds: false,
    };
  }

  getWorldOverlays(): WorldRenderOverlayItem[] {
    const { state, toolState } = this.getState();
    const region = toolState?.region;
    if (!region?.vertices.length) return [];
    const { vertices, closed } = region;
    const points =
      !closed && state.mouseOnCanvas
        ? [...vertices, this.snapPosition(state.mousePosition)]
        : vertices;
    const width = uiStrokeWidths.boundsIdleScreen / state.zoom;
    return [
      {
        type: "polyline",
        points,
        closed,
        color: uiColors.boundsIdle,
        width,
        layer: "top",
      },
      ...(closed && region.preferredEdge !== undefined
        ? [
            {
              type: "line" as const,
              from: vertices[region.preferredEdge],
              to: vertices[(region.preferredEdge + 1) % vertices.length],
              color: uiColors.gravityArrow,
              width: width * 3,
              layer: "top" as const,
            },
          ]
        : []),
      ...vertices.map(
        (center): WorldRenderOverlayItem => ({
          type: "circle",
          center,
          radius: 3 / state.zoom,
          strokeColor: uiColors.boundsIdle,
          lineWidth: width,
          layer: "top",
        }),
      ),
    ];
  }
}
