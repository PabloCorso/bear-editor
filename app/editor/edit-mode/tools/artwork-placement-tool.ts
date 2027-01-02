import type { TextureFillTool } from "./texture-fill-tool";
import type { SceneryFillTool } from "./scenery-fill-tool";
import type { EditorStore } from "~/editor/editor-store";
import type { Picture, Position } from "~/editor/elma-types";
import type { EventContext } from "~/editor/helpers/event-handler";
import { EOL_LEVEL_LIMITS } from "~/editor/helpers/level-limits";
import { ELMA_PIXEL_SCALE, uiColors } from "~/editor/constants";
import type { WorldRenderOverlayItem } from "~/editor/render/world-scene";
import { Tool, type PlacementPropertiesMenuState } from "./tool-interface";
import type { EditorHistoryActionKind } from "~/editor/history/editor-history-actions";
import {
  getAlignedArtworkPosition,
  isClosedArtworkStroke,
  sampleArtworkStroke,
  strokeDistance as distance,
} from "~/editor/helpers/artwork-stroke";
import {
  nextPictureClip,
  normalizeDistance,
  PICTURE_DISTANCE_STEP,
} from "~/editor/helpers/picture-properties";
import { adjustAutoGrassOptions } from "~/editor/helpers/auto-grass";
import { nextFillSpill } from "~/editor/helpers/fill-spill";
import { getAdjustmentDelta } from "../toolbars/keyboard-shortcuts";
import { placementAnchors } from "~/editor/helpers/placement-anchor";

export type ArtworkMode = "stamp" | "line" | "draw" | "fill" | "grass";
export const artworkModes = [
  { value: "stamp", label: "Single" },
  { value: "line", label: "Line" },
  { value: "draw", label: "Draw" },
  { value: "fill", label: "Fill" },
  { value: "grass", label: "Grass" },
] as const;
export const DEFAULT_ARTWORK_SPACING = 8;
export const MIN_ARTWORK_SPACING = 1;
export const MAX_ARTWORK_SPACING = 2000;
export const DEFAULT_ARTWORK_OFFSET = 0;
export const MIN_ARTWORK_OFFSET = -2000;
export const MAX_ARTWORK_OFFSET = 2000;

type ArtworkProperties = Pick<Picture, "distance" | "clip">;
export type ArtworkChoice = ArtworkProperties &
  (
    | { name: string; texture?: never; mask?: never }
    | { texture: string; mask: string; name?: never }
  );

export type ArtworkPlacementState = PlacementPropertiesMenuState &
  ArtworkProperties & {
    mode?: ArtworkMode;
    spacing?: number;
    offset?: number;
    stroke?: Position[];
    alternateArtwork?: ArtworkChoice[];
    reverseStacking?: boolean;
  };

export function isArtworkStrokeMode(mode?: ArtworkMode) {
  return mode === "line" || mode === "draw";
}

/** The primary artwork stays in the existing tool fields. */
export function getArtworkChoices<T extends ArtworkPlacementState>(
  state: T,
): T[] {
  return [
    state,
    ...(isArtworkStrokeMode(state.mode)
      ? (state.alternateArtwork ?? [])
      : []
    ).map((choice) => ({
      ...state,
      ...choice,
    })),
  ];
}

/** A single selection clears alternates; empty selections leave the current choice intact. */
export function artworkSelectionPatch<T extends ArtworkChoice>(choices: T[]) {
  const [primary, ...rest] = choices;
  return primary
    ? { ...primary, alternateArtwork: rest.length ? rest : undefined }
    : undefined;
}

export function artworkSettingsByKey<T extends ArtworkProperties>(
  choices: T[],
  key: (choice: T) => string,
) {
  return Object.fromEntries(
    choices.map((choice) => [
      key(choice),
      { distance: choice.distance, clip: choice.clip },
    ]),
  );
}

export function pruneArtworkAlternates(
  state: ArtworkPlacementState,
  allowed: (choice: ArtworkChoice) => boolean,
) {
  const current = state.alternateArtwork;
  if (!current) return;
  const next = isArtworkStrokeMode(state.mode) ? current.filter(allowed) : [];
  if (current.length !== next.length)
    return { alternateArtwork: next.length ? next : undefined };
}

type ArtworkPropertyChoice = ArtworkProperties &
  Partial<Pick<Picture, "name" | "texture" | "mask">>;

/** Apply absolute or relative placement properties to the matching choices. */
export function artworkPropertiesPatch(
  state: ArtworkPlacementState | undefined,
  patch:
    | Partial<ArtworkProperties>
    | ((choice: ArtworkPropertyChoice) => Partial<ArtworkProperties>),
  matches: (choice: ArtworkPropertyChoice) => boolean = () => true,
) {
  const update = (choice: ArtworkPropertyChoice) =>
    matches(choice)
      ? typeof patch === "function"
        ? patch(choice)
        : patch
      : {};
  return {
    ...(state ? update(state) : typeof patch === "function" ? {} : patch),
    alternateArtwork: state?.alternateArtwork?.map((choice) => ({
      ...choice,
      ...update(choice),
    })),
  };
}

export function artworkDistancePatch(
  state: ArtworkPlacementState,
  delta: number,
) {
  return artworkPropertiesPatch(state, ({ distance }) => ({
    distance: normalizeDistance(distance + delta * PICTURE_DISTANCE_STEP),
  }));
}

export function adjustArtworkSpacing(
  spacing: number | undefined,
  delta: number,
) {
  return Math.max(
    MIN_ARTWORK_SPACING,
    Math.min(MAX_ARTWORK_SPACING, (spacing ?? DEFAULT_ARTWORK_SPACING) + delta),
  );
}

export function adjustArtworkOffset(offset: number | undefined, delta: number) {
  return Math.max(
    MIN_ARTWORK_OFFSET,
    Math.min(MAX_ARTWORK_OFFSET, (offset ?? DEFAULT_ARTWORK_OFFSET) + delta),
  );
}

type Dimensions = { width: number; height: number };

export abstract class ArtworkPlacementTool<
  T extends ArtworkPlacementState,
> extends Tool<T> {
  private resolveDimensions: (picture: Picture) => Dimensions | null = () =>
    null;
  private dragging = false;

  constructor(store: EditorStore) {
    super(store);
  }
  protected abstract createPicture(
    toolState: T,
    position: Position,
  ): Picture | null;
  protected abstract readonly placementAction: EditorHistoryActionKind;

  setPictureDimensionsResolver(
    resolver: (picture: Picture) => Dimensions | null,
  ) {
    this.resolveDimensions = resolver;
  }
  clear() {
    const id =
      this.meta.id === "texture"
        ? "textureFill"
        : this.meta.id === "color"
          ? "colorFill"
          : undefined;
    if (id) this.getState().state.actions.getTool(id)?.clear?.();
    this.dragging = false;
    this.getState().setToolState({
      stroke: undefined,
      propertiesMenu: undefined,
    } as Partial<T>);
  }
  onDeactivate() {
    this.clear();
  }
  isInteracting() {
    return !!this.getState().toolState?.stroke?.length;
  }

  private getFillContext() {
    const { state, toolState } = this.getState();
    if (toolState?.mode !== "fill" && toolState?.mode !== "grass") return null;
    const id =
      this.meta.id === "texture"
        ? "textureFill"
        : this.meta.id === "color"
          ? "colorFill"
          : undefined;
    const fill =
      id && state.actions.getTool<TextureFillTool | SceneryFillTool>(id);
    const picture = this.createPicture(toolState, state.mousePosition);
    return fill && picture
      ? {
          fill,
          picture,
          grassOptions:
            toolState.mode === "grass" ? state.autoGrassOptions : undefined,
        }
      : null;
  }

  getFillPreview() {
    const context = this.getFillContext();
    if (!context) return null;
    return context.fill.previewArea(
      context.picture,
      this.getState().toolState?.propertiesMenu?.worldPosition,
      context.grassOptions,
    );
  }

  getCursor() {
    if (
      this.getState().toolState?.mode === "fill" ||
      this.getState().toolState?.mode === "grass"
    ) {
      const preview = this.getFillPreview();
      return preview?.pending
        ? "progress"
        : preview?.pictures.length
          ? "crosshair"
          : "not-allowed";
    }
    return undefined;
  }

  onRightClick(event: MouseEvent, context: EventContext) {
    const { state, toolState, setToolState } = this.getState();
    if (toolState?.stroke?.length) {
      this.clear();
      return true;
    }
    if (!toolState || !this.createPicture(toolState, context.worldPos))
      return false;
    state.actions.setToolMenuOpen(false);
    setToolState({
      propertiesMenu: {
        clientPosition: { x: event.clientX, y: event.clientY },
        worldPosition: context.worldPos,
      },
    } as Partial<T>);
    return true;
  }

  onPointerDown(event: PointerEvent, context: EventContext) {
    if (event.button !== 0) return false;
    const { state, toolState, setToolState } = this.getState();
    if (toolState?.propertiesMenu) {
      setToolState({ propertiesMenu: undefined } as Partial<T>);
      return true;
    }
    if (!toolState) return false;
    if (toolState.mode === "fill" || toolState.mode === "grass") {
      const fill = this.getFillContext();
      return (
        fill?.fill.commitArea(
          fill.picture,
          context.worldPos,
          fill.grassOptions,
        ) ?? false
      );
    }
    const point =
      toolState.mode === "draw"
        ? context.worldPos
        : this.snapPosition(context.worldPos, event.altKey);
    const mode = toolState.mode ?? "stamp";
    const picture = this.createPicture(toolState, point);
    if (!picture) return false;
    if (mode === "stamp") {
      this.edit(this.placementAction, () =>
        state.actions.addPicture(this.alignSinglePicture(picture)),
      );
      return true;
    }
    if (!this.resolveDimensions(picture)) return true;
    const stroke = toolState.stroke;
    if (stroke?.length) {
      if (mode === "line") {
        const first = stroke[0];
        const closed = isClosedArtworkStroke(stroke);
        if (!closed) {
          const next =
            stroke.length >= 3 && distance(first, point) * state.zoom <= 8
              ? first
              : point;
          if (distance(stroke[stroke.length - 1], next) > 1e-8)
            setToolState({ stroke: [...stroke, next] } as Partial<T>);
        }
      }
      return true;
    }
    this.dragging = true;
    setToolState({ stroke: [point] } as Partial<T>);
    return true;
  }

  onPointerMove(event: PointerEvent, context: EventContext) {
    const { state, toolState, setToolState } = this.getState();
    const stroke = toolState?.stroke;
    if (
      !this.dragging ||
      !stroke?.length ||
      toolState?.mode === "fill" ||
      toolState?.mode === "grass"
    )
      return false;
    const mode = toolState?.mode;
    const point =
      mode === "draw"
        ? context.worldPos
        : this.snapPosition(context.worldPos, event.altKey);
    if (mode === "line") {
      setToolState({ stroke: [stroke[0], point] } as Partial<T>);
    } else if (
      mode === "draw" &&
      distance(stroke[stroke.length - 1], point) * state.zoom >= 2
    ) {
      setToolState({ stroke: [...stroke, point] } as Partial<T>);
    }
    return true;
  }

  onPointerUp(event: PointerEvent, context: EventContext) {
    if (event.type === "pointercancel") {
      this.clear();
      return true;
    }
    if (!this.dragging) return false;
    this.onPointerMove(event, context);
    const { toolState, setToolState } = this.getState();
    const stroke = toolState?.stroke;
    if (toolState?.mode === "draw" && stroke?.length) {
      const { zoom } = this.getState().state;
      const first = stroke[0];
      const end = context.worldPos;
      const shouldClose =
        stroke.length >= 3 &&
        distance(first, end) * zoom <= 8 &&
        stroke.some((point) => distance(first, point) * zoom > 8);
      if (shouldClose) {
        const points =
          distance(stroke[stroke.length - 1], end) < 1e-8
            ? stroke.slice(0, -1)
            : stroke;
        setToolState({ stroke: [...points, first] } as Partial<T>);
      } else if (distance(stroke[stroke.length - 1], end) > 1e-8) {
        setToolState({ stroke: [...stroke, end] } as Partial<T>);
      }
    } else if (stroke?.length === 2 && distance(stroke[0], stroke[1]) < 1e-8) {
      setToolState({ stroke: [stroke[0]] } as Partial<T>);
    }
    this.dragging = false;
    return true;
  }

  onKeyDown(event: KeyboardEvent) {
    const { state, toolState, setToolState } = this.getState();
    if (
      !toolState ||
      event.metaKey ||
      (event.ctrlKey && !event.getModifierState("AltGraph")) ||
      event.isComposing
    )
      return false;

    const primary = getAdjustmentDelta(event.key, "primary");
    const secondary = getAdjustmentDelta(event.key, "secondary");
    const tertiary = getAdjustmentDelta(event.key, "tertiary");
    const strokeMode = isArtworkStrokeMode(toolState.mode);

    const anchor =
      !event.ctrlKey &&
      !event.altKey &&
      (strokeMode || !toolState.mode || toolState.mode === "stamp")
        ? placementAnchors.find((item) => item.shortcut === event.key)
        : undefined;
    if (anchor) {
      state.actions.setArtworkAnchor(anchor.value);
    } else if (primary) {
      setToolState(artworkDistancePatch(toolState, primary) as Partial<T>);
    } else if (toolState.mode === "grass" && secondary) {
      state.actions.setAutoGrassOptions(
        adjustAutoGrassOptions(state.autoGrassOptions, "depth", secondary),
      );
    } else if (toolState.mode === "grass" && tertiary) {
      state.actions.setAutoGrassOptions(
        adjustAutoGrassOptions(state.autoGrassOptions, "endInset", tertiary),
      );
    } else if (strokeMode && secondary) {
      setToolState({
        spacing: adjustArtworkSpacing(toolState.spacing, secondary),
      } as Partial<T>);
    } else if (strokeMode && tertiary) {
      setToolState({
        offset: adjustArtworkOffset(toolState.offset, tertiary),
      } as Partial<T>);
    } else if (event.altKey || event.ctrlKey) {
      return false;
    } else if (event.key === " ") {
      if (!event.repeat && !event.shiftKey) {
        if (toolState.mode === "fill") {
          state.actions.setFillSpill(nextFillSpill(state.fillSpill));
        } else if (toolState.mode !== "grass") {
          const clip = nextPictureClip(toolState.clip);
          setToolState(
            artworkPropertiesPatch(toolState, { clip }) as Partial<T>,
          );
        }
      }
    } else if (strokeMode && event.key === "Escape" && this.isInteracting()) {
      this.clear();
    } else if (
      strokeMode &&
      event.key === "Enter" &&
      this.isInteracting() &&
      !event.shiftKey
    ) {
      this.commitStroke();
    } else return false;
    event.preventDefault();
    return true;
  }

  private alignSinglePicture(picture: Picture): Picture {
    const size = this.resolveDimensions(picture);
    if (!size) return picture;
    return {
      ...picture,
      position: getAlignedArtworkPosition(
        { point: picture.position },
        size,
        this.getState().state.artworkAnchor,
      ),
    };
  }

  getStrokePreview(points?: Position[]) {
    const { state, toolState } = this.getState();
    const stroke = points ?? toolState?.stroke;
    if (
      !toolState ||
      !stroke?.length ||
      toolState.mode === "fill" ||
      toolState.mode === "grass"
    )
      return null;
    const artwork: { picture: Picture; size: Dimensions }[] = [];
    for (const choice of getArtworkChoices(toolState)) {
      const picture = this.createPicture(choice, stroke[0]);
      const size = picture && this.resolveDimensions(picture);
      if (!picture || !size)
        return { pictures: [], error: "Artwork is unavailable" };
      artwork.push({ picture, size });
    }
    const step =
      (toolState.spacing ?? DEFAULT_ARTWORK_SPACING) * ELMA_PIXEL_SCALE;
    const offset =
      (toolState.offset ?? DEFAULT_ARTWORK_OFFSET) * ELMA_PIXEL_SCALE;
    const remaining = Math.max(
      0,
      EOL_LEVEL_LIMITS.pictures - state.pictures.length,
    );
    const samples = sampleArtworkStroke(
      stroke,
      step,
      toolState.mode ?? "line",
      remaining + 2,
    );
    const pictures = samples.slice(0, remaining).map((sample, index) => {
      const { picture, size } = artwork[index % artwork.length];
      return {
        ...picture,
        position: getAlignedArtworkPosition(
          sample,
          size,
          state.artworkAnchor,
          offset,
        ),
      };
    });
    // At equal distance and clipping, earlier pictures are rendered on top.
    if (artwork.length > 1 && toolState.reverseStacking) pictures.reverse();
    return {
      pictures,
      error: samples.length > remaining ? "Picture limit exceeded" : undefined,
    };
  }

  commitStroke() {
    const preview = this.getStrokePreview();
    if (!preview?.pictures.length || preview.error || this.dragging) return;
    const { state } = this.getState();
    this.edit(this.placementAction, () =>
      state.actions.setPictures([...state.pictures, ...preview.pictures]),
    );
    this.clear();
  }

  getDrafts() {
    const { state, toolState } = this.getState();
    if (!toolState) return {};
    if (toolState.mode === "fill" || toolState.mode === "grass")
      return {
        pictures: this.getFillPreview()?.pictures ?? [],
        showPictureBounds: false,
      };
    if (toolState.stroke?.length)
      return {
        pictures: this.getStrokePreview()?.pictures ?? [],
      };
    if (!state.mouseOnCanvas && !toolState.propertiesMenu) return {};
    const cursor =
      toolState.propertiesMenu?.worldPosition ?? state.mousePosition;
    const point =
      toolState.mode === "draw" ? cursor : this.snapPosition(cursor);
    if (toolState.mode && toolState.mode !== "stamp")
      return { pictures: this.getStrokePreview([point])?.pictures ?? [] };
    const picture = this.createPicture(toolState, point);
    return picture ? { pictures: [this.alignSinglePicture(picture)] } : {};
  }

  getWorldOverlays(): WorldRenderOverlayItem[] {
    const { state, toolState } = this.getState();
    if (toolState?.mode === "fill" || toolState?.mode === "grass") {
      const context = this.getFillContext();
      return (
        context?.fill.areaOverlays(
          context.picture,
          toolState.propertiesMenu?.worldPosition,
          context.grassOptions,
        ) ?? []
      );
    }
    const stroke = toolState?.stroke;
    if (!stroke?.length) return [];
    return [
      {
        type: "polyline",
        points: stroke,
        color: uiColors.boundsSelected,
        width: 1 / state.zoom,
        layer: "top",
      },
      ...(toolState?.mode === "line"
        ? stroke
        : [stroke[0], stroke[stroke.length - 1]]
      ).map((point) => ({
        type: "rect" as const,
        position: { x: point.x - 3 / state.zoom, y: point.y - 3 / state.zoom },
        width: 6 / state.zoom,
        height: 6 / state.zoom,
        strokeColor: uiColors.boundsSelected,
        fillColor: uiColors.vertexDraftPointFill,
        lineWidth: 1 / state.zoom,
        layer: "top" as const,
      })),
    ];
  }
}
