import { useState } from "react";
import { NumberInput } from "~/components/ui/number-input";
import { ArrowCounterClockwiseIcon } from "@phosphor-icons/react/dist/ssr";
import { Button, IconButton } from "~/components/ui/button";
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
  defaultDistance?: number;
  defaultClip?: Clip;
  isSelected?: boolean;
  variant?:
    | "inline"
    | "stacked"
    | "compact-inline"
    | "summary-popover"
    | "popover-content";
  popoverContentProps?: PopoverContentProps;
  /** The picture picker uses fixed 96px cells. */
  density?: "tile";
  propertiesTitle?: string;
  onActivate?: () => void;
  onDistanceChange: (distance: number) => void;
  onClipChange: (clip: Clip) => void;
  onResetDefaults?: () => void;
};

export function PicturePropertiesToolbar({
  distance,
  clip,
  defaultDistance,
  defaultClip,
  isSelected = true,
  variant = "inline",
  density,
  onActivate,
  onDistanceChange,
  onClipChange,
  onResetDefaults,
  popoverContentProps,
  propertiesTitle = "Picture properties",
  className,
  ...props
}: PicturePropertiesToolbarProps) {
  const normalizedDistance =
    distance === MIXED_VALUE ? MIXED_VALUE : normalizeDistance(distance);
  const normalizedDefaultDistance =
    defaultDistance === undefined
      ? undefined
      : normalizeDistance(defaultDistance);

  if (variant === "compact-inline") {
    const tile = density === "tile";
    const isDefault =
      normalizedDistance === normalizedDefaultDistance && clip === defaultClip;

    return (
      <Toolbar
        role="group"
        aria-label="Picture properties"
        className={cn(
          "shrink-0 gap-1 rounded-md border-0 bg-transparent p-0 shadow-none",
          tile && "w-[96px] justify-between gap-0",
          className,
        )}
        {...props}
      >
        <DistanceInput
          compact
          tile={tile}
          distance={normalizedDistance}
          isSelected={isSelected}
          onCommit={onDistanceChange}
        />
        <ClipButtons
          compact
          tile={tile}
          clip={clip}
          isSelected={isSelected}
          onChange={onClipChange}
        />
        {onResetDefaults && !tile && (
          <PictureDefaultsButton
            disabled={isDefault}
            onReset={onResetDefaults}
          />
        )}
      </Toolbar>
    );
  }

  if (variant === "summary-popover" || variant === "popover-content") {
    const hasDefaults =
      normalizedDefaultDistance !== undefined && defaultClip !== undefined;
    const distanceLabel = getDistanceLabel(distance);
    const summaryLabel = `${distanceLabel} (${getClipCode(clip)})`;
    const isDefault =
      hasDefaults &&
      normalizedDistance !== MIXED_VALUE &&
      normalizedDistance === normalizedDefaultDistance &&
      clip !== MIXED_VALUE &&
      clip === defaultClip;

    const content = (
      <SettingsPopoverContent
        title={propertiesTitle}
        closeLabel={`Close ${propertiesTitle.toLowerCase()}`}
        {...popoverContentProps}
        isDefault={isDefault}
        onReset={
          onResetDefaults && hasDefaults
            ? (event) => {
                event.stopPropagation();
                onActivate?.();
                onResetDefaults();
              }
            : undefined
        }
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
              isSelected={isSelected}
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
          isSelected={isSelected}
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
        isSelected={isSelected}
        onActivate={onActivate}
        onChange={onClipChange}
      />
    </Toolbar>
  );
}

function DistanceInput({
  compact = false,
  tile = false,
  distance,
  isSelected,
  className,
  onActivate,
  onCommit,
}: {
  compact?: boolean;
  tile?: boolean;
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
      hideStepper={compact}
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
      className={cn(isSelected ? "text-white" : "text-secondary", className)}
      onPointerDownCapture={() => onActivate?.()}
      onFocusCapture={() => onActivate?.()}
      onClick={(event) => event.stopPropagation()}
      onKeyDown={(event) => event.stopPropagation()}
      inputProps={{
        className: compact ? (tile ? "w-9 px-0" : "w-12 px-1") : undefined,
        placeholder:
          distance === MIXED_VALUE ? (compact ? "–" : "Mixed") : undefined,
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
  if (!compact) return input;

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

function ClipButton({
  tile = false,
  label,
  title,
  isActive,
  isSelected,
  onClick,
}: {
  tile?: boolean;
  label: string;
  title: string;
  isActive: boolean;
  isSelected: boolean;
  onClick: () => void;
}) {
  const button = (
    <Button
      type="button"
      size="sm"
      className={cn(
        "h-6 min-w-6 px-1.5 py-0 text-xs leading-none",
        tile && "h-6 w-5 min-w-0 rounded px-0",
        isSelected ? "text-primary" : "text-secondary",
        isActive &&
          (isSelected
            ? "bg-primary-hover/50"
            : "bg-primary/60 text-primary hover:bg-primary-hover/50"),
      )}
      aria-label={title}
      aria-pressed={isActive}
      onClick={(event) => {
        event.stopPropagation();
        onClick();
      }}
    >
      {label}
    </Button>
  );

  return (
    <Tooltip>
      <TooltipTrigger>{button}</TooltipTrigger>
      <TooltipContent side="top">{title}</TooltipContent>
    </Tooltip>
  );
}

function ClipButtons({
  compact = false,
  tile = false,
  clip,
  isSelected,
  className,
  onActivate,
  onChange,
}: {
  compact?: boolean;
  tile?: boolean;
  clip: Clip | typeof MIXED_VALUE;
  isSelected: boolean;
  className?: string;
  onActivate?: () => void;
  onChange: (clip: Clip) => void;
}) {
  return (
    <div
      role="group"
      aria-label={
        clip === MIXED_VALUE ? "Picture clipping: mixed" : "Picture clipping"
      }
      className={cn(
        "inline-flex shrink-0 items-center gap-0.5",
        tile && "gap-0",
        className,
      )}
      onKeyDown={(event) => event.stopPropagation()}
    >
      {clip === MIXED_VALUE && !compact && (
        <>
          <span className="px-1 text-xs text-secondary">Mixed</span>
          <span
            aria-hidden="true"
            className="mx-1 h-4 w-px border-l border-default"
          />
        </>
      )}
      {[
        { value: Clip.Sky, label: "S", title: "Sky" },
        { value: Clip.Ground, label: "G", title: "Ground" },
        { value: Clip.Unclipped, label: "U", title: "Unclipped" },
      ].map(({ value, label, title }) => (
        <ClipButton
          key={value}
          tile={tile}
          label={label}
          title={title}
          isActive={clip === value}
          isSelected={isSelected}
          onClick={() => {
            onActivate?.();
            onChange(value);
          }}
        />
      ))}
    </div>
  );
}

export function PictureDefaultsButton({
  disabled,
  onReset,
  className,
}: {
  disabled?: boolean;
  onReset: () => void;
  className?: string;
}) {
  return (
    <Tooltip>
      <TooltipTrigger>
        <IconButton
          type="button"
          size="sm"
          iconSize="sm"
          className={cn("h-6 w-6 text-secondary hover:text-primary", className)}
          aria-label="Reset defaults"
          disabled={disabled}
          onClick={(event) => {
            event.stopPropagation();
            onReset();
          }}
          onKeyDown={(event) => event.stopPropagation()}
        >
          <ArrowCounterClockwiseIcon aria-hidden="true" />
        </IconButton>
      </TooltipTrigger>
      <TooltipContent side="top">Reset defaults</TooltipContent>
    </Tooltip>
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
