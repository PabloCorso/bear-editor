import { PictureIcon } from "~/components/sprite-icon";
import { Toolbar } from "~/components/ui/toolbar";
import { IconButton } from "~/components/ui/button";
import { ArrowCounterClockwiseIcon } from "@phosphor-icons/react/dist/ssr";
import { Clip, Mask } from "~/editor/elma-types";
import { checkModifierKey, cn } from "~/utils/misc";
import { useEffect, useRef } from "react";
import { PicturePropertiesToolbar } from "./picture-properties-toolbar";
import { useToolSelection } from "./tool";

export const pickerColumnClassName = "w-[96px]";
const pickerLabelClassName = "max-w-[96px]";
const PICKER_PREVIEW_MAX_WIDTH_PX = 96;
const PICKER_PREVIEW_MAX_HEIGHT_PX = 86;
const PICKER_PREVIEW_MIN_SIZE_PX = 34;
const TRUE_SIZE_PREVIEW_WEIGHT = 0.3;
const LONG_PRESS_DELAY_MS = 500;
const LONG_PRESS_MOVE_TOLERANCE_PX = 8;
const spriteTitles: Record<string, string> = {
  qgrass: "Grass",
  st3top: "Stone 3 top",
  supphred: "Support horizontal",
  suppvred: "Support vertical",
  susp: "Suspension",
  suspdown: "Suspension down",
  suspup: "Suspension up",
};

export function getTexturePreviewClassName(mask: string) {
  return mask === Mask.Litt ? "h-3 w-3" : "h-full w-full";
}

export function getTextureFillPreviewProps(width?: number, height?: number) {
  return {
    previewClassName: "aspect-square w-16 max-w-full bg-repeat",
    previewStyle: {
      backgroundSize:
        width && height ? `${width / 2}px ${height / 2}px` : undefined,
    },
  };
}

type PictureTexturePickerItem = {
  key: string;
  label: string;
  secondaryLabel?: string;
  title?: string;
  previewSrc?: string;
  preview?: React.ReactNode;
  labelAction?: React.ReactNode;
  previewClassName?: string;
  previewStyle?: React.CSSProperties;
  width?: number;
  height?: number;
  isSelected: boolean;
  onActivate: () => void;
};

type PickerItemProperties = {
  distance: number;
  clip: Clip;
  onDistanceChange: (distance: number) => void;
  onClipChange: (clip: Clip) => void;
};

type PickerItem = PictureTexturePickerItem &
  (PickerItemProperties | Partial<Record<keyof PickerItemProperties, never>>);

type PictureTexturePickerProps = {
  items: PickerItem[];
  maxSpriteDimension?: number;
  label?: string;
  header?: React.ReactNode;
  compact?: boolean;
  secondaryHeader?: React.ReactNode;
  onReset?: () => void;
  rowHeaders?: Record<string, React.ReactNode>;
  maxColumns?: 4 | 6;
  embedded?: boolean;
  selectionScope?: string;
  selectedKeys?: string[];
  onSelectionChange?: (keys: string[]) => void;
};

export function PictureTexturePicker({
  items,
  maxSpriteDimension = 1,
  label,
  header,
  compact = false,
  secondaryHeader,
  onReset,
  rowHeaders,
  maxColumns = 6,
  embedded = false,
  selectionScope,
  selectedKeys,
  onSelectionChange,
}: PictureTexturePickerProps) {
  const onSelect = useToolSelection();
  const anchor = useRef<string | undefined>(undefined);
  const rangeBase = useRef<string[] | undefined>(undefined);
  const lastSelection = useRef<string[] | undefined>(undefined);
  const pendingPress = useRef<{
    pointerId: number;
    x: number;
    y: number;
    timer: number;
  } | null>(null);
  // A long press toggles selection on the timer, not on the ensuing click.
  const suppressClick = useRef(false);

  function cancelLongPress() {
    const pending = pendingPress.current;
    if (!pending) return;
    window.clearTimeout(pending.timer);
    pendingPress.current = null;
  }

  useEffect(() => {
    anchor.current = undefined;
    rangeBase.current = undefined;
    lastSelection.current = undefined;
    return cancelLongPress;
  }, [selectionScope]);

  function applySelection(keys: string[]) {
    lastSelection.current = keys;
    onSelectionChange?.(keys);
  }

  function toggleItem(key: string) {
    if (!onSelectionChange || !selectedKeys) return;
    rangeBase.current = undefined;
    anchor.current = key;
    const next = selectedKeys.includes(key)
      ? selectedKeys.filter((selected) => selected !== key)
      : [...selectedKeys, key];
    if (next.length) applySelection(next);
  }

  function startLongPress(
    item: PickerItem,
    event: React.PointerEvent<HTMLButtonElement>,
  ) {
    cancelLongPress();
    suppressClick.current = false;
    if (event.pointerType !== "touch" || !event.isPrimary || !onSelectionChange)
      return;
    pendingPress.current = {
      pointerId: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      timer: window.setTimeout(() => {
        pendingPress.current = null;
        suppressClick.current = true;
        toggleItem(item.key);
      }, LONG_PRESS_DELAY_MS),
    };
  }

  function moveLongPress(event: React.PointerEvent<HTMLButtonElement>) {
    const pending = pendingPress.current;
    if (
      pending?.pointerId === event.pointerId &&
      Math.hypot(event.clientX - pending.x, event.clientY - pending.y) >
        LONG_PRESS_MOVE_TOLERANCE_PX
    ) {
      suppressClick.current = true;
      cancelLongPress();
    }
  }

  function finishLongPress(event: React.PointerEvent<HTMLButtonElement>) {
    if (pendingPress.current?.pointerId === event.pointerId) cancelLongPress();
  }

  function selectItem(
    item: PickerItem,
    event: React.MouseEvent<HTMLButtonElement>,
  ) {
    if (suppressClick.current && event.detail !== 0) {
      suppressClick.current = false;
      event.preventDefault();
      return;
    }
    if (!onSelectionChange || !selectedKeys) {
      item.onActivate();
      onSelect?.();
      return;
    }
    if (event.shiftKey) {
      const last = lastSelection.current;
      if (
        !last ||
        last.length !== selectedKeys.length ||
        !last.every((key, index) => key === selectedKeys[index])
      ) {
        anchor.current = undefined;
        rangeBase.current = undefined;
      }
      anchor.current ??= selectedKeys.at(-1);
      rangeBase.current ??= selectedKeys;
      const start = items.findIndex(({ key }) => key === anchor.current);
      const end = items.indexOf(item);
      const range =
        start < 0
          ? [item.key]
          : items
              .slice(Math.min(start, end), Math.max(start, end) + 1)
              .map(({ key }) => key);
      if (start > end) range.reverse();
      applySelection([...new Set([...rangeBase.current, ...range])]);
      return;
    }
    rangeBase.current = undefined;
    anchor.current = item.key;
    if (checkModifierKey(event.nativeEvent)) {
      toggleItem(item.key);
      return;
    }
    applySelection([item.key]);
    onSelect?.();
  }

  function renderLabel(item: PickerItem) {
    return (
      <span
        title={item.title}
        className={cn(
          "flex items-baseline justify-between gap-1 text-[10px] leading-3",
          pickerLabelClassName,
          compact && "max-w-full",
          item.labelAction &&
            "pointer-events-none absolute top-1 left-1/2 h-3 w-[96px] -translate-x-1/2 items-center px-4",
          item.labelAction && compact && "top-0 max-w-full",
        )}
      >
        <span
          className={cn(
            "min-w-0 flex-1 truncate text-left font-medium text-secondary group-hover:text-primary",
            item.labelAction && "text-center group-hover/tile:text-primary",
            item.isSelected && "text-primary",
          )}
        >
          {item.label}
        </span>
        {item.secondaryLabel ? (
          <span
            className={cn(
              "shrink-0 text-right text-[9px] font-normal text-secondary/70 group-hover:text-primary/70",
              item.labelAction && "group-hover/tile:text-primary/70",
              item.isSelected && "text-primary/70",
            )}
          >
            {item.secondaryLabel}
          </span>
        ) : null}
        {item.labelAction && (
          <span className="pointer-events-auto absolute right-0 inline-flex">
            {item.labelAction}
          </span>
        )}
      </span>
    );
  }

  function renderGrid(gridItems: PickerItem[]) {
    const compactProperties =
      compact && gridItems.some((item) => item.distance !== undefined);
    return (
      <ul
        className={cn(
          "grid w-full items-stretch gap-x-2",
          compact ? "gap-y-4" : "gap-y-6",
          !compact && !rowHeaders && "picture-picker-grid",
          compactProperties
            ? "grid-cols-1 @min-[184px]:grid-cols-2 @min-[280px]:grid-cols-3 @min-[376px]:grid-cols-4"
            : compact
              ? "grid-cols-3 @min-[280px]:grid-cols-4"
              : "grid-cols-1 @min-[200px]:grid-cols-2 @min-[304px]:grid-cols-3 @min-[408px]:grid-cols-4",
          maxColumns === 6 &&
            (compactProperties
              ? "@min-[472px]:grid-cols-5 @min-[568px]:grid-cols-6"
              : compact
                ? "@min-[400px]:grid-cols-6"
                : "@min-[512px]:grid-cols-5 @min-[616px]:grid-cols-6"),
        )}
      >
        {gridItems.map((item) => (
          <li
            key={item.key}
            ref={
              item.isSelected && (!selectedKeys || selectedKeys[0] === item.key)
                ? scrollSelectedPickerItemIntoView
                : undefined
            }
            className="group/tile relative flex min-w-0 flex-col items-center gap-1"
          >
            <button
              className={cn(
                "group flex cursor-pointer flex-col items-center rounded select-none [-webkit-touch-callout:none] hover:bg-primary-hover/50 hover:text-primary",
                compact
                  ? "w-full max-w-[96px] gap-1"
                  : `${pickerColumnClassName} pt-1`,
                item.isSelected && "bg-primary-hover/50 text-primary",
              )}
              type="button"
              aria-label={item.title ?? item.label}
              title={item.labelAction ? item.title : undefined}
              aria-pressed={item.isSelected}
              onPointerDown={(event) => startLongPress(item, event)}
              onPointerMove={moveLongPress}
              onPointerUp={finishLongPress}
              onPointerCancel={finishLongPress}
              onLostPointerCapture={finishLongPress}
              onContextMenu={(event) => event.preventDefault()}
              onClick={(event) => selectItem(item, event)}
            >
              {item.labelAction ? (
                <span aria-hidden className="h-3" />
              ) : (
                renderLabel(item)
              )}
              <span
                className={cn(
                  "inline-flex items-center justify-center rounded",
                  compact && "h-16 w-full",
                  !compact && "h-[86px] w-[96px]",
                )}
              >
                <span
                  className="inline-flex items-center justify-center"
                  style={
                    compact
                      ? { width: "100%", height: "100%" }
                      : getPreviewFrameStyle({
                          width: item.width,
                          height: item.height,
                          maxSpriteDimension,
                        })
                  }
                >
                  {item.preview ?? (
                    <PictureIcon
                      className={item.previewClassName ?? "h-full w-full"}
                      src={item.previewSrc}
                      style={item.previewStyle}
                    />
                  )}
                </span>
              </span>
            </button>
            {item.labelAction && renderLabel(item)}
            {item.distance !== undefined && item.clip !== undefined && (
              <div
                className={cn(
                  "w-24 max-w-full transition-opacity",
                  !item.isSelected &&
                    "opacity-60 group-focus-within/tile:opacity-100 group-hover/tile:opacity-100",
                )}
              >
                <PicturePropertiesToolbar
                  variant="compact-inline"
                  density="tile"
                  distance={item.distance}
                  clip={item.clip}
                  onDistanceChange={item.onDistanceChange}
                  onClipChange={item.onClipChange}
                />
              </div>
            )}
          </li>
        ))}
      </ul>
    );
  }

  const groups: {
    key: string;
    header: React.ReactNode;
    items: PickerItem[];
  }[] = [];
  if (rowHeaders) {
    for (const item of items) {
      if (rowHeaders[item.key])
        groups.push({ key: item.key, header: rowHeaders[item.key], items: [] });
      groups.at(-1)?.items.push(item);
    }
  }

  const useThreeColumnWidth =
    !compact &&
    maxColumns === 4 &&
    rowHeaders &&
    groups.every((group) => group.items.length <= 3);

  const grids = rowHeaders ? (
    <div className="flex flex-col gap-3">
      {groups.map((group, index) => (
        <section key={group.key} className="flex flex-col gap-3">
          {index > 0 && <div className="h-px bg-separator" />}
          <div className="flex flex-wrap items-center gap-2 pl-1.5">
            {group.header}
          </div>
          {renderGrid(group.items)}
        </section>
      ))}
    </div>
  ) : (
    renderGrid(items)
  );

  if (embedded) return <div className="@container">{grids}</div>;

  return (
    <Toolbar
      orientation="vertical"
      aria-label={label}
      className={cn(
        "pointer-events-auto max-h-[calc(100dvh-var(--toolbar-space)-1rem)] min-h-0 overflow-hidden p-0",
        "max-w-[calc(100vw-6rem)]",
        !compact && maxColumns === 6
          ? "w-[640px]"
          : useThreeColumnWidth
            ? "w-[328px]"
            : "w-[432px]",
      )}
    >
      {(header || secondaryHeader || onReset) && (
        <div className="@container flex w-full shrink-0 flex-col gap-1 px-2 pt-2">
          <div className="flex items-start gap-2">
            <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
              {header}
            </div>
            {onReset && (
              <IconButton
                type="button"
                size="sm"
                iconSize="sm"
                aria-label="Reset to defaults"
                title="Reset to defaults"
                className="text-secondary"
                onClick={onReset}
              >
                <ArrowCounterClockwiseIcon />
              </IconButton>
            )}
          </div>
          {secondaryHeader && (
            <div className="flex flex-wrap items-center gap-2">
              {secondaryHeader}
            </div>
          )}
        </div>
      )}
      <div className="@container min-h-0 w-full overflow-x-hidden overflow-y-auto p-2 [scrollbar-width:thin]">
        {items.length === 0 ? (
          <p className="text-xs text-secondary">
            No assets available in this LGR.
          </p>
        ) : (
          grids
        )}
      </div>
    </Toolbar>
  );
}

function scrollSelectedPickerItemIntoView(node: HTMLLIElement | null) {
  if (!node) return;

  node.scrollIntoView({
    block: "center",
    inline: "nearest",
  });
}

function getPreviewFrameStyle({
  width,
  height,
  maxSpriteDimension,
}: {
  width?: number;
  height?: number;
  maxSpriteDimension: number;
}): React.CSSProperties {
  if (!width || !height) {
    return {
      width: PICKER_PREVIEW_MAX_WIDTH_PX,
      height: PICKER_PREVIEW_MAX_HEIGHT_PX,
    };
  }

  const fitScale = Math.min(
    PICKER_PREVIEW_MAX_WIDTH_PX / width,
    PICKER_PREVIEW_MAX_HEIGHT_PX / height,
  );
  const trueSizeScale =
    Math.min(PICKER_PREVIEW_MAX_WIDTH_PX, PICKER_PREVIEW_MAX_HEIGHT_PX) /
    maxSpriteDimension;
  const scale =
    fitScale * (1 - TRUE_SIZE_PREVIEW_WEIGHT) +
    trueSizeScale * TRUE_SIZE_PREVIEW_WEIGHT;

  return {
    width: Math.min(
      PICKER_PREVIEW_MAX_WIDTH_PX,
      Math.max(PICKER_PREVIEW_MIN_SIZE_PX, Math.round(width * scale)),
    ),
    height: Math.min(
      PICKER_PREVIEW_MAX_HEIGHT_PX,
      Math.max(PICKER_PREVIEW_MIN_SIZE_PX, Math.round(height * scale)),
    ),
  };
}

export function formatSpriteTitle(name: string) {
  const spriteTitle = spriteTitles[name];
  if (spriteTitle) return spriteTitle;

  const capitalizedName = name.charAt(0).toUpperCase() + name.slice(1);

  return capitalizedName.replace(/^([^0-9]+?)([0-9]+)$/, "$1 $2");
}

export function formatMaskTitle(mask: string) {
  return mask.replace(/^mask(?=.)/i, "");
}
