import { useLocalStorage } from "@mantine/hooks";
import {
  ArrowCounterClockwiseIcon,
  CaretDownIcon,
  CaretRightIcon,
  EyeIcon,
  EyeSlashIcon,
  ImageSquareIcon,
  LockKeyIcon,
  LockKeyOpenIcon,
  MinusIcon,
} from "@phosphor-icons/react/dist/ssr";
import { useId, useMemo, useState } from "react";
import skyTexture from "~/assets/elma/sky.png";
import { colors, uiColors } from "~/editor/constants";
import { IconButton } from "~/components/ui/button";
import { Icon } from "~/components/ui/icon";
import {
  Popover,
  PopoverTrigger,
  ToolbarPopoverContent,
} from "~/components/ui/popover";
import { ToolbarButton } from "~/components/ui/toolbar";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "~/components/ui/tooltip";
import {
  SegmentedControl,
  SegmentedControlItem,
} from "~/components/ui/segmented-control";
import { PictureIcon } from "~/components/sprite-icon";
import { useLgrAssets } from "~/components/use-lgr-assets";
import { useEditor, useEditorActions } from "~/editor/use-editor-store";
import type { Picture } from "~/editor/elma-types";
import {
  allLayersScope,
  hasLayerRestrictions,
  layerAssetScope,
  layerDistanceScope,
  layerKindSubject,
  layerMaskScope,
  layerSubjectEnabled,
  layerTypeScope,
  pictureLayerKind,
  pictureLayerSubject,
  type LayerControlMode,
  type LayerControls,
  type LayerKind,
  type LayerScope,
} from "~/editor/layer-controls";
import { cn, useAlternateModifier } from "~/utils/misc";
import { formatMaskTitle, formatSpriteTitle } from "./picture-texture-picker";
import { useSelectionGroupIcons } from "./selection-filter-items";

type LayerGrouping = "type" | "distance";

type LayerNode = {
  scope: LayerScope;
  label: string;
  subjects: LayerScope[][];
  kind?: LayerKind;
  picture?: Picture;
  maskPreview?: boolean;
  distance?: number;
  count?: number;
  children?: LayerNode[];
};

const typeRows: { kind: LayerKind; label: string }[] = [
  { kind: "groundVertices", label: "Ground polygons" },
  { kind: "grassVertices", label: "Grass polygons" },
  { kind: "apples", label: "Apples" },
  { kind: "killers", label: "Killers" },
  { kind: "flowers", label: "Flowers" },
  { kind: "start", label: "Start" },
  { kind: "pictures", label: "Pictures" },
  { kind: "textures", label: "Textures" },
  { kind: "colors", label: "Colors" },
];

function groupBy<T, K>(items: readonly T[], key: (item: T) => K) {
  const groups = new Map<K, T[]>();
  for (const item of items) {
    const k = key(item);
    const group = groups.get(k);
    if (group) group.push(item);
    else groups.set(k, [item]);
  }
  return groups;
}

function pictureSubjects(pictures: Picture[]) {
  // Each unique asset / distance combination has identical layer behavior.
  const subjects = new Map<string, LayerScope[]>();
  for (const picture of pictures) {
    const subject = pictureLayerSubject(picture);
    subjects.set(JSON.stringify(subject), subject);
  }
  return [...subjects.values()];
}

function assetNodes(pictures: Picture[], distance?: number): LayerNode[] {
  const groups = groupBy(pictures, (picture) =>
    layerAssetScope(
      pictureLayerKind(picture),
      picture.texture || picture.name,
      distance,
    ),
  );
  return [...groups]
    .map(([scope, entries]) => {
      const picture = entries[0]!;
      const masks = groupBy(entries, (entry) => entry.mask);
      return {
        scope,
        label: formatSpriteTitle(picture.texture || picture.name),
        subjects: pictureSubjects(entries),
        picture,
        count: entries.length,
        children:
          picture.texture && masks.size > 1
            ? [...masks]
                .map(([mask, masked]) => ({
                  scope: layerMaskScope(picture.texture, mask, distance),
                  label: formatMaskTitle(mask),
                  subjects: pictureSubjects(masked),
                  picture: masked[0]!,
                  count: masked.length,
                  maskPreview: true,
                }))
                .sort((a, b) =>
                  a.label.localeCompare(b.label, undefined, { numeric: true }),
                )
            : undefined,
      };
    })
    .sort((a, b) =>
      a.label.localeCompare(b.label, undefined, { numeric: true }),
    );
}

export function LayersControl() {
  const [grouping, setGrouping] = useLocalStorage<LayerGrouping>({
    key: "elma-web-layers-grouping",
    defaultValue: "type",
  });
  const controls = useEditor((state) => state.layerControls);
  const assets = useLgrAssets();
  const restricted = hasLayerRestrictions(controls);
  return (
    <Popover modal={false}>
      <Tooltip>
        <TooltipTrigger>
          <PopoverTrigger>
            <ToolbarButton
              aria-label={restricted ? "Layers (restricted)" : "Layers"}
              isLoading={!assets.isLoaded}
              disabled={!assets.isLoaded}
              className="relative gap-1 p-2"
              iconOnly={false}
              iconBefore={
                <span className="relative block">
                  <LayersIcon className="size-full" />
                  {restricted && (
                    <span className="absolute -top-0.5 -right-0.5 size-1.5 rounded-full bg-[#5ec8ff]" />
                  )}
                </span>
              }
              iconAfter={
                <Icon size="xs">
                  <CaretDownIcon />
                </Icon>
              }
            />
          </PopoverTrigger>
        </TooltipTrigger>
        <TooltipContent side="bottom">Layers</TooltipContent>
      </Tooltip>
      <ToolbarPopoverContent
        aria-label="Layers"
        side="bottom"
        align="start"
        collisionPadding={16}
        className="z-60 max-h-[var(--available-height)] w-64 bg-screen p-1.5"
        positionerClassName="z-60"
      >
        <LayersPanel
          grouping={grouping === "distance" ? "distance" : "type"}
          setGrouping={setGrouping}
        />
      </ToolbarPopoverContent>
    </Popover>
  );
}

function LayersPanel({
  grouping,
  setGrouping,
}: {
  grouping: LayerGrouping;
  setGrouping: (grouping: LayerGrouping) => void;
}) {
  const [expanded, setExpanded] = useState<ReadonlySet<LayerScope>>(new Set());
  const pictures = useEditor((state) => state.pictures);
  const imageCount = useEditor((state) => state.referenceImages.length);
  const hasGround = useEditor((state) =>
    state.polygons.some((polygon) => !polygon.grass),
  );
  const hasGrass = useEditor((state) =>
    state.polygons.some((polygon) => polygon.grass),
  );
  const appleCount = useEditor((state) => state.apples.length);
  const killerCount = useEditor((state) => state.killers.length);
  const flowerCount = useEditor((state) => state.flowers.length);
  const startCount = useEditor((state) => state.testStarts.items.length + 1);
  const controls = useEditor((state) => state.layerControls);
  const { setLayerRule } = useEditorActions();
  const icons = useSelectionGroupIcons();
  const assets = useLgrAssets();

  const types = useMemo(() => {
    const groups = groupBy(pictures, pictureLayerKind);
    const counts: Partial<Record<LayerKind, number>> = {
      apples: appleCount,
      killers: killerCount,
      flowers: flowerCount,
      start: startCount,
      pictures: (groups.get("pictures")?.length ?? 0) + imageCount,
      textures: groups.get("textures")?.length ?? 0,
      colors: groups.get("colors")?.length ?? 0,
    };
    return typeRows
      .filter(({ kind }) =>
        kind === "groundVertices"
          ? hasGround
          : kind === "grassVertices"
            ? hasGrass
            : Boolean(counts[kind]),
      )
      .map(({ kind, label }): LayerNode => {
        const entries = groups.get(kind) ?? [];
        const subjects = pictureSubjects(entries);
        if (!subjects.length || (kind === "pictures" && imageCount > 0))
          subjects.push(layerKindSubject(kind));
        return {
          scope: layerTypeScope(kind),
          kind,
          label,
          subjects,
          picture: entries[0],
          count: counts[kind],
          children: entries.length ? assetNodes(entries) : undefined,
        };
      });
  }, [
    pictures,
    imageCount,
    hasGround,
    hasGrass,
    appleCount,
    killerCount,
    flowerCount,
    startCount,
  ]);
  const distances = useMemo(
    () =>
      [...groupBy(pictures, (picture) => picture.distance)]
        .sort(([a], [b]) => a - b)
        .map(
          ([distance, entries]): LayerNode => ({
            scope: layerDistanceScope(distance),
            label: String(distance),
            subjects: pictureSubjects(entries),
            distance,
            count: entries.length,
            children: assetNodes(entries, distance),
          }),
        ),
    [pictures],
  );
  const rows = grouping === "type" ? types : distances;
  const alternateModifier = useAlternateModifier() || "Alt";
  const all: LayerNode = {
    scope: allLayersScope,
    label: "all layers",
    subjects: types.flatMap((row) => row.subjects),
  };
  const canReset = hasLayerRestrictions(controls);

  function resetLayers() {
    setLayerRule("visibility", allLayersScope, true);
    setLayerRule("selection", allLayersScope, true);
  }

  function toggleExpanded(scope: LayerScope) {
    setExpanded((current) => {
      const next = new Set(current);
      if (next.has(scope)) next.delete(scope);
      else next.add(scope);
      return next;
    });
  }

  function getAssetPreview(node: LayerNode) {
    const picture = node.picture;
    if (!picture || !assets.isLoaded) return undefined;
    if (!picture.texture) return assets.lgr.getSpritePreview(picture.name);
    return node.maskPreview
      ? assets.lgr.getMaskedTexturePreview(picture.texture, picture.mask)
      : assets.lgr.getTexturePreview(picture.texture);
  }

  function renderRow(node: LayerNode, depth = 0) {
    const isExpanded = expanded.has(node.scope);
    const canExpand = Boolean(node.children?.length);
    const picture = node.picture;
    const distanceAssets =
      node.distance !== undefined ? (node.children ?? []) : undefined;
    const extraAssets = Math.max(0, (distanceAssets?.length ?? 0) - 3);
    const rowContent = (
      <>
        <span className="flex size-3 shrink-0 items-center justify-center">
          {canExpand && (
            <Icon size="xs">
              {isExpanded ? <CaretDownIcon /> : <CaretRightIcon />}
            </Icon>
          )}
        </span>
        {picture ? (
          <PictureIcon
            className="block size-5 shrink-0"
            src={getAssetPreview(node)}
          />
        ) : node.kind ? (
          <span className="flex size-5 shrink-0 items-center justify-center [&>*]:block [&>*]:size-full">
            {node.kind === "pictures" ? <ImageSquareIcon /> : icons[node.kind]}
          </span>
        ) : null}
        <span
          className={cn(
            "min-w-0 truncate",
            distanceAssets ? "w-7 shrink-0 tabular-nums" : "flex-1",
            depth === 0 && "font-medium",
          )}
          title={node.label}
        >
          {node.label}
        </span>
        {distanceAssets && (
          <span
            className="flex shrink-0 items-center gap-0.5"
            aria-hidden="true"
          >
            {distanceAssets.slice(0, 3).map((asset) => (
              <PictureIcon
                key={asset.scope}
                className="block size-[18px] shrink-0"
                src={getAssetPreview(asset)}
                title={asset.label}
              />
            ))}
            {extraAssets > 0 && (
              <span
                className="text-[10px] text-secondary tabular-nums"
                title={`${extraAssets} more assets`}
              >
                +
              </span>
            )}
          </span>
        )}
      </>
    );
    const labelClass =
      "flex min-w-0 flex-1 items-center gap-1.5 rounded-xs px-1.5 py-1.5 text-left text-sm";
    return (
      <div key={node.scope}>
        <div
          className="flex min-h-9 items-center gap-0.5 rounded-xs"
          style={{ paddingLeft: Math.max(0, depth - 1) * 8 }}
        >
          {canExpand ? (
            <button
              type="button"
              className={cn(
                labelClass,
                "cursor-pointer hover:bg-primary focus-visible:focus-ring active:bg-slate-600/70",
              )}
              aria-label={`${isExpanded ? "Collapse" : "Expand"} ${node.label}`}
              aria-expanded={isExpanded}
              onClick={() => toggleExpanded(node.scope)}
            >
              {rowContent}
            </button>
          ) : (
            <div className={labelClass}>{rowContent}</div>
          )}
          {node.count !== undefined && (
            <span className="text-[10px] text-secondary tabular-nums">
              {node.count}
            </span>
          )}
          <LayerToggle
            node={node}
            mode="visibility"
            controls={controls}
            onToggle={setLayerRule}
            alternateModifier={alternateModifier}
          />
          <LayerToggle
            node={node}
            mode="selection"
            controls={controls}
            onToggle={setLayerRule}
            alternateModifier={alternateModifier}
          />
        </div>
        {isExpanded &&
          node.children?.map((child) => renderRow(child, depth + 1))}
      </div>
    );
  }

  return (
    <div
      className="flex max-h-[calc(var(--available-height)_-_0.75rem)] min-h-0 flex-col"
      onKeyDown={(event) => {
        if (event.key === "Enter" || event.key === " ") event.stopPropagation();
      }}
    >
      <div className="flex items-center justify-between px-1.5 pb-1">
        <h2 className="text-sm font-medium">Layers</h2>
        <Tooltip>
          <TooltipTrigger>
            <IconButton
              type="button"
              size="sm"
              iconSize="sm"
              aria-label="Reset layers"
              disabled={!canReset}
              onClick={resetLayers}
            >
              <ArrowCounterClockwiseIcon />
            </IconButton>
          </TooltipTrigger>
          <TooltipContent side="bottom">Reset layers</TooltipContent>
        </Tooltip>
      </div>
      <div className="min-h-0 overflow-y-auto overscroll-contain [scrollbar-width:thin]">
        <div className="sticky top-0 z-10 mb-1 flex items-center gap-0.5 border-b border-separator bg-screen pb-1.5">
          <SegmentedControl
            value={grouping}
            onValueChange={setGrouping}
            aria-label="Group layers by"
            className="min-w-0 flex-1"
          >
            <SegmentedControlItem value="type" className="h-6 text-xs">
              Type
            </SegmentedControlItem>
            <SegmentedControlItem value="distance" className="h-6 text-xs">
              Distance
            </SegmentedControlItem>
          </SegmentedControl>
          <LayerToggle
            node={all}
            mode="visibility"
            controls={controls}
            onToggle={setLayerRule}
            alternateModifier={alternateModifier}
          />
          <LayerToggle
            node={all}
            mode="selection"
            controls={controls}
            onToggle={setLayerRule}
            alternateModifier={alternateModifier}
          />
        </div>
        {rows.length ? (
          rows.map((node) => renderRow(node))
        ) : (
          <p className="px-2 py-4 text-center text-xs text-secondary">
            No pictures, textures or colors.
          </p>
        )}
      </div>
    </div>
  );
}

function LayerToggle({
  node,
  mode,
  controls,
  onToggle,
  alternateModifier,
}: {
  node: LayerNode;
  mode: LayerControlMode;
  controls: LayerControls;
  alternateModifier: string;
  onToggle: (
    mode: LayerControlMode,
    scope: LayerScope,
    enabled: boolean,
    isolate?: boolean,
  ) => void;
}) {
  const enabled = node.subjects.every((subject) =>
    layerSubjectEnabled(controls[mode], subject),
  );
  const mixed =
    !enabled &&
    node.subjects.some((subject) =>
      layerSubjectEnabled(controls[mode], subject),
    );
  const visibility = mode === "visibility";
  const bulk = node.scope === allLayersScope;
  const isolated = controls.isolation?.[mode]?.scope === node.scope;
  const label = visibility
    ? enabled
      ? "Hide"
      : "Show"
    : enabled
      ? bulk
        ? "Lock"
        : "Lock selection of"
      : bulk
        ? "Unlock"
        : "Unlock selection of";
  const isolateHint = isolated
    ? "Restore"
    : visibility
      ? "Show only this layer"
      : "Lock other layers";
  const IconComponent = visibility
    ? enabled || mixed
      ? EyeIcon
      : EyeSlashIcon
    : enabled
      ? LockKeyOpenIcon
      : LockKeyIcon;
  return (
    <Tooltip>
      <TooltipTrigger>
        <IconButton
          type="button"
          size="sm"
          iconSize="md"
          className={cn(
            "relative size-8",
            visibility
              ? !enabled && "text-secondary"
              : enabled
                ? "text-secondary"
                : "text-primary",
          )}
          aria-label={`${label} ${node.label}`}
          aria-pressed={mixed ? "mixed" : !enabled}
          disabled={!node.subjects.length}
          onClick={(event) =>
            onToggle(mode, node.scope, !enabled, !bulk && event.altKey)
          }
        >
          <span className="relative block">
            <IconComponent className="size-full" />
            {mixed && (
              <MinusIcon
                weight="bold"
                className="absolute -right-0.5 -bottom-0.5 size-3 rounded-sm bg-screen text-primary"
              />
            )}
          </span>
        </IconButton>
      </TooltipTrigger>
      <TooltipContent side={bulk ? "bottom" : "left"}>
        {label} {node.label}
        {!bulk && (
          <div className="mt-0.5 text-xs text-secondary">
            {alternateModifier}-click: {isolateHint}
          </div>
        )}
      </TooltipContent>
    </Tooltip>
  );
}

function LayersIcon({ className = "size-6 shrink-0" }: { className?: string }) {
  const topLayerClip = useId();

  return (
    <svg
      aria-hidden="true"
      className={className}
      width="24"
      height="24"
      viewBox="0 0 24 24"
    >
      <defs>
        <clipPath id={topLayerClip}>
          <path d="M12 2 23.5 7.75 12 13.5 .5 7.75Z" />
        </clipPath>
      </defs>
      <path
        fill={uiColors.boundsIdle}
        fillRule="evenodd"
        d="M12 10.5 23.5 16.25 12 22 .5 16.25Z M12 11.618 21.264 16.25 12 20.882 2.736 16.25Z"
      />
      <path fill={colors.sky} d="M12 6.25 23.5 12 12 17.75 .5 12Z" />
      <g clipPath={`url(#${topLayerClip})`}>
        <image
          href={skyTexture}
          width="23"
          height="23"
          preserveAspectRatio="xMidYMid slice"
          transform="matrix(.5 .25 -.5 .25 12 2)"
        />
      </g>
    </svg>
  );
}
