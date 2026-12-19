import { useState } from "react";
import { NumberInput } from "~/components/ui/number-input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "~/components/ui/select";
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
          tile && "w-28 justify-between gap-1",
          selection && "h-10 gap-1",
          className,
        )}
        {...props}
      >
        <DistanceInput
          compact
          selection={selection}
          distance={normalizedDistance}
          isSelected={isSelected}
          onCommit={onDistanceChange}
        />
        <ClipSelect selection={selection} clip={clip} onChange={onClipChange} />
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
            <ClipSelect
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
        <ClipSelect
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
      <ClipSelect clip={clip} onActivate={onActivate} onChange={onClipChange} />
    </Toolbar>
  );
}

function DistanceInput({
  compact = false,
  selection = false,
  distance,
  isSelected,
  className,
  onActivate,
  onCommit,
}: {
  compact?: boolean;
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
      stepperLayout="vertical"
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
        compact && !selection && "h-9",
        className,
      )}
      onPointerDownCapture={() => onActivate?.()}
      onFocusCapture={() => onActivate?.()}
      onClick={(event) => event.stopPropagation()}
      onKeyDown={(event) => event.stopPropagation()}
      inputProps={{
        className: "text-primary placeholder:text-primary",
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

function ClipSelect({
  selection = false,
  clip,
  className,
  onActivate,
  onChange,
}: {
  selection?: boolean;
  clip: Clip | typeof MIXED_VALUE;
  className?: string;
  onActivate?: () => void;
  onChange: (clip: Clip) => void;
}) {
  const options = [
    { value: Clip.Sky, label: "Sky" },
    { value: Clip.Ground, label: "Ground" },
    { value: Clip.Unclipped, label: "Unclipped" },
  ];

  return (
    <Select<Clip>
      modal={false}
      items={options}
      value={clip === MIXED_VALUE ? null : clip}
      onValueChange={(value) => {
        if (value === null) return;
        onActivate?.();
        onChange(value);
      }}
    >
      <Tooltip>
        <TooltipTrigger>
          <SelectTrigger
            aria-label={`Picture clipping: ${getClipLabel(clip)}`}
            className={cn(
              "min-w-0 shrink-0 justify-center px-0 py-0 text-primary hover:bg-primary-hover/50 data-[placeholder]:text-primary",
              selection ? "h-10 w-10" : "h-9 w-9",
              clip === MIXED_VALUE && "w-14",
              className,
            )}
            onClick={(event) => event.stopPropagation()}
            onKeyDown={(event) => event.stopPropagation()}
          >
            <SelectValue>{getClipCode(clip)}</SelectValue>
          </SelectTrigger>
        </TooltipTrigger>
        <TooltipContent side="top">
          Clipping · {getClipLabel(clip)}
        </TooltipContent>
      </Tooltip>
      <SelectContent
        alignItemWithTrigger={false}
        sideOffset={4}
        className="min-w-32"
        onClick={(event) => event.stopPropagation()}
        onKeyDown={(event) => event.stopPropagation()}
      >
        {options.map((option) => (
          <SelectItem key={option.value} value={option.value}>
            {option.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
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
