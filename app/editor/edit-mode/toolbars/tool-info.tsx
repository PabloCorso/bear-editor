import {
  ArrowsDownUpIcon,
  CheckIcon,
  XIcon,
} from "@phosphor-icons/react/dist/ssr";
import { Button, IconButton } from "~/components/ui/button";
import {
  allowsFillSpill,
  nextFillSpill,
  toggleFillSpill,
} from "~/editor/helpers/fill-spill";
import {
  adjustAutoGrassOptions,
  autoGrassOptionLimits,
} from "~/editor/helpers/auto-grass";
import { PlacementAnchorControl } from "./picture-properties-toolbar";
import {
  ArtworkPlacementTool,
  artworkModes,
  artworkDistancePatch,
  artworkPropertiesPatch,
  DEFAULT_ARTWORK_SPACING,
  MIN_ARTWORK_SPACING,
  MAX_ARTWORK_SPACING,
  adjustArtworkSpacing,
  DEFAULT_ARTWORK_OFFSET,
  MIN_ARTWORK_OFFSET,
  MAX_ARTWORK_OFFSET,
  adjustArtworkOffset,
} from "../tools/artwork-placement-tool";
import type { PictureToolState } from "../tools/picture-tool";
import {
  MAX_PICTURE_DISTANCE,
  MIN_PICTURE_DISTANCE,
  nextPictureClip,
  pictureClipOptions,
} from "~/editor/helpers/picture-properties";
import { ShapeToolInfo } from "./shape-tool-control";
import {
  isPolygonBooleanTool,
  type PolygonBooleanTool,
} from "../tools/polygon-boolean-tool";
import {
  useEditor,
  useEditorActions,
  useEditorToolState,
  useEditorRegisteredTools,
} from "~/editor/use-editor-store";
import {
  defaultTools,
  materialToolIds,
} from "~/editor/edit-mode/tools/default-tools";
import {
  getPipeToolSettings,
  getDrawEdgeLength,
  DEFAULT_DRAW_EDGE_LENGTH_PX,
  MIN_DRAW_EDGE_LENGTH_PX,
  MAX_DRAW_EDGE_LENGTH_PX,
  canToggleVertexToolDirection,
  getToggledVertexToolState,
  VertexTool,
  type VertexToolState,
} from "~/editor/edit-mode/tools/vertex-tool";
import { ELMA_PIXELS_PER_WORLD_UNIT } from "~/editor/constants";
import {
  CanvasTipGroup,
  CanvasTipSections,
  CanvasTipSection,
  CanvasTipSegment,
  CanvasTipNumberControl,
  CanvasTipKey,
  CanvasTipKeyButton,
} from "./canvas-tip";
import { TransformMeasurements } from "./transform-measurements";
import type {
  SelectTool,
  SelectToolState,
} from "~/editor/edit-mode/tools/select-tool";
import { useAlternateModifier, useModifier } from "~/utils/misc";
import {
  DEFAULT_ROLLER_COASTER_WIDTH,
  DEFAULT_ROLLER_COASTER_FRAME_WIDTH_PX,
  MIN_ROLLER_COASTER_WIDTH,
  MAX_ROLLER_COASTER_WIDTH,
} from "~/editor/helpers/roller-coaster";
import {
  DEFAULT_CUT_CONNECT_WIDTH_PX,
  MIN_CUT_CONNECT_WIDTH_PX,
  MAX_CUT_CONNECT_WIDTH_PX,
} from "~/editor/helpers/cut-and-connect";

import {
  DEFAULT_PIPE_WIDTH_PX,
  MIN_PIPE_WIDTH_PX,
  MAX_PIPE_WIDTH_PX,
  DEFAULT_PIPE_APPLE_DISTANCE,
  PIPE_APPLE_DISTANCE_STEP,
  MAX_PIPE_APPLE_DISTANCE,
  DEFAULT_PIPE_APPLE_COUNT,
  MAX_PIPE_APPLE_COUNT,
} from "~/editor/helpers/pipe";

import {
  FRAME_MODE_LABELS,
  DEFAULT_FRAME_WIDTH_PX,
  MIN_FRAME_WIDTH_PX,
  MAX_FRAME_WIDTH_PX,
} from "~/editor/helpers/frame";
import {
  DEFAULT_SMOOTH_AMOUNT,
  MIN_SMOOTH_AMOUNT,
  MAX_SMOOTH_AMOUNT,
  DEFAULT_SMOOTH_VERTEX_OFFSET,
  MIN_SMOOTH_VERTEX_OFFSET,
  MAX_SMOOTH_VERTEX_OFFSET,
} from "~/editor/helpers/smooth";

const canvasTipToggleClassName =
  "aria-pressed:border-primary h-5 rounded border border-separator px-1.5 py-0 text-[11px] text-primary aria-pressed:bg-primary-hover/50";

export function ToolInfo() {
  const polygonStatus = useEditor((state) => {
    if (!isPolygonBooleanTool(state.activeToolId)) return null;
    const interaction = state.actions
      .getActiveTool<PolygonBooleanTool>()
      ?.getInteraction();
    const result = interaction?.result;
    if (result?.status === "invalid") return "Cannot process these polygons";
    if (result?.status === "no-overlap") return "Polygons must overlap";
    if (result?.status === "ready" && result.polygons.length === 0) {
      return "Result removes both polygons";
    }
    if (result?.status === "ready" && result.touchingVertices) {
      return "Result has touching vertices";
    }
    return null;
  });
  const modifier = useModifier();
  const alternateModifier = useAlternateModifier() || "Alt";
  const activeToolId = useEditor((state) => state.activeToolId);
  const hasPictures = useEditor((state) => state.pictures.length > 0);
  const hasPolygons = useEditor((state) => state.polygons.length > 0);
  const registeredTools = useEditorRegisteredTools();
  const placement = useEditorToolState<PictureToolState>(activeToolId);
  const { activateTool } = useEditorActions();
  const nextObjectId =
    activeToolId === "apple"
      ? "killer"
      : activeToolId === "killer"
        ? "flower"
        : "apple";
  const objectTip = (
    <CanvasTipSegment>
      Next object
      <CanvasTipKeyButton
        aria-label="Next object"
        title="Next object (Space)"
        onClick={() => activateTool(nextObjectId)}
      >
        space
      </CanvasTipKeyButton>
    </CanvasTipSegment>
  );
  const vertex = useEditorToolState<VertexToolState>("vertex");
  const select = useEditorToolState<SelectToolState>("select");
  useEditor((state) => state.mousePosition);
  useEditor((state) => state.mouseOnCanvas);
  useEditor((state) => state.polygons);
  const options = useEditor((state) => state.autoGrassOptions);
  const artworkAnchor = useEditor((state) => state.artworkAnchor);
  const fillSpill = useEditor((state) => state.fillSpill);
  const {
    getActiveTool,
    setToolState,
    setArtworkAnchor,
    setFillSpill,
    setAutoGrassOptions,
  } = useEditorActions();
  const activeTool = (
    registeredTools.length ? registeredTools : Object.values(defaultTools)
  ).find((tool) => tool.id === activeToolId);
  const toolName = activeTool?.name ?? activeToolId;

  if (activeToolId === "select" && select?.transformMode && select.skewMode) {
    return (
      <CanvasTipGroup
        title={`${toolName} · Skew`}
        aria-label="Active tool info"
      />
    );
  }

  if (activeToolId === "shape") return <ShapeToolInfo />;

  if (activeToolId === "select" && select?.transformMode) {
    return (
      <CanvasTipGroup title="Resize & Rotate" aria-label="Active tool info">
        <CanvasTipSegment>
          Keep proportions
          <CanvasTipKey>{modifier}</CanvasTipKey>
        </CanvasTipSegment>
        <CanvasTipSegment>
          Snap 45°
          <CanvasTipKey>{modifier}</CanvasTipKey>
        </CanvasTipSegment>
        <TransformMeasurements tool={getActiveTool<SelectTool>()} />
      </CanvasTipGroup>
    );
  }

  if (activeToolId === "select") {
    return (
      <CanvasTipGroup title={toolName} aria-label="Active tool info">
        {hasPictures && (
          <CanvasTipSegment>
            Pick behind images
            <CanvasTipKey>Shift + Click</CanvasTipKey>
          </CanvasTipSegment>
        )}
        {hasPolygons && (
          <CanvasTipSegment>
            Select polygon contents
            <CanvasTipKey>{alternateModifier} + Click</CanvasTipKey>
          </CanvasTipSegment>
        )}
        {!!select?.selectedVertices.length && (
          <CanvasTipSegment>
            Slide along edge
            <CanvasTipKey>Shift + Drag</CanvasTipKey>
          </CanvasTipSegment>
        )}
      </CanvasTipGroup>
    );
  }

  if (activeToolId === "apple") {
    return (
      <CanvasTipGroup title={toolName} aria-label="Active tool info">
        {objectTip}
        <CanvasTipSegment>
          Animation
          <CanvasTipKey>1</CanvasTipKey>
          <CanvasTipKey>2</CanvasTipKey>
        </CanvasTipSegment>
        <CanvasTipSegment>
          Gravity
          <CanvasTipKey>N</CanvasTipKey>
          <CanvasTipKey>Shift + arrows</CanvasTipKey>
        </CanvasTipSegment>
      </CanvasTipGroup>
    );
  }

  if (["killer", "flower"].includes(activeToolId)) {
    return (
      <CanvasTipGroup title={toolName} aria-label="Active tool info">
        {objectTip}
      </CanvasTipGroup>
    );
  }

  if (materialToolIds.includes(activeToolId) && placement) {
    const artwork = getActiveTool<ArtworkPlacementTool<PictureToolState>>();
    const fillMode =
      artwork instanceof ArtworkPlacementTool && placement.mode === "fill";
    const grassMode =
      artwork instanceof ArtworkPlacementTool && placement.mode === "grass";
    const strokeMode =
      artwork instanceof ArtworkPlacementTool &&
      (placement.mode === "line" || placement.mode === "draw");
    const strokePreview = strokeMode ? artwork.getStrokePreview() : null;
    const fillPreview = fillMode || grassMode ? artwork.getFillPreview() : null;
    const clipLabel = pictureClipOptions.find(
      (option) => option.value === placement.clip,
    )?.label;
    const artworkProperties = (
      <>
        <CanvasTipNumberControl
          label="Distance"
          labelStyle="hidden"
          accessibleLabel="distance"
          value={placement.distance}
          min={MIN_PICTURE_DISTANCE}
          max={MAX_PICTURE_DISTANCE}
          onAdjust={(delta) =>
            setToolState(activeToolId, artworkDistancePatch(placement, delta))
          }
        />
        {!fillMode && !grassMode && (
          <CanvasTipSegment>
            <span title={`Clipping · ${clipLabel}`}>
              <span aria-hidden="true">{clipLabel?.[0]}</span>
              <span className="sr-only">{clipLabel}</span>
            </span>
            <CanvasTipKeyButton
              aria-label="Change clipping"
              title="Change clipping (Space)"
              onClick={() =>
                setToolState(
                  activeToolId,
                  artworkPropertiesPatch(placement, {
                    clip: nextPictureClip(placement.clip),
                  }),
                )
              }
            >
              space
            </CanvasTipKeyButton>
          </CanvasTipSegment>
        )}
      </>
    );
    const alignment = (
      <CanvasTipSegment>
        <PlacementAnchorControl
          label="Anchor"
          preserveCanvasFocus
          value={artworkAnchor}
          className="h-6"
          onValueChange={setArtworkAnchor}
        />
      </CanvasTipSegment>
    );
    if (strokeMode) {
      return (
        <CanvasTipGroup
          title={`${toolName} · ${artworkModes.find((mode) => mode.value === placement.mode)?.label}`}
          aria-label="Active tool info"
        >
          {artworkProperties}
          <CanvasTipNumberControl
            label="Spacing"
            labelStyle="compact"
            accessibleLabel="spacing"
            priority="secondary"
            value={placement.spacing ?? DEFAULT_ARTWORK_SPACING}
            min={MIN_ARTWORK_SPACING}
            max={MAX_ARTWORK_SPACING}
            onAdjust={(delta) =>
              setToolState(activeToolId, {
                spacing: adjustArtworkSpacing(placement.spacing, delta),
              })
            }
          />
          <CanvasTipNumberControl
            label="Offset"
            labelStyle="compact"
            accessibleLabel="offset"
            description="Moves the anchor to the right of the drawn path (negative: left)."
            value={placement.offset ?? DEFAULT_ARTWORK_OFFSET}
            min={MIN_ARTWORK_OFFSET}
            max={MAX_ARTWORK_OFFSET}
            priority="tertiary"
            onAdjust={(delta) =>
              setToolState(activeToolId, {
                offset: adjustArtworkOffset(placement.offset, delta),
              })
            }
          />
          {!!placement.alternateArtwork?.length && (
            <CanvasTipSegment>
              <IconButton
                size="sm"
                className="size-6 aria-pressed:bg-primary-hover/50"
                aria-label="Reverse stacking order"
                title="Reverse stacking order"
                aria-pressed={!!placement.reverseStacking}
                onPointerDown={(event) => event.preventDefault()}
                onClick={() =>
                  setToolState(activeToolId, {
                    reverseStacking: !placement.reverseStacking,
                  })
                }
              >
                <ArrowsDownUpIcon />
              </IconButton>
            </CanvasTipSegment>
          )}
          {strokePreview && (
            <CanvasTipSegment>
              {strokePreview.error ??
                `${strokePreview.pictures.length} ${strokePreview.pictures.length === 1 ? "item" : "items"}`}
              <IconButton
                size="sm"
                className="size-6"
                aria-label="Apply stroke"
                title="Apply stroke"
                onPointerDown={(event) => event.preventDefault()}
                disabled={
                  !!strokePreview.error || !strokePreview.pictures.length
                }
                onClick={() => artwork.commitStroke()}
              >
                <CheckIcon />
              </IconButton>
              <IconButton
                size="sm"
                className="size-6"
                aria-label="Cancel stroke"
                title="Cancel stroke"
                onPointerDown={(event) => event.preventDefault()}
                onClick={() => artwork.clear()}
              >
                <XIcon />
              </IconButton>
            </CanvasTipSegment>
          )}
          {alignment}
        </CanvasTipGroup>
      );
    }
    return (
      <CanvasTipGroup
        title={
          grassMode
            ? `${toolName} · Grass`
            : fillMode
              ? `${toolName} · Fill`
              : toolName
        }
        aria-label="Active tool info"
      >
        {artworkProperties}
        {grassMode &&
          (
            [
              { field: "depth", label: "Height", priority: "secondary" },
              { field: "endInset", label: "End inset", priority: "tertiary" },
            ] as const
          ).map(({ field, label, priority }) => (
            <CanvasTipNumberControl
              key={field}
              label={label}
              labelStyle="compact"
              accessibleLabel={`grass ${label.toLowerCase()}`}
              value={Math.round(options[field] * ELMA_PIXELS_PER_WORLD_UNIT)}
              {...autoGrassOptionLimits[field]}
              priority={priority}
              onAdjust={(delta) =>
                setAutoGrassOptions(
                  adjustAutoGrassOptions(options, field, delta),
                )
              }
            />
          ))}
        {fillMode && (
          <CanvasTipSegment>
            <span title="Allow fill to overflow into other regions">
              Overflow
            </span>
            {(["inside", "outside"] as const).map((side) => (
              <Button
                key={side}
                type="button"
                size="sm"
                className={canvasTipToggleClassName}
                aria-label={`Allow ${side} overflow`}
                aria-pressed={allowsFillSpill(fillSpill, side)}
                title={
                  side === "inside"
                    ? "Allow overflow into enclosed areas"
                    : "Allow overflow beyond the outer boundary"
                }
                onPointerDown={(event) => event.preventDefault()}
                onClick={() => setFillSpill(toggleFillSpill(fillSpill, side))}
              >
                {side === "inside" ? "Inside" : "Outside"}
              </Button>
            ))}
            <CanvasTipKeyButton
              aria-label="Cycle overflow options"
              title="Cycle overflow options (Space)"
              onClick={() => setFillSpill(nextFillSpill(fillSpill))}
            >
              space
            </CanvasTipKeyButton>
          </CanvasTipSegment>
        )}
        {!fillMode &&
          !grassMode &&
          artwork instanceof ArtworkPlacementTool &&
          alignment}
        {fillPreview && (
          <CanvasTipSegment>
            {fillPreview.pending
              ? "Calculating…"
              : (fillPreview.error ??
                `${fillPreview.pictures.length} ${fillPreview.pictures.length === 1 ? "item" : "items"}`)}
          </CanvasTipSegment>
        )}
      </CanvasTipGroup>
    );
  }

  if (isPolygonBooleanTool(activeToolId)) {
    return (
      <CanvasTipGroup title={toolName} aria-label="Active tool info">
        {activeToolId !== "union" && (
          <CanvasTipSegment>
            {activeToolId === "subtract"
              ? "Second from first"
              : activeToolId === "exclude"
                ? "Keep non-overlapping areas"
                : "Keep overlap"}
          </CanvasTipSegment>
        )}
        {polygonStatus && <CanvasTipSegment>{polygonStatus}</CanvasTipSegment>}
      </CanvasTipGroup>
    );
  }

  if (activeToolId !== "vertex") {
    return <CanvasTipGroup title={toolName} aria-label="Active tool info" />;
  }

  if (vertex?.variant === "rollerCoaster" && !vertex.previewAutoGrassAll) {
    return (
      <CanvasTipSections aria-label="Active tool info">
        <CanvasTipGroup
          title="Roller coaster"
          aria-label="Roller coaster width"
        >
          <CanvasTipNumberControl
            label="Width"
            accessibleLabel="roller coaster width"
            description="1 equals one wheel diameter"
            value={vertex.rollerCoasterWidth ?? DEFAULT_ROLLER_COASTER_WIDTH}
            fractionDigits={2}
            min={MIN_ROLLER_COASTER_WIDTH}
            max={MAX_ROLLER_COASTER_WIDTH}
            onAdjust={(delta) =>
              getActiveTool<VertexTool>()?.adjustRollerCoasterWidth(delta)
            }
          />
        </CanvasTipGroup>
        <CanvasTipSection aria-label="Roller coaster frame thickness">
          <CanvasTipNumberControl
            label="Thickness"
            accessibleLabel="frame thickness"
            value={
              vertex.rollerCoasterFrameWidthPx ??
              DEFAULT_ROLLER_COASTER_FRAME_WIDTH_PX
            }
            min={MIN_FRAME_WIDTH_PX}
            max={MAX_FRAME_WIDTH_PX}
            priority="secondary"
            onAdjust={(delta) =>
              getActiveTool<VertexTool>()?.adjustRollerCoasterFrameWidth(delta)
            }
          />
        </CanvasTipSection>
      </CanvasTipSections>
    );
  }

  if (vertex?.variant === "frame" && !vertex.previewAutoGrassAll) {
    return (
      <CanvasTipSections aria-label="Active tool info">
        <CanvasTipGroup title="Frame" aria-label="Frame width">
          <CanvasTipNumberControl
            label="Width"
            accessibleLabel="frame width"
            value={vertex.frameWidthPx ?? DEFAULT_FRAME_WIDTH_PX}
            min={MIN_FRAME_WIDTH_PX}
            max={MAX_FRAME_WIDTH_PX}
            onAdjust={(delta) =>
              getActiveTool<VertexTool>()?.adjustFrameWidth(delta)
            }
          />
        </CanvasTipGroup>
        <CanvasTipSection aria-label="Frame mode">
          <CanvasTipSegment>
            <span className="mr-1">
              {FRAME_MODE_LABELS[vertex.frameMode ?? "inside"]}
            </span>
            <CanvasTipKeyButton
              aria-label="Change frame mode"
              title="Cycle Inside / Outside / Centered (Space)"
              onClick={() => getActiveTool<VertexTool>()?.cycleFrameMode()}
            >
              space
            </CanvasTipKeyButton>
          </CanvasTipSegment>
        </CanvasTipSection>
      </CanvasTipSections>
    );
  }

  const isAutoGrass =
    vertex?.variant === "autoGrass" || vertex?.previewAutoGrassAll;
  const isDraw = vertex?.variant === "draw" && !isAutoGrass;
  const isBrush = vertex?.variant === "brush" && !isAutoGrass;
  const isPipe = (vertex?.variant === "pipe" || isBrush) && !isAutoGrass;
  const pipeName = isBrush ? "Brush" : "Pipe";
  const pipeWidth =
    getPipeToolSettings(vertex).pipeWidthPx ?? DEFAULT_PIPE_WIDTH_PX;
  const pipeAppleMode = getPipeToolSettings(vertex).pipeAppleMode ?? "none";
  const canChangeDirection = canToggleVertexToolDirection(vertex);
  if (vertex?.variant === "cutConnect" && !isAutoGrass) {
    return (
      <CanvasTipSections aria-label="Active tool info">
        <CanvasTipGroup
          title="Cut & Connect"
          aria-label="Cut and connect width"
        >
          <CanvasTipNumberControl
            label="Width"
            accessibleLabel="cut and connect width"
            value={vertex.cutConnectWidthPx ?? DEFAULT_CUT_CONNECT_WIDTH_PX}
            min={MIN_CUT_CONNECT_WIDTH_PX}
            max={MAX_CUT_CONNECT_WIDTH_PX}
            onAdjust={(delta) =>
              getActiveTool<VertexTool>()?.adjustCutConnectWidth(delta)
            }
          />
        </CanvasTipGroup>
        {vertex.cutConnectError && (
          <CanvasTipSection role="status">
            {vertex.cutConnectError}
          </CanvasTipSection>
        )}
      </CanvasTipSections>
    );
  }

  if (isDraw) {
    return (
      <CanvasTipGroup title="Draw" aria-label="Active tool info">
        <CanvasTipNumberControl
          label="Edge length"
          accessibleLabel="draw edge length"
          value={getDrawEdgeLength(vertex) ?? DEFAULT_DRAW_EDGE_LENGTH_PX}
          min={MIN_DRAW_EDGE_LENGTH_PX}
          max={MAX_DRAW_EDGE_LENGTH_PX}
          onAdjust={(delta) =>
            getActiveTool<VertexTool>()?.adjustDrawEdgeLength(delta)
          }
        />
      </CanvasTipGroup>
    );
  }

  if (vertex?.variant === "smooth" && !isAutoGrass) {
    const amount = vertex.smoothAmount ?? DEFAULT_SMOOTH_AMOUNT;
    const vertexOffset =
      vertex.smoothVertexOffset ?? DEFAULT_SMOOTH_VERTEX_OFFSET;
    const smoothTool = getActiveTool<VertexTool>();
    const previews = smoothTool?.getSmoothPreviews() ?? [];
    const selection = Boolean(vertex.smoothSelection);
    const before = previews.reduce(
      (sum, preview) => sum + preview.beforeVertexCount,
      0,
    );
    const after = previews.reduce(
      (sum, preview) => sum + preview.afterVertexCount,
      0,
    );
    const amountLabel =
      amount > 0 ? "Round corners" : amount < 0 ? "Simplify" : "No change";
    return (
      <CanvasTipGroup
        title={selection ? "Smooth selection" : "Smooth"}
        aria-label="Active tool info"
      >
        <CanvasTipNumberControl
          label={amountLabel}
          accessibleLabel={`${amountLabel.toLowerCase()} level`}
          value={amount}
          min={MIN_SMOOTH_AMOUNT}
          max={MAX_SMOOTH_AMOUNT}
          onAdjust={(delta) =>
            getActiveTool<VertexTool>()?.adjustSmoothAmount(delta)
          }
        />
        <CanvasTipNumberControl
          label="Offset"
          accessibleLabel="smooth vertex offset percentage"
          value={vertexOffset}
          min={MIN_SMOOTH_VERTEX_OFFSET}
          max={MAX_SMOOTH_VERTEX_OFFSET}
          priority="secondary"
          onAdjust={(delta) =>
            getActiveTool<VertexTool>()?.adjustSmoothVertexOffset(delta)
          }
        />
        {previews.length > 0 && (
          <CanvasTipSegment>
            {before} → {after} vertices
          </CanvasTipSegment>
        )}
        {selection && (
          <CanvasTipSegment>
            <IconButton
              size="sm"
              className="size-6"
              aria-label="Apply smoothing"
              title="Apply smoothing (Enter)"
              onPointerDown={(event) => event.preventDefault()}
              disabled={
                !previews.some(({ source, polygon }) => source !== polygon)
              }
              onClick={() => smoothTool?.applySmoothSelection()}
            >
              <CheckIcon />
            </IconButton>
            <IconButton
              size="sm"
              className="size-6"
              aria-label="Cancel smoothing"
              title="Cancel smoothing"
              onPointerDown={(event) => event.preventDefault()}
              onClick={() => smoothTool?.cancelSmoothSelection()}
            >
              <XIcon />
            </IconButton>
          </CanvasTipSegment>
        )}
      </CanvasTipGroup>
    );
  }

  if (isPipe) {
    const appleModeButton = (
      <CanvasTipKeyButton
        aria-label="Change apple mode"
        title="Cycle apple mode (Space)"
        onClick={() => getActiveTool<VertexTool>()?.cyclePipeAppleMode()}
      >
        space
      </CanvasTipKeyButton>
    );
    return (
      <CanvasTipSections aria-label="Active tool info">
        <CanvasTipGroup title={pipeName} aria-label={`${pipeName} width`}>
          <CanvasTipNumberControl
            label="Width"
            accessibleLabel="pipe width"
            value={pipeWidth}
            min={MIN_PIPE_WIDTH_PX}
            max={MAX_PIPE_WIDTH_PX}
            onAdjust={(delta) =>
              getActiveTool<VertexTool>()?.adjustPipeWidth(delta)
            }
          />
        </CanvasTipGroup>
        <CanvasTipSection aria-label={`${pipeName} apples`}>
          {pipeAppleMode === "none" ? (
            <CanvasTipSegment>
              No apples
              {appleModeButton}
            </CanvasTipSegment>
          ) : (
            <CanvasTipNumberControl
              label={pipeAppleMode === "distance" ? "Apple distance" : "Apples"}
              accessibleLabel={
                pipeAppleMode === "distance" ? "apple distance" : "apple count"
              }
              value={
                pipeAppleMode === "distance"
                  ? (getPipeToolSettings(vertex).pipeAppleDistance ??
                    DEFAULT_PIPE_APPLE_DISTANCE)
                  : (getPipeToolSettings(vertex).pipeAppleCount ??
                    DEFAULT_PIPE_APPLE_COUNT)
              }
              min={pipeAppleMode === "distance" ? PIPE_APPLE_DISTANCE_STEP : 0}
              max={
                pipeAppleMode === "distance"
                  ? MAX_PIPE_APPLE_DISTANCE
                  : MAX_PIPE_APPLE_COUNT
              }
              priority="secondary"
              onAdjust={(delta) =>
                getActiveTool<VertexTool>()?.adjustPipeApples(delta)
              }
            >
              {appleModeButton}
            </CanvasTipNumberControl>
          )}
        </CanvasTipSection>
        {isBrush && (
          <CanvasTipSection aria-label="Brush drawing">
            <CanvasTipNumberControl
              label="Edge length"
              accessibleLabel="brush edge length"
              value={getDrawEdgeLength(vertex) ?? DEFAULT_DRAW_EDGE_LENGTH_PX}
              min={MIN_DRAW_EDGE_LENGTH_PX}
              max={MAX_DRAW_EDGE_LENGTH_PX}
              priority="tertiary"
              onAdjust={(delta) =>
                getActiveTool<VertexTool>()?.adjustDrawEdgeLength(delta)
              }
            />
          </CanvasTipSection>
        )}
        <CanvasTipSection aria-label="Pipe start and flower">
          <CanvasTipSegment>
            Start
            <CanvasTipKeyButton
              aria-label="Toggle start chamber and player"
              aria-pressed={!!vertex?.pipeStart}
              title={`Start · ${vertex?.pipeStart ? "On" : "Off"} (S)`}
              onClick={() => getActiveTool<VertexTool>()?.togglePipeStart()}
            >
              S
            </CanvasTipKeyButton>
          </CanvasTipSegment>
          <CanvasTipSegment>
            Flower
            <CanvasTipKeyButton
              aria-label="Toggle end flower"
              aria-pressed={!!vertex?.pipeFlower}
              title={`Flower · ${vertex?.pipeFlower ? "On" : "Off"} (F)`}
              onClick={() => getActiveTool<VertexTool>()?.togglePipeFlower()}
            >
              F
            </CanvasTipKeyButton>
          </CanvasTipSegment>
        </CanvasTipSection>
        <CanvasTipSection aria-label={`${pipeName} merging`}>
          <CanvasTipSegment>
            <Button
              type="button"
              size="sm"
              className={canvasTipToggleClassName}
              aria-pressed={getPipeToolSettings(vertex).pipeAutoMerge !== false}
              title={
                isBrush
                  ? "Automatically merge overlapping polygons"
                  : "Automatically merge connected or overlapping pipes"
              }
              onPointerDown={(event) => event.preventDefault()}
              onClick={() =>
                getActiveTool<VertexTool>()?.setPipeAutoMerge(
                  getPipeToolSettings(vertex).pipeAutoMerge === false,
                )
              }
            >
              Auto merge
            </Button>
          </CanvasTipSegment>
        </CanvasTipSection>
      </CanvasTipSections>
    );
  }

  const vertexToolName = isAutoGrass
    ? "AutoGrass"
    : vertex?.variant === "grass"
      ? "Grass"
      : vertex?.variant === "both"
        ? "Vertex + Grass"
        : "Vertex";

  return (
    <CanvasTipGroup title={vertexToolName} aria-label="Active tool info">
      {isAutoGrass ? (
        <>
          {(
            [
              {
                field: "depth",
                label: "Height",
                priority: "primary",
              },
              {
                field: "endInset",
                label: "End inset",
                priority: "secondary",
              },
            ] as const
          ).map(({ field, label, priority }) => {
            const value = Math.round(
              options[field] * ELMA_PIXELS_PER_WORLD_UNIT,
            );
            return (
              <CanvasTipNumberControl
                key={field}
                label={label}
                accessibleLabel={`AutoGrass ${label.toLowerCase()}`}
                value={value}
                {...autoGrassOptionLimits[field]}
                priority={priority}
                onAdjust={(delta) =>
                  getActiveTool<VertexTool>()?.adjustAutoGrassOption(
                    field,
                    delta,
                  )
                }
              />
            );
          })}
          {vertex?.variant === "autoGrass" && !vertex.previewAutoGrassAll && (
            <CanvasTipSegment>
              Single surface
              <CanvasTipKey>{modifier} + Click</CanvasTipKey>
            </CanvasTipSegment>
          )}
        </>
      ) : canChangeDirection ? (
        <CanvasTipSegment>
          <span className="mr-1">Flip direction</span>
          <CanvasTipKeyButton
            aria-label="Flip direction"
            title="Flip direction (Space)"
            onClick={() => {
              if (!vertex) return;
              const nextToolState = getToggledVertexToolState(vertex);
              if (nextToolState) {
                setToolState<VertexToolState>("vertex", nextToolState);
              }
            }}
          >
            space
          </CanvasTipKeyButton>
        </CanvasTipSegment>
      ) : null}
    </CanvasTipGroup>
  );
}
