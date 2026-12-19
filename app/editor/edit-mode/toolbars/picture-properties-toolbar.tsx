import { useState } from "react";
import { NumberInput } from "~/components/ui/number-input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "~/components/ui/select";
import { Toolbar, type ToolbarProps } from "~/components/ui/toolbar";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "~/components/ui/tooltip";
import { Clip } from "~/editor/elma-types";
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
        tile && "w-24 max-w-full justify-center",
        selection && "h-10",
        className,
      )}
      {...props}
    >
      <DistanceInput
        selection={selection}
        distance={normalizedDistance}
        onCommit={onDistanceChange}
      />
      {clip !== undefined && onClipChange && (
        <ClipSelect selection={selection} clip={clip} onChange={onClipChange} />
      )}
    </Toolbar>
  );
}

function DistanceInput({
  selection = false,
  distance,
  onCommit,
}: {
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
  onChange,
}: {
  selection?: boolean;
  clip: Clip | typeof MIXED_VALUE;
  onChange: (clip: Clip) => void;
}) {
  return (
    <Select<Clip>
      modal={false}
      items={pictureClipOptions}
      value={clip === MIXED_VALUE ? null : clip}
      onValueChange={(value) => {
        if (value === null) return;
        onChange(value);
      }}
    >
      <Tooltip>
        <TooltipTrigger>
          <SelectTrigger
            variant="button"
            aria-label={`Picture clipping: ${getClipLabel(clip)}`}
            className={cn(
              "min-w-0 shrink-0 justify-center px-0 py-0 font-normal text-primary",
              selection ? "h-10 w-7" : "h-8 w-6",
            )}
            onClick={(event) => event.stopPropagation()}
            onKeyDown={(event) => event.stopPropagation()}
          >
            <SelectValue>
              {clip === MIXED_VALUE ? (
                getClipCode(clip)
              ) : (
                <>
                  <span className="opacity-65">(</span>
                  {getClipCode(clip)}
                  <span className="opacity-65">)</span>
                </>
              )}
            </SelectValue>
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
        {pictureClipOptions.map((option) => (
          <SelectItem key={option.value} value={option.value}>
            {option.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

function getClipCode(clip: Clip | typeof MIXED_VALUE) {
  if (clip === MIXED_VALUE) return "–";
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
