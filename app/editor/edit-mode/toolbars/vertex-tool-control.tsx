import { isPolygonBooleanTool } from "../tools/polygon-boolean-tool";
import {
  HiddenPassageIcon,
  PolygonOperationIcon,
} from "./polygon-operation-icon";
import {
  ToolControlButton,
  ToolControlMenu,
  type ToolControlButtonProps,
} from "./tool";
import { ToolButton } from "~/components/tool-button";
import {
  defaultTools,
  polygonOperationToolIds,
} from "~/editor/edit-mode/tools/default-tools";
import type { PolygonOperation } from "~/editor/helpers/polygon-boolean";
import {
  useEditor,
  useEditorActions,
  useEditorToolState,
} from "~/editor/use-editor-store";
import {
  canClearGrass,
  type VertexTool,
  type VertexToolState,
  type VertexToolVariant,
} from "~/editor/edit-mode/tools/vertex-tool";
import { Toolbar, type ToolbarProps } from "~/components/ui/toolbar";
import { colors, uiColors } from "~/editor/constants";
import { cn, useAlternateModifier } from "~/utils/misc";
import { getLevelGrassShortcut } from "./keyboard-shortcuts";
import { useId } from "react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "~/components/ui/dropdown-menu";

export function VertexToolControl(props: ToolControlButtonProps) {
  const activeToolId = useEditor((state) => state.activeToolId);
  const { activateTool } = useEditorActions();
  const isPolygonToolActive =
    activeToolId === defaultTools.vertex.id ||
    isPolygonBooleanTool(activeToolId) ||
    activeToolId === defaultTools.hiddenPassage.id;

  return (
    <ToolControlMenu
      id={defaultTools.vertex.id}
      button={
        <ToolControlButton
          {...props}
          id={undefined}
          name="Vertex tools"
          onClick={() => {
            if (!isPolygonToolActive) {
              activateTool(defaultTools.vertex.id, "normal");
            }
          }}
          isActive={isPolygonToolActive}
        >
          <VertexIcon {...getVertexIconProps("normal")} />
        </ToolControlButton>
      }
    >
      <VertexToolbar
        isLoading={props.isLoading}
        onVariantChange={(variant: VertexToolVariant) => {
          activateTool(defaultTools.vertex.id, variant);
        }}
      />
    </ToolControlMenu>
  );
}

const polygonVariants = [
  "cutConnect",
  "smooth",
  "frame",
] as const satisfies readonly VertexToolVariant[];

type VertexToolbarProps = ToolbarProps & {
  isLoading?: boolean;
  onVariantChange: (variant: VertexToolVariant) => void;
};

function VertexToolbar({
  isLoading,
  onVariantChange,
  ...props
}: VertexToolbarProps) {
  const { getTool } = useEditorActions();
  const alternateModifier = useAlternateModifier() || "Alt";
  const grassCanBeCleared = useEditor(canClearGrass);
  const experimentalPolygonTools = useEditor(
    (state) => state.experimentalPolygonTools,
  );
  const activeToolId = useEditor((state) => state.activeToolId);
  const isVertexActive = activeToolId === defaultTools.vertex.id;
  const vertexTool = useEditorToolState<VertexToolState>(
    defaultTools.vertex.id,
  );

  return (
    <Toolbar orientation="vertical" className="w-max items-stretch" {...props}>
      <ToolControlButton
        {...defaultTools.vertex}
        name={defaultTools.vertex.name}
        shortcut={defaultTools.vertex.shortcut}
        tooltipSide="right"
        size="sm"
        showLabel
        isActive={
          isVertexActive &&
          (!vertexTool?.variant || vertexTool.variant === "normal")
        }
        onClick={() => onVariantChange("normal")}
      >
        <VertexIcon {...getVertexIconProps("normal")} />
      </ToolControlButton>
      <ToolControlButton
        {...defaultTools.vertex}
        name={defaultTools.vertex.variants?.grass?.name}
        shortcut={defaultTools.vertex.variants?.grass?.shortcut}
        tooltipSide="right"
        size="sm"
        showLabel
        isActive={isVertexActive && vertexTool?.variant === "grass"}
        onClick={() => onVariantChange("grass")}
      >
        <VertexIcon {...getVertexIconProps("grass")} />
      </ToolControlButton>
      <ToolControlButton
        {...defaultTools.vertex}
        name={defaultTools.vertex.variants?.autoGrass?.name}
        shortcut={defaultTools.vertex.variants.autoGrass.shortcut}
        tooltipSide="right"
        size="sm"
        showLabel
        isActive={isVertexActive && vertexTool?.variant === "autoGrass"}
        onClick={() => onVariantChange("autoGrass")}
      >
        <VertexIcon {...getVertexIconProps("autoGrass")} />
      </ToolControlButton>
      <ToolControlButton
        name="QuickGrass"
        shortcut={getLevelGrassShortcut(alternateModifier)}
        size="sm"
        showLabel
        disabled={isLoading}
        onClick={() =>
          getTool<VertexTool>(defaultTools.vertex.id)?.autoGrassAll()
        }
      >
        <VertexIcon {...getVertexIconProps("quickGrass")} />
      </ToolControlButton>
      <ToolControlButton
        name="Clear grass"
        shortcut={getLevelGrassShortcut(alternateModifier, true)}
        className="[&>span:last-child]:tracking-[-0.075em]"
        size="sm"
        showLabel
        disabled={isLoading || !grassCanBeCleared}
        onClick={() =>
          getTool<VertexTool>(defaultTools.vertex.id)?.clearGrass()
        }
      >
        <VertexIcon {...getVertexIconProps("clearGrass")} />
      </ToolControlButton>
      <div
        role="separator"
        aria-orientation="horizontal"
        className="my-1 h-px self-stretch bg-separator"
      />
      <ToolControlButton
        {...defaultTools.vertex}
        name="Pipe"
        shortcut={defaultTools.vertex.variants.pipe.shortcut}
        tooltipSide="right"
        size="sm"
        showLabel
        isActive={isVertexActive && vertexTool?.variant === "pipe"}
        onClick={() => onVariantChange("pipe")}
      >
        <VertexIcon {...getVertexIconProps("pipe")} />
      </ToolControlButton>
      <ToolControlButton
        {...defaultTools.vertex}
        name={defaultTools.vertex.variants.rollerCoaster.name}
        shortcut={defaultTools.vertex.variants.rollerCoaster.shortcut}
        tooltipSide="right"
        size="sm"
        showLabel
        isActive={isVertexActive && vertexTool?.variant === "rollerCoaster"}
        onClick={() => onVariantChange("rollerCoaster")}
      >
        <VertexIcon {...getVertexIconProps("rollerCoaster")} />
      </ToolControlButton>
      <ToolControlButton
        {...defaultTools.vertex}
        name="Draw"
        shortcut={defaultTools.vertex.variants.draw.shortcut}
        tooltipSide="right"
        size="sm"
        showLabel
        isActive={isVertexActive && vertexTool?.variant === "draw"}
        onClick={() => onVariantChange("draw")}
      >
        <VertexIcon {...getVertexIconProps("draw")} />
      </ToolControlButton>
      <ToolControlButton
        {...defaultTools.vertex}
        name="Brush"
        shortcut={defaultTools.vertex.variants.brush.shortcut}
        tooltipSide="right"
        size="sm"
        showLabel
        isActive={isVertexActive && vertexTool?.variant === "brush"}
        onClick={() => onVariantChange("brush")}
      >
        <VertexIcon {...getVertexIconProps("brush")} />
      </ToolControlButton>
      <div
        role="separator"
        aria-orientation="horizontal"
        className="my-1 h-px self-stretch bg-separator"
      />
      {polygonVariants.map((variant) => (
        <ToolControlButton
          key={variant}
          {...defaultTools.vertex}
          name={defaultTools.vertex.variants[variant].name}
          shortcut={defaultTools.vertex.variants[variant].shortcut}
          tooltipSide="right"
          size="sm"
          showLabel
          isActive={
            activeToolId === defaultTools.vertex.id &&
            vertexTool?.variant === variant
          }
          onClick={() => onVariantChange(variant)}
        >
          <VertexIcon {...getVertexIconProps(variant)} />
        </ToolControlButton>
      ))}
      <div
        role="separator"
        aria-orientation="horizontal"
        className="my-1 h-px self-stretch bg-separator"
      />
      {polygonOperationToolIds.map((operation) => (
        <ToolControlButton
          key={operation}
          {...defaultTools[operation]}
          tooltipSide="right"
          size="sm"
          showLabel
        >
          <PolygonOperationIcon operation={operation} />
        </ToolControlButton>
      ))}
      {experimentalPolygonTools && (
        <>
          <div
            role="separator"
            aria-orientation="horizontal"
            className="my-1 h-px self-stretch bg-separator"
          />
          <ToolControlButton
            {...defaultTools.hiddenPassage}
            tooltipSide="right"
            size="sm"
            showLabel
          >
            <HiddenPassageIcon />
          </ToolControlButton>
        </>
      )}
    </Toolbar>
  );
}

type PolygonToolbarProps = ToolbarProps & {
  onGrassToggle: () => void;
  onAutoGrass?: () => void;
  onPolygonOperation?: (operation: PolygonOperation) => void;
};

export function VertexContextMenuToolbar({
  onAutoGrass,
  onGrassToggle,
  onPolygonOperation,
  ...props
}: PolygonToolbarProps) {
  return (
    <Toolbar orientation="vertical" {...props}>
      <DropdownMenu modal={false}>
        <DropdownMenuTrigger>
          <ToolButton name="Polygon actions">
            <VertexIcon {...getVertexIconProps("normal")} />
          </ToolButton>
        </DropdownMenuTrigger>
        <DropdownMenuContent side="bottom" align="start">
          <DropdownMenuItem
            iconBefore={<VertexIcon {...getVertexIconProps("both")} />}
            onClick={onGrassToggle}
          >
            Toggle grass
          </DropdownMenuItem>
          {onAutoGrass ? (
            <DropdownMenuItem
              iconBefore={<VertexIcon {...getVertexIconProps("autoGrass")} />}
              onClick={onAutoGrass}
            >
              AutoGrass
            </DropdownMenuItem>
          ) : null}
          {onPolygonOperation && (
            <>
              <DropdownMenuSeparator />
              {polygonOperationToolIds.map((operation) => (
                <DropdownMenuItem
                  key={operation}
                  iconBefore={<PolygonOperationIcon operation={operation} />}
                  shortcut={defaultTools[operation].shortcut}
                  onClick={() => onPolygonOperation(operation)}
                >
                  {defaultTools[operation].name}
                </DropdownMenuItem>
              ))}
            </>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
    </Toolbar>
  );
}

type VertexIconProps = React.ComponentPropsWithoutRef<"svg"> & {
  sky?: string;
  ground?: string;
  bounds?: boolean;
  boundsColor?: string;
  handles?: boolean;
  badge?: string;
  corridor?: boolean | "narrow";
  frame?: boolean;
  rollerCoaster?: boolean;
  freehand?: boolean;
  smooth?: boolean;
  multiGrass?: boolean;
  clearGrass?: boolean;
};

export function VertexIcon({
  className,
  sky = colors.sky,
  ground = colors.ground,
  bounds,
  boundsColor = uiColors.vertexDraftLine,
  handles,
  badge,
  corridor,
  frame,
  rollerCoaster,
  freehand,
  smooth,
  multiGrass,
  clearGrass,
  ...props
}: VertexIconProps) {
  const frameClipId = useId();

  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      className={cn("overflow-visible", className)}
      {...props}
    >
      <defs>
        <clipPath id={frameClipId}>
          <rect x="0" y="0" width="24" height="24" rx="4" />
        </clipPath>
      </defs>

      {multiGrass ? (
        <g clipPath={`url(#${frameClipId})`}>
          <rect width="24" height="24" fill={colors.sky} />
          <path d="M-1 19L5 10L11 17L18 5L25 12V25H-1Z" fill={colors.ground} />
          <path
            d="M-1 19L5 10L11 17L18 5L25 12"
            fill="none"
            stroke={colors.grass}
            strokeWidth="3"
            strokeLinejoin="round"
          />
        </g>
      ) : smooth ? (
        <g clipPath={`url(#${frameClipId})`}>
          <rect width="24" height="24" fill={sky} />
          <path
            d="M-1 25C10 25 10 16 12 12S14-1 25-1V25Z"
            fill={ground}
            stroke={boundsColor}
            strokeWidth="1.5"
          />
        </g>
      ) : rollerCoaster ? (
        <g clipPath={`url(#${frameClipId})`}>
          <rect width="24" height="24" fill={sky} />
          <path
            d="M5 18C10 18 9 6 15 6H19"
            strokeLinecap="round"
            stroke={boundsColor}
            strokeWidth="8"
            fill="none"
          />
          <path
            d="M5 18C10 18 9 6 15 6H19"
            strokeLinecap="round"
            stroke={ground}
            strokeWidth="6.5"
            fill="none"
          />
          <path
            d="M5 18C10 18 9 6 15 6H19"
            strokeLinecap="round"
            stroke={boundsColor}
            strokeWidth="4"
            fill="none"
          />
          <path
            d="M5 18C10 18 9 6 15 6H19"
            strokeLinecap="round"
            stroke={sky}
            strokeWidth="2.5"
            fill="none"
          />
        </g>
      ) : frame ? (
        <g clipPath={`url(#${frameClipId})`}>
          <rect width="24" height="24" fill={sky} />
          <path
            d="M3 3H21V21H3ZM7 7V17H17V7Z"
            fill={ground}
            fillRule="evenodd"
            stroke={boundsColor}
            strokeWidth="1"
          />
        </g>
      ) : freehand && corridor ? (
        <g clipPath={`url(#${frameClipId})`}>
          <rect width="24" height="24" fill={ground} />
          <path
            d="M-3 18C4 18 3 5 10 5S16 17 27 4L27 13C16 26 11 12 10 12S9 25-3 25Z"
            fill={sky}
            stroke={boundsColor}
            strokeWidth="1.5"
          />
        </g>
      ) : freehand ? (
        <g clipPath={`url(#${frameClipId})`}>
          <rect width="24" height="24" fill={sky} />
          <path
            d="M0 20L4 16L6 9L10 7L13 12L17 10L24 17V25H-1Z"
            fill={ground}
            stroke={boundsColor}
            strokeWidth="1.5"
          />
        </g>
      ) : corridor ? (
        <g clipPath={`url(#${frameClipId})`}>
          <rect width="24" height="24" fill={ground} />
          <path
            d={
              corridor === "narrow"
                ? "M-3 24L24-3L27 0L0 27Z"
                : "M-3 20L20-3L27 4L4 27Z"
            }
            fill={sky}
            stroke={boundsColor}
            strokeWidth="1.5"
          />
        </g>
      ) : (
        <g clipPath={`url(#${frameClipId})`}>
          <rect x="0" y="0" width="24" height="24" fill={ground} />
          <path d="M0 0H24L0 24Z" fill={sky} />
        </g>
      )}

      {bounds && (
        <path
          d="M2 22L22 2"
          stroke={boundsColor}
          strokeWidth="2"
          strokeLinecap="round"
        />
      )}

      {handles && (
        <>
          <rect
            x="-0.9"
            y="21.1"
            width="3.8"
            height="3.8"
            rx="0.8"
            fill={uiColors.vertexDraftPointFill}
            stroke={uiColors.vertexDraftPointStroke}
          />
          <rect
            x="21.1"
            y="-0.9"
            width="3.8"
            height="3.8"
            rx="0.8"
            fill={uiColors.vertexDraftPointFill}
            stroke={uiColors.vertexDraftPointStroke}
          />
        </>
      )}

      {clearGrass && (
        <g>
          <circle cx="19" cy="19" r="5.5" fill="#263239" stroke="white" />
          <path
            d="M16 19H22"
            stroke="white"
            strokeWidth="1.8"
            strokeLinecap="round"
          />
        </g>
      )}

      {badge ? (
        <g aria-hidden="true" pointerEvents="none">
          <text
            x="22.5"
            y="22.5"
            fill="#ffffff"
            stroke="#111827"
            strokeWidth="2"
            paintOrder="stroke"
            fontSize="9"
            fontWeight="800"
            textAnchor="end"
            fontFamily="ui-sans-serif, system-ui, sans-serif"
          >
            {badge}
          </text>
        </g>
      ) : null}
    </svg>
  );
}

export function getVertexIconProps(
  variant?: VertexToolVariant | "quickGrass" | "clearGrass",
): VertexIconProps {
  if (variant === "cutConnect") {
    return {
      corridor: "narrow",
      sky: colors.ground,
      ground: colors.sky,
    };
  }
  if (variant === "frame") return { frame: true };
  if (variant === "rollerCoaster") return { rollerCoaster: true };
  if (variant === "smooth") return { smooth: true };
  if (variant === "brush") return { corridor: true, freehand: true };

  if (variant === "draw") return { freehand: true };

  if (variant === "pipe") {
    return { corridor: true };
  }

  if (variant === "grass") {
    return {
      sky: colors.sky,
      ground: colors.grass,
      bounds: false,
      handles: true,
    };
  }

  if (variant === "both") {
    return {
      sky: colors.ground,
      ground: colors.grass,
      bounds: true,
      handles: false,
    };
  }

  if (variant === "quickGrass") return { multiGrass: true };
  if (variant === "clearGrass") return { multiGrass: true, clearGrass: true };

  if (variant === "autoGrass") {
    return {
      sky: colors.sky,
      ground: colors.grass,
      bounds: true,
      handles: false,
    };
  }

  return {
    sky: colors.sky,
    ground: colors.ground,
    bounds: true,
    handles: true,
  };
}
