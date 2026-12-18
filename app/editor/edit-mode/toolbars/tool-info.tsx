import { isPictureLayerVisible } from "~/editor/picture-layer-visibility";
import { TextureFillTool } from "../tools/texture-fill-tool";
import {
  ColorFillTool,
  SceneryFillTool,
  type SceneryFillToolState,
} from "../tools/scenery-fill-tool";
import type { PictureToolState } from "../tools/picture-tool";
import {
  MAX_PICTURE_DISTANCE,
  MIN_PICTURE_DISTANCE,
  PICTURE_DISTANCE_STEP,
  nextPictureClip,
  normalizeDistance,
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
import { EOL_LEVEL_LIMITS } from "~/editor/helpers/level-limits";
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
import { useModifier } from "~/utils/misc";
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
  const activeToolId = useEditor((state) => state.activeToolId);
  const hasPictures = useEditor((state) => state.pictures.length > 0);
  const registeredTools = useEditorRegisteredTools();
  const placement = useEditorToolState<PictureToolState>(activeToolId);
  const colorPaletteOpen = useEditor(
    (state) => state.openToolMenuId === "color",
  );
  const regionState = useEditorToolState<SceneryFillToolState>("colorFill");
  const hiddenPlacement = useEditor((state) => {
    if (!["picture", "color", "texture"].includes(state.activeToolId))
      return false;
    const draft = state.actions.getActiveTool()?.getDrafts?.().pictures?.[0];
    return Boolean(
      draft && !isPictureLayerVisible(state.pictureLayerVisibility, draft),
    );
  });
  const pictureCount = useEditor((state) => state.pictures.length);
  useEditor((state) => state.pictureLayerVisibility);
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
  const { getActiveTool, getTool, setToolState } = useEditorActions();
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
          Resize proportionally
          <CanvasTipKey>{modifier}</CanvasTipKey>
        </CanvasTipSegment>
        <CanvasTipSegment>
          Rotate in 45° steps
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
            <CanvasTipKey>Shift / Alt + Click</CanvasTipKey>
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
    const region =
      activeToolId === "colorFill" ? regionState?.region : undefined;
    const colorFill = region ? getActiveTool<ColorFillTool>() : undefined;
    const preview = colorFill?.getFillPreview();
    const fillError =
      activeToolId === "textureFill"
        ? getActiveTool<TextureFillTool>()?.getFillPreview()?.error
        : activeToolId === "pictureFill" || activeToolId === "colorFill"
          ? getActiveTool<SceneryFillTool>()?.getFillPreview()?.error
          : undefined;
    return (
      <CanvasTipGroup title={toolName} aria-label="Active tool info">
        {activeToolId === "color" && placement.name && !colorPaletteOpen && (
          <CanvasTipSegment>
            <CanvasTipKeyButton
              onClick={() =>
                getTool<ColorFillTool>("colorFill")?.startRegion(placement)
              }
            >
              Fill region
            </CanvasTipKeyButton>
          </CanvasTipSegment>
        )}
        <CanvasTipSegment>
          Clip:{" "}
          {
            pictureClipOptions.find((option) => option.value === placement.clip)
              ?.label
          }
          <CanvasTipKeyButton
            aria-label="Change clipping"
            title="Change clipping (Space)"
            onClick={() =>
              setToolState(activeToolId, {
                clip: nextPictureClip(placement.clip),
              })
            }
          >
            space
          </CanvasTipKeyButton>
        </CanvasTipSegment>
        <CanvasTipNumberControl
          label="Distance"
          accessibleLabel="distance"
          value={placement.distance}
          min={MIN_PICTURE_DISTANCE}
          max={MAX_PICTURE_DISTANCE}
          onAdjust={(delta) =>
            setToolState(activeToolId, {
              distance: normalizeDistance(
                placement.distance + delta * PICTURE_DISTANCE_STEP,
              ),
            })
          }
        />
        {region && !region.closed && (
          <CanvasTipSegment>
            Draw an outline
            {region.vertices.length >= 3 && (
              <CanvasTipKeyButton onClick={() => colorFill?.closeRegion()}>
                Preview fill
              </CanvasTipKeyButton>
            )}
          </CanvasTipSegment>
        )}
        {region?.closed && (
          <>
            <CanvasTipSegment>
              <CanvasTipKeyButton onClick={() => colorFill?.editOutline()}>
                Edit outline
              </CanvasTipKeyButton>
              <CanvasTipKeyButton
                aria-pressed={regionState?.quality === "compact"}
                onClick={() =>
                  setToolState<SceneryFillToolState>("colorFill", {
                    quality:
                      regionState?.quality === "compact" ? "edge" : "compact",
                  })
                }
              >
                {regionState?.quality === "compact"
                  ? "Cleaner edge"
                  : "Fewer tiles"}
              </CanvasTipKeyButton>
              <CanvasTipKeyButton
                disabled={!preview?.pictures.length || Boolean(preview.error)}
                onClick={() => colorFill?.applyRegion()}
              >
                Apply fill
              </CanvasTipKeyButton>
            </CanvasTipSegment>
            <CanvasTipSegment>
              {region.preferredEdge === undefined
                ? "Click an edge to favor it"
                : "Edge prioritized"}
            </CanvasTipSegment>
            {!!preview?.pictures.length && (
              <CanvasTipSegment>
                {preview.pictures.length} tiles ·{" "}
                {EOL_LEVEL_LIMITS.pictures -
                  pictureCount -
                  preview.pictures.length}{" "}
                remaining
              </CanvasTipSegment>
            )}
          </>
        )}
        {hiddenPlacement && (
          <CanvasTipSegment>
            Placement is hidden at this distance
          </CanvasTipSegment>
        )}
        {fillError && <CanvasTipSegment>{fillError}</CanvasTipSegment>}
        {preview?.warning && (
          <CanvasTipSegment>{preview.warning}</CanvasTipSegment>
        )}
      </CanvasTipGroup>
    );
  }

  if (isPolygonBooleanTool(activeToolId)) {
    return (
      <CanvasTipGroup title={toolName} aria-label="Active tool info">
        <CanvasTipSegment>
          {activeToolId === "subtract"
            ? "Remove the second polygon from the first"
            : activeToolId === "union"
              ? "Combine both polygon areas"
              : activeToolId === "exclude"
                ? "Keep the non-overlapping areas"
                : "Keep only the overlapping area"}
        </CanvasTipSegment>
        {polygonStatus && <CanvasTipSegment>{polygonStatus}</CanvasTipSegment>}
      </CanvasTipGroup>
    );
  }

  if (activeToolId !== "vertex") {
    return <CanvasTipGroup title={toolName} aria-label="Active tool info" />;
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
              Mode: {FRAME_MODE_LABELS[vertex.frameMode ?? "inside"]}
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
    const preview = getActiveTool<VertexTool>()?.getSmoothPreview();
    const amountLabel =
      amount > 0 ? "Round corners" : amount < 0 ? "Simplify" : "No change";
    return (
      <CanvasTipGroup title="Smooth" aria-label="Active tool info">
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
          decreaseKey="["
          increaseKey="]"
          increaseShortcut="]"
          onAdjust={(delta) =>
            getActiveTool<VertexTool>()?.adjustSmoothVertexOffset(delta)
          }
        />
        {preview && (
          <CanvasTipSegment>
            {preview.source.vertices.length} → {preview.polygon.vertices.length}{" "}
            vertices
          </CanvasTipSegment>
        )}
      </CanvasTipGroup>
    );
  }

  if (isPipe) {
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
        {isBrush && (
          <CanvasTipSection aria-label="Brush drawing">
            <CanvasTipNumberControl
              label="Edge length"
              accessibleLabel="brush edge length"
              value={getDrawEdgeLength(vertex) ?? DEFAULT_DRAW_EDGE_LENGTH_PX}
              min={MIN_DRAW_EDGE_LENGTH_PX}
              max={MAX_DRAW_EDGE_LENGTH_PX}
              decreaseKey=","
              increaseKey="."
              increaseShortcut="."
              onAdjust={(delta) =>
                getActiveTool<VertexTool>()?.adjustDrawEdgeLength(delta)
              }
            />
          </CanvasTipSection>
        )}
        <CanvasTipSection aria-label={`${pipeName} apples`}>
          <CanvasTipSegment>
            <span className="mr-1">Mode</span>
            <CanvasTipKeyButton
              aria-label="Change pipe apple mode"
              title="Mode (Space)"
              onClick={() => getActiveTool<VertexTool>()?.cyclePipeAppleMode()}
            >
              space
            </CanvasTipKeyButton>
          </CanvasTipSegment>
          {pipeAppleMode === "none" ? (
            <CanvasTipSegment>No apples</CanvasTipSegment>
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
              decreaseKey="["
              increaseKey="]"
              increaseShortcut="]"
              onAdjust={(delta) =>
                getActiveTool<VertexTool>()?.adjustPipeApples(delta)
              }
            />
          )}
        </CanvasTipSection>
        <CanvasTipSection aria-label="Pipe start and flower">
          <CanvasTipSegment>
            <span className="mr-1">
              Start: {vertex?.pipeStart ? "On" : "Off"}
            </span>
            <CanvasTipKeyButton
              aria-label="Toggle start chamber and player"
              aria-pressed={!!vertex?.pipeStart}
              title="Toggle start chamber and player (S)"
              onClick={() => getActiveTool<VertexTool>()?.togglePipeStart()}
            >
              S
            </CanvasTipKeyButton>
          </CanvasTipSegment>
          <CanvasTipSegment>
            <span className="mr-1">
              Flower: {vertex?.pipeFlower ? "On" : "Off"}
            </span>
            <CanvasTipKeyButton
              aria-label="Toggle end flower"
              aria-pressed={!!vertex?.pipeFlower}
              title="Toggle end flower (F)"
              onClick={() => getActiveTool<VertexTool>()?.togglePipeFlower()}
            >
              F
            </CanvasTipKeyButton>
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
                min: 1,
                decrease: "-",
                increase: "+",
              },
              {
                field: "endInset",
                label: "End inset",
                min: 0,
                decrease: "[",
                increase: "]",
              },
            ] as const
          ).map(({ field, label, min, decrease, increase }) => {
            const value = Math.round(
              options[field] * ELMA_PIXELS_PER_WORLD_UNIT,
            );
            return (
              <CanvasTipNumberControl
                key={field}
                label={label}
                accessibleLabel={`AutoGrass ${label.toLowerCase()}`}
                value={value}
                min={min}
                max={200}
                decreaseKey={decrease}
                increaseKey={increase}
                increaseShortcut={field === "depth" ? "+ or =" : increase}
                onAdjust={(delta) =>
                  getActiveTool<VertexTool>()?.adjustAutoGrassOption(
                    field,
                    delta,
                  )
                }
              />
            );
          })}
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
