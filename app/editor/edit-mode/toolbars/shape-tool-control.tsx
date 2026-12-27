import { memo, useRef, useState } from "react";
import { useShallow } from "zustand/react/shallow";
import { DotsThreeIcon, PencilSimpleIcon } from "@phosphor-icons/react/dist/ssr";
import { useEditor, useEditorActions } from "~/editor/use-editor-store";
import {
  ShapeTool,
  defaultShapeState,
  type ShapeToolState,
} from "../tools/shape-tool";
import {
  builtinShapes,
  createShapePolygons,
  getShapeAnchor,
  isResizableShape,
  shapeContentBounds,
  shapeBounds,
  DEFAULT_ARROW_ASPECT_RATIO,
  MAX_SHAPE_POINTS,
  type CustomShape,
} from "~/editor/helpers/shapes";
import type { Polygon } from "~/editor/elma-types";
import { defaultTools } from "../tools/default-tools";
import {
  ToolControlButton,
  ToolControlMenu,
  type ToolControlButtonProps,
} from "./tool";
import { PictureTexturePicker } from "./picture-texture-picker";
import { PlacementAnchorControl } from "./picture-properties-toolbar";
import { Popover, PopoverClose, PopoverTrigger } from "~/components/ui/popover";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "~/components/ui/dropdown-menu";
import { Button, IconButton } from "~/components/ui/button";
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "~/components/ui/dialog";
import { Input } from "~/components/ui/input";
import {
  CanvasTipGroup,
  CanvasTipSegment,
  CanvasTipKey,
  CanvasTipNumberControl,
} from "./canvas-tip";
import { cn } from "~/utils/misc";
import { SettingsPopoverContent } from "./settings-popover";

// Toolbar icons always use the default geometry, independently of the draft.
const builtinShapeItems = builtinShapes.map((shape) => ({
  ...shape,
  polygons: createShapePolygons({
    shape: shape.id,
    start: { x: 0, y: 0 },
    end: {
      x: shape.id === "arrow" ? DEFAULT_ARROW_ASPECT_RATIO : 1,
      y: 1,
    },
  }),
}));

export const ShapePreview = memo(function ShapePreview({
  polygons,
  custom,
  className,
}: {
  polygons: Polygon[];
  custom?: CustomShape;
  className?: string;
}) {
  const rawBounds = custom ? shapeContentBounds(custom) : shapeBounds(polygons);
  if (!Number.isFinite(rawBounds.minX)) return null;
  const markerSize = Math.max(rawBounds.width, rawBounds.height, 1) * 0.08;
  const width = Math.max(rawBounds.width, markerSize * 2);
  const height = Math.max(rawBounds.height, markerSize * 2);
  const bounds = {
    minX: rawBounds.minX - (width - rawBounds.width) / 2,
    minY: rawBounds.minY - (height - rawBounds.height) / 2,
    width,
    height,
  };
  const pad = Math.max(width, height) * 0.08;
  return (
    <svg
      aria-hidden
      className={cn("h-16 w-20", className)}
      viewBox={`${bounds.minX - pad} ${bounds.minY - pad} ${bounds.width + pad * 2} ${bounds.height + pad * 2}`}
    >
      {polygons.map((p, index) => (
        <polygon
          key={index}
          points={p.vertices.map((v) => `${v.x},${v.y}`).join(" ")}
          fill="currentColor"
          fillOpacity={p.grass ? 0.08 : 0.2}
          stroke="currentColor"
          strokeWidth="1.5"
          vectorEffect="non-scaling-stroke"
        />
      ))}
      {custom?.pictures.map((picture, index) => (
        <rect
          key={`picture-${index}`}
          x={picture.position.x - markerSize / 2}
          y={picture.position.y - markerSize / 2}
          width={markerSize}
          height={markerSize}
          fill="currentColor"
          fillOpacity="0.35"
          stroke="currentColor"
          strokeWidth="1"
          vectorEffect="non-scaling-stroke"
        />
      ))}
      {[
        ...(custom?.apples.map((apple) => apple.position) ?? []),
        ...(custom?.killers ?? []),
        ...(custom?.flowers ?? []),
      ].map((position, index) => (
        <circle
          key={`object-${index}`}
          cx={position.x}
          cy={position.y}
          r={markerSize / 2}
          fill="currentColor"
        />
      ))}
    </svg>
  );
});

export function ShapeToolControl(props: ToolControlButtonProps) {
  const shapeId = useEditor(
    (state) =>
      state.actions.getToolState<ShapeToolState>("shape")?.shapeId ??
      defaultShapeState.shapeId,
  );
  const shapes = useEditor((state) => state.customShapes);
  const { getTool, setCustomShapes } = useEditorActions();
  const items = [
    ...builtinShapeItems.map((shape) => ({ ...shape, custom: undefined })),
    ...shapes.map((shape) => ({ ...shape, custom: shape })),
  ];
  const tool = () => getTool<ShapeTool>("shape");
  return (
    <ToolControlMenu
      id="shape"
      button={
        <ToolControlButton {...defaultTools.shape} {...props}>
          <ShapePreview
            polygons={builtinShapeItems[0].polygons}
            className="h-6 w-6"
          />
        </ToolControlButton>
      }
    >
      <PictureTexturePicker
        label="Shapes"
        maxColumns={4}
        items={items.map((item) => ({
          key: item.id,
          label: item.name,
          title: item.name,
          isSelected: item.id === shapeId,
          onActivate: () => tool()?.selectShape(item.id),
          preview: (
            <ShapePreview
              polygons={item.polygons}
              custom={item.custom}
              className="h-full w-full p-1"
            />
          ),
          labelAction: item.custom && (
            <ShapeProperties
              shape={item.custom}
              onRename={(name) =>
                setCustomShapes(
                  shapes.map((shape) =>
                    shape.id === item.id ? { ...shape, name } : shape,
                  ),
                )
              }
              onDelete={() => {
                if (item.id === shapeId) tool()?.selectShape("ellipse");
                setCustomShapes(shapes.filter((shape) => shape.id !== item.id));
              }}
            />
          ),
        }))}
      />
    </ToolControlMenu>
  );
}

const MAX_SHAPE_NAME_LENGTH = 32;

function ShapeProperties({
  shape,
  onRename,
  onDelete,
}: {
  shape: CustomShape;
  onRename: (name: string) => void;
  onDelete: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const nameInput = useRef<HTMLInputElement>(null);
  const actionsButton = useRef<HTMLButtonElement>(null);
  return (
    <Popover
      modal={false}
      open={open}
      onOpenChange={(nextOpen, eventDetails) => {
        if (!nextOpen && confirmDelete) {
          eventDetails.cancel();
          return;
        }
        setOpen(nextOpen);
      }}
    >
      <PopoverTrigger>
        <IconButton
          type="button"
          size="sm"
          iconSize="xs"
          className="size-4 rounded text-secondary hover:text-primary"
          aria-label={`Edit ${shape.name}`}
          title={`Edit ${shape.name}`}
        >
          <PencilSimpleIcon />
        </IconButton>
      </PopoverTrigger>
      <SettingsPopoverContent
        title="Edit shape"
        aria-label="Edit shape"
        className="w-44 p-3"
        positionerClassName={confirmDelete ? "z-40" : "z-60"}
        headerAction={
          <DropdownMenu modal={false}>
            <DropdownMenuTrigger>
              <IconButton
                type="button"
                size="sm"
                iconSize="sm"
                className="size-6 text-secondary hover:text-primary"
                ref={actionsButton}
                aria-label="Shape actions"
              >
                <DotsThreeIcon weight="bold" />
              </IconButton>
            </DropdownMenuTrigger>
            <DropdownMenuContent
              align="end"
              sideOffset={4}
              finalFocus={confirmDelete ? false : undefined}
            >
              <DropdownMenuItem
                className="text-red-300"
                onClick={() => setConfirmDelete(true)}
              >
                Delete shape
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        }
      >
        <div className="flex flex-col gap-1.5">
          <label
            htmlFor={`shape-name-${shape.id}`}
            className="text-xs font-bold text-secondary"
          >
            Name
          </label>
          <Input
            ref={nameInput}
            key={shape.name}
            id={`shape-name-${shape.id}`}
            size="md"
            defaultValue={shape.name}
            maxLength={MAX_SHAPE_NAME_LENGTH}
            className="w-full"
            onFocus={(event) => event.currentTarget.select()}
            onBlur={(event) => {
              const value = event.currentTarget.value.trim();
              const name =
                !value || value === shape.name
                  ? shape.name
                  : value.slice(0, MAX_SHAPE_NAME_LENGTH);
              if (name !== shape.name) onRename(name);
              event.currentTarget.value = name;
            }}
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                event.preventDefault();
                event.currentTarget.blur();
              }
              if (event.key === "Escape") {
                event.preventDefault();
                event.currentTarget.value = shape.name;
                event.currentTarget.blur();
              }
            }}
          />
        </div>
        <div className="mt-3 flex justify-end">
          <PopoverClose>
            <Button
              type="button"
              size="sm"
              variant="accent"
              onClick={() => nameInput.current?.blur()}
            >
              Done
            </Button>
          </PopoverClose>
        </div>
        <Dialog open={confirmDelete} onOpenChange={setConfirmDelete}>
          <DialogContent className="sm:max-w-sm" finalFocus={actionsButton}>
            <DialogHeader>
              <DialogTitle>Delete shape?</DialogTitle>
            </DialogHeader>
            <DialogBody>
              <DialogDescription className="break-words">
                “{shape.name}” will be removed from Shapes. Existing placements
                are unaffected.
              </DialogDescription>
            </DialogBody>
            <DialogFooter>
              <Button
                type="button"
                size="sm"
                onClick={() => setConfirmDelete(false)}
              >
                Cancel
              </Button>
              <Button
                type="button"
                size="sm"
                variant="accent"
                onClick={() => {
                  setConfirmDelete(false);
                  onDelete();
                }}
              >
                Delete shape
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </SettingsPopoverContent>
    </Popover>
  );
}

export function ShapeToolInfo() {
  const state = useEditor(
    useShallow((editor) => {
      const { shapeId, ellipseVertices, starPoints, starInnerRadius } =
        editor.actions.getToolState<ShapeToolState>("shape") ??
        defaultShapeState;
      return { shapeId, ellipseVertices, starPoints, starInnerRadius };
    }),
  );
  const { getTool, setShapeAnchor } = useEditorActions();
  const anchor = useEditor((editor) =>
    getShapeAnchor(editor.shapeAnchors, state.shapeId),
  );
  const selectedItem = useEditor((editor) =>
    editor.customShapes.find((item) => item.id === state.shapeId),
  );
  const adjust = (
    field: "ellipseVertices" | "starPoints" | "starInnerRadius",
    delta: number,
  ) => getTool<ShapeTool>("shape")?.adjustOption(field, delta);
  return (
    <CanvasTipGroup
      title={
        builtinShapes.find((s) => s.id === state.shapeId)?.name ??
        selectedItem?.name ??
        "Shape"
      }
    >
      {selectedItem && !isResizableShape(selectedItem) ? (
        <CanvasTipSegment>Original size</CanvasTipSegment>
      ) : (
        <CanvasTipSegment>
          Keep proportions <CanvasTipKey>Shift</CanvasTipKey>
        </CanvasTipSegment>
      )}
      {(state.shapeId === "ellipse" || state.shapeId === "star") && (
        <CanvasTipNumberControl
          label={state.shapeId === "ellipse" ? "Vertices" : "Points"}
          accessibleLabel="shape points"
          min={3}
          max={MAX_SHAPE_POINTS}
          value={
            state.shapeId === "ellipse"
              ? state.ellipseVertices
              : state.starPoints
          }
          onAdjust={(delta) =>
            adjust(
              state.shapeId === "ellipse" ? "ellipseVertices" : "starPoints",
              delta,
            )
          }
        />
      )}
      {state.shapeId === "star" && (
        <CanvasTipNumberControl
          label="Inner radius %"
          accessibleLabel="star inner radius"
          min={1}
          max={99}
          value={state.starInnerRadius}
          priority="secondary"
          onAdjust={(delta) => adjust("starInnerRadius", delta)}
        />
      )}
      <CanvasTipSegment>
        <PlacementAnchorControl
          label="Anchor"
          preserveCanvasFocus
          className="h-6"
          value={anchor}
          onValueChange={(value) => setShapeAnchor(state.shapeId, value)}
        />
      </CanvasTipSegment>
    </CanvasTipGroup>
  );
}
