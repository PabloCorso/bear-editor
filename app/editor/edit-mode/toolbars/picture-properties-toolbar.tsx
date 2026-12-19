import { useState } from "react";
import { NumberInput } from "~/components/ui/number-input";
import {
  SegmentedControl,
  SegmentedControlItem,
} from "~/components/ui/segmented-control";
import {
  Popover,
  PopoverTrigger,
  type PopoverContentProps,
} from "~/components/ui/popover";
import {
  Toolbar,
  ToolbarSeparator,
  type ToolbarProps,
} from "~/components/ui/toolbar";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "~/components/ui/tooltip";
import { Clip } from "~/editor/elma-types";
import { cn } from "~/utils/misc";

import {
  SettingsPopoverContent,
  SettingsPopoverFields,
} from "./settings-popover";

import {
  MIN_PICTURE_DISTANCE as MIN_DISTANCE,
  MAX_PICTURE_DISTANCE as MAX_DISTANCE,
  PICTURE_DISTANCE_STEP,
  normalizeDistance,
} from "~/editor/helpers/picture-properties";
export { normalizeDistance } from "~/editor/helpers/picture-properties";
const MIXED_VALUE = "mixed";

type PicturePropertyValue = number | typeof MIXED_VALUE;

type PicturePropertiesToolbarProps = Omit<ToolbarProps, "children"> & {
  distance: PicturePropertyValue;
  clip: Clip | typeof MIXED_VALUE;
  isSelected?: boolean;
  variant?:
    | "inline"
    | "stacked"
    | "compact-inline"
    | "summary-popover"
    | "popover-content";
  popoverContentProps?: PopoverContentProps;
  density?: "tile" | "selection";
  propertiesTitle?: string;
  onActivate?: () => void;
  onDistanceChange: (distance: number) => void;
  onClipChange: (clip: Clip) => void;
};

export function PicturePropertiesToolbar({
  distance,
  clip,
  isSelected = true,
  variant = "inline",
  density,
  onActivate,
  onDistanceChange,
  onClipChange,
  popoverContentProps,
  propertiesTitle = "Picture properties",
  className,
  ...props
}: PicturePropertiesToolbarProps) {
  const normalizedDistance =
    distance === MIXED_VALUE ? MIXED_VALUE : normalizeDistance(distance);

  if (variant === "compact-inline") {
    const tile = density === "tile";
    const selection = density === "selection";

    return (
      <Toolbar
        role="group"
        aria-label="Picture properties"
        className={cn(
          "shrink-0 gap-1 rounded-md border-0 bg-transparent p-0 shadow-none",
          tile && "w-28 justify-between gap-0.5",
          selection && "h-10 gap-1",
          className,
        )}
        {...props}
      >
        <DistanceInput
          compact
          tile={tile}
          selection={selection}
          distance={normalizedDistance}
          isSelected={isSelected}
          onCommit={onDistanceChange}
        />
        <ClipButtons
          tile={tile}
          selection={selection}
          clip={clip}
          onChange={onClipChange}
        />
      </Toolbar>
    );
  }

  if (variant === "summary-popover" || variant === "popover-content") {
    const distanceLabel = getDistanceLabel(distance);
    const summaryLabel = `${distanceLabel} (${getClipCode(clip)})`;

    const content = (
      <SettingsPopoverContent
        title={propertiesTitle}
        closeLabel={`Close ${propertiesTitle.toLowerCase()}`}
        {...popoverContentProps}
      >
        <SettingsPopoverFields>
          <div
            className="contents"
            onClick={(event) => event.stopPropagation()}
          >
            <span className="text-xs font-bold text-secondary">Distance</span>
            <DistanceInput
              className="justify-self-end"
              distance={normalizedDistance}
              isSelected={isSelected}
              onActivate={onActivate}
              onCommit={onDistanceChange}
            />
          </div>
          <div className="contents">
            <span className="text-xs font-bold text-secondary">Clip</span>
            <ClipButtons
              className="justify-self-end"
              clip={clip}
              onActivate={onActivate}
              onChange={onClipChange}
            />
          </div>
        </SettingsPopoverFields>
      </SettingsPopoverContent>
    );

    if (variant === "popover-content") return content;

    return (
      <Popover modal={false}>
        <PopoverTrigger>
          <button
            type="button"
            className={cn(
              "flex h-6 w-full cursor-pointer items-center justify-center truncate rounded border-0 bg-transparent px-1.5 text-center text-[11px] leading-3 outline-hidden hover:bg-primary-hover/50 hover:text-primary focus-visible:focus-ring aria-expanded:bg-primary-hover/50 aria-expanded:text-primary",
              isSelected ? "text-primary" : "text-secondary",
              className,
            )}
            aria-label={`Edit picture properties: distance ${normalizedDistance}, ${getClipLabel(clip)} clipping`}
            onClick={(event) => {
              event.stopPropagation();
              onActivate?.();
            }}
          >
            <span className="w-full truncate text-center tabular-nums">
              {summaryLabel}
            </span>
          </button>
        </PopoverTrigger>
        {content}
      </Popover>
    );
  }

  if (variant === "stacked") {
    return (
      <Toolbar
        orientation="vertical"
        className={cn("gap-1 rounded-md p-1", className)}
        {...props}
      >
        <ClipButtons
          clip={clip}
          onActivate={onActivate}
          onChange={onClipChange}
        />
        <DistanceInput
          distance={normalizedDistance}
          isSelected={isSelected}
          onActivate={onActivate}
          onCommit={onDistanceChange}
        />
      </Toolbar>
    );
  }

  return (
    <Toolbar className={cn("gap-1", className)} {...props}>
      <DistanceInput
        distance={normalizedDistance}
        isSelected={isSelected}
        onActivate={onActivate}
        onCommit={onDistanceChange}
      />
      <ToolbarSeparator />
      <ClipButtons
        clip={clip}
        onActivate={onActivate}
        onChange={onClipChange}
      />
    </Toolbar>
  );
}

function DistanceInput({
  compact = false,
  tile = false,
  selection = false,
  distance,
  isSelected,
  className,
  onActivate,
  onCommit,
}: {
  compact?: boolean;
  tile?: boolean;
  selection?: boolean;
  distance: PicturePropertyValue;
  isSelected: boolean;
  className?: string;
  onActivate?: () => void;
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

  const input = (
    <NumberInput
      aria-label="Picture distance"
      size="sm"
      stepperLayout={selection ? "vertical" : compact ? "none" : "horizontal"}
      label={selection ? "Distance" : undefined}
      value={draft.value}
      min={MIN_DISTANCE}
      max={MAX_DISTANCE}
      step={PICTURE_DISTANCE_STEP}
      smallStep={PICTURE_DISTANCE_STEP}
      largeStep={PICTURE_DISTANCE_STEP}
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
      className={cn(
        isSelected ? "text-white" : "text-secondary",
        tile && "h-7",
        className,
      )}
      onPointerDownCapture={() => onActivate?.()}
      onFocusCapture={() => onActivate?.()}
      onClick={(event) => event.stopPropagation()}
      onKeyDown={(event) => event.stopPropagation()}
      inputProps={{
        className: selection
          ? "text-primary placeholder:text-primary"
          : compact
            ? tile
              ? "w-10 px-1"
              : "w-12 px-1"
            : undefined,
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
  if (!compact || selection) return input;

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

function ClipButtons({
  tile = false,
  selection = false,
  clip,
  className,
  onActivate,
  onChange,
}: {
  tile?: boolean;
  selection?: boolean;
  clip: Clip | typeof MIXED_VALUE;
  className?: string;
  onActivate?: () => void;
  onChange: (clip: Clip) => void;
}) {
  const options = [
    { value: Clip.Sky, label: "S", title: "Sky" },
    { value: Clip.Ground, label: "G", title: "Ground" },
    { value: Clip.Unclipped, label: "U", title: "Unclipped" },
  ];

  return (
    <SegmentedControl<Clip | typeof MIXED_VALUE>
      aria-label={
        clip === MIXED_VALUE ? "Picture clipping: mixed" : "Picture clipping"
      }
      value={clip}
      onValueChange={(value) => {
        if (value === MIXED_VALUE) return;
        onActivate?.();
        onChange(value);
      }}
      onClick={(event) => event.stopPropagation()}
      onKeyDown={(event) => event.stopPropagation()}
      className={cn(
        "shrink-0",
        selection ? "h-10" : tile ? "h-7" : "h-6",
        className,
      )}
    >
      {options.map((option) => (
        <Tooltip key={option.value}>
          <TooltipTrigger>
            <SegmentedControlItem
              value={option.value}
              aria-label={option.title}
              className={cn(
                "flex-none px-0 font-semibold text-primary hover:bg-primary-hover/30 data-checked:bg-primary-hover/80 data-checked:hover:bg-primary-hover/80",
                selection
                  ? "h-9 w-7 text-sm"
                  : tile
                    ? "h-6 w-5 text-xs"
                    : "h-5 w-6 text-xs",
              )}
            >
              {option.label}
            </SegmentedControlItem>
          </TooltipTrigger>
          <TooltipContent side="top">{option.title}</TooltipContent>
        </Tooltip>
      ))}
    </SegmentedControl>
  );
}

function getClipCode(clip: Clip | typeof MIXED_VALUE) {
  if (clip === MIXED_VALUE) return "Mixed";
  if (clip === Clip.Unclipped) return "U";
  if (clip === Clip.Ground) return "G";
  return "S";
}

function getClipLabel(clip: Clip | typeof MIXED_VALUE) {
  if (clip === MIXED_VALUE) return "Mixed";
  if (clip === Clip.Unclipped) return "Unclipped";
  if (clip === Clip.Ground) return "Ground";
  return "Sky";
}

function getDistanceLabel(distance: PicturePropertyValue) {
  return distance === MIXED_VALUE ? "Mixed" : String(distance);
}
