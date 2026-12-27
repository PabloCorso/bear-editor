import {
  placementAnchors,
  type PlacementAnchor,
} from "~/editor/helpers/placement-anchor";
import { useState } from "react";
import {
  Popover,
  PopoverTrigger,
  PopoverContent,
} from "~/components/ui/popover";
import { NumberInput } from "~/components/ui/number-input";
import {
  SegmentedControl,
  SegmentedControlItem,
} from "~/components/ui/segmented-control";
import { Toolbar, type ToolbarProps } from "~/components/ui/toolbar";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "~/components/ui/tooltip";
import type { Clip } from "~/editor/elma-types";
import { cn } from "~/utils/misc";

import {
  MIN_PICTURE_DISTANCE as MIN_DISTANCE,
  MAX_PICTURE_DISTANCE as MAX_DISTANCE,
  PICTURE_DISTANCE_STEP,
  normalizeDistance,
  pictureClipOptions,
} from "~/editor/helpers/picture-properties";
const MIXED_VALUE = "mixed";

type PicturePropertyValue = number | typeof MIXED_VALUE;

type PicturePropertiesToolbarProps = Omit<ToolbarProps, "children"> & {
  distance: PicturePropertyValue;
  clip?: Clip | typeof MIXED_VALUE;
  variant?: "inline" | "compact-inline";
  density?: "tile" | "selection";
  onDistanceChange: (distance: number) => void;
  onClipChange?: (clip: Clip) => void;
};

export function PicturePropertiesToolbar({
  distance,
  clip,
  variant = "inline",
  density,
  onDistanceChange,
  onClipChange,
  className,
  ...props
}: PicturePropertiesToolbarProps) {
  const normalizedDistance =
    distance === MIXED_VALUE ? MIXED_VALUE : normalizeDistance(distance);

  const tile = density === "tile";
  const selection = density === "selection";

  return (
    <Toolbar
      role="group"
      aria-label="Picture properties"
      className={cn(
        "shrink-0 gap-1",
        variant === "compact-inline" &&
          "rounded-md border-0 bg-transparent p-0 shadow-none",
        tile && "w-24 max-w-full justify-center gap-0",
        selection && "h-10",
        className,
      )}
      {...props}
    >
      <DistanceInput
        tile={tile}
        selection={selection}
        distance={normalizedDistance}
        onCommit={onDistanceChange}
      />
      {clip !== undefined && onClipChange && (
        <ClipControl
          tile={tile}
          selection={selection}
          clip={clip}
          onChange={onClipChange}
        />
      )}
    </Toolbar>
  );
}

function DistanceInput({
  tile = false,
  selection = false,
  distance,
  onCommit,
}: {
  tile?: boolean;
  selection?: boolean;
  distance: PicturePropertyValue;
  onCommit: (distance: number) => void;
}) {
  const [draft, setDraft] = useState({
    source: distance,
    value: distance === MIXED_VALUE ? null : distance,
  });

  // External changes (selection, reset, undo) replace any pending edit.
  if (draft.source !== distance) {
    setDraft({
      source: distance,
      value: distance === MIXED_VALUE ? null : distance,
    });
  }

  // Step down from 999 to 990 before continuing in increments of ten.
  const buttonStep =
    draft.value === MAX_DISTANCE
      ? MAX_DISTANCE % PICTURE_DISTANCE_STEP || PICTURE_DISTANCE_STEP
      : PICTURE_DISTANCE_STEP;

  const input = (
    <NumberInput
      aria-label="Picture distance"
      size={selection ? "md" : "sm"}
      stepperLayout="vertical"
      variant="seamless"
      value={draft.value}
      min={MIN_DISTANCE}
      max={MAX_DISTANCE}
      step={buttonStep}
      smallStep={buttonStep}
      largeStep={buttonStep}
      keyboardStep={1}
      snapOnStep={false}
      format={{ maximumFractionDigits: 0, useGrouping: false }}
      onValueChange={(value) => setDraft({ source: distance, value })}
      onValueCommitted={(value) => {
        const nextDistance =
          value === null
            ? distance === MIXED_VALUE
              ? null
              : distance
            : normalizeDistance(value);
        setDraft({ source: distance, value: nextDistance });
        if (
          nextDistance !== null &&
          (distance === MIXED_VALUE || nextDistance !== distance)
        ) {
          onCommit(nextDistance);
        }
      }}
      onClick={(event) => event.stopPropagation()}
      onKeyDown={(event) => event.stopPropagation()}
      inputProps={{
        className: cn(
          "text-primary placeholder:text-primary",
          tile && "w-7 md:text-xs",
        ),
        placeholder: distance === MIXED_VALUE ? "Mixed" : undefined,
        inputMode: "numeric",
        onChange: (event) => event.stopPropagation(),
        onKeyDown: (event) => {
          event.stopPropagation();
          if (event.key !== "Enter") return;
          event.preventDefault();
          event.currentTarget.blur();
        },
      }}
    />
  );
  return (
    <Tooltip>
      <TooltipTrigger>
        <span className="inline-flex">{input}</span>
      </TooltipTrigger>
      <TooltipContent side="top">
        {distance === MIXED_VALUE ? "Distance · Mixed" : "Distance"}
      </TooltipContent>
    </Tooltip>
  );
}

function ClipControl({
  tile,
  selection,
  clip,
  onChange,
}: {
  tile: boolean;
  selection: boolean;
  clip: Clip | typeof MIXED_VALUE;
  onChange: (clip: Clip) => void;
}) {
  return (
    <SegmentedControl<Clip | typeof MIXED_VALUE>
      aria-label={
        clip === MIXED_VALUE ? "Picture clipping: Mixed" : "Picture clipping"
      }
      value={clip}
      onValueChange={(value) => {
        if (value !== MIXED_VALUE && value !== clip) onChange(value);
      }}
      className={cn(
        "h-8 w-[68px] shrink-0 bg-transparent",
        tile && "w-12 gap-0",
        selection && "h-10 w-20",
      )}
      onClick={(event) => event.stopPropagation()}
      onKeyDown={(event) => event.stopPropagation()}
    >
      {pictureClipOptions.map(({ value, label }) => (
        <Tooltip key={value}>
          <TooltipTrigger>
            <SegmentedControlItem
              value={value}
              aria-label={label}
              className={cn(
                "h-full px-0 text-xs hover:bg-primary-hover/50 data-checked:bg-primary data-checked:shadow-none data-checked:hover:bg-primary-hover/60",
                tile && "text-[10px]",
              )}
            >
              {label[0]}
            </SegmentedControlItem>
          </TooltipTrigger>
          <TooltipContent side="top">Clipping · {label}</TooltipContent>
        </Tooltip>
      ))}
    </SegmentedControl>
  );
}

export function PlacementAnchorControl({
  label,
  value,
  onValueChange,
  className,
  preserveCanvasFocus = false,
}: {
  label: string;
  value: PlacementAnchor;
  onValueChange: (anchor: PlacementAnchor) => void;
  className?: string;
  preserveCanvasFocus?: boolean;
}) {
  return (
    <SegmentedControl<PlacementAnchor>
      aria-label={label}
      value={value}
      onValueChange={onValueChange}
      className={cn("h-8 shrink-0 bg-transparent", className)}
      onClick={(event) => event.stopPropagation()}
      onKeyDown={(event) => {
        if (
          !preserveCanvasFocus ||
          [
            "ArrowLeft",
            "ArrowRight",
            "ArrowUp",
            "ArrowDown",
            " ",
            "Enter",
          ].includes(event.key)
        )
          event.stopPropagation();
      }}
    >
      {placementAnchors.map(({ value, label, x, y }) => (
        <Tooltip key={value}>
          <TooltipTrigger>
            <SegmentedControlItem
              value={value}
              aria-label={label}
              onPointerDown={(event) => {
                if (preserveCanvasFocus) event.preventDefault();
              }}
              className="size-6 flex-none px-0"
            >
              <AnchorIcon x={x} y={y} />
            </SegmentedControlItem>
          </TooltipTrigger>
          <TooltipContent side="top">Anchor · {label}</TooltipContent>
        </Tooltip>
      ))}
    </SegmentedControl>
  );
}

function AnchorIcon({ x, y }: { x: number; y: number }) {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
      <rect
        x="3"
        y="3"
        width="10"
        height="10"
        rx="0.5"
        fill="none"
        stroke="currentColor"
        strokeOpacity="0.6"
      />
      <circle cx={3 + 10 * x} cy={3 + 10 * y} r="2.2" fill="currentColor" />
    </svg>
  );
}

export function CompactAnchorControl({
  value,
  onValueChange,
}: {
  value: PlacementAnchor;
  onValueChange: (anchor: PlacementAnchor) => void;
}) {
  const [open, setOpen] = useState(false);
  const anchor = placementAnchors.find((item) => item.value === value)!;
  return (
    <Popover open={open} onOpenChange={setOpen} modal={false}>
      <PopoverTrigger>
        <button
          type="button"
          aria-label={`Anchor · ${anchor.label}`}
          title={`Anchor · ${anchor.label}`}
          className="flex size-6 cursor-pointer items-center justify-center rounded border border-separator hover:bg-primary-hover/50 focus-visible:focus-ring"
        >
          <AnchorIcon x={anchor.x} y={anchor.y} />
        </button>
      </PopoverTrigger>
      <PopoverContent
        side="top"
        sideOffset={6}
        className="rounded-md border border-default bg-screen p-1 shadow-sm"
      >
        <PlacementAnchorControl
          label="Anchor"
          value={value}
          onValueChange={(next) => {
            onValueChange(next);
            setOpen(false);
          }}
        />
      </PopoverContent>
    </Popover>
  );
}
