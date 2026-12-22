import { useLocalStorage } from "@mantine/hooks";
import {
  ArrowCounterClockwiseIcon,
  CaretDownIcon,
  CaretRightIcon,
  EyeIcon,
  EyeSlashIcon,
  DotsThreeIcon,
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
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
} from "~/components/ui/dropdown-menu";
import { Checkbox } from "~/components/ui/checkbox";
import { PictureIcon } from "~/components/sprite-icon";
import { useLgrAssets } from "~/components/use-lgr-assets";
import {
  useEditor,
  useEditorActions,
  useEditorStore,
} from "~/editor/use-editor-store";
import type { Picture } from "~/editor/elma-types";
import {
  allLayersScope,
  allArtworkScope,
  allPolygonsScope,
  allObjectsScope,
  layerDistanceTypeScope,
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
import {
  defaultPictureState,
  type PictureToolState,
} from "../tools/picture-tool";
import {
  defaultTextureState,
  type TextureToolState,
} from "../tools/texture-tool";
import type { SelectTool } from "../tools/select-tool";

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
  previewAssets?: LayerNode[];
};

const typeRows: { kind: LayerKind; label: string }[] = [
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
    defaultValue: "distance",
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
        className="z-60 max-h-[var(--available-height)] w-80 max-w-[calc(100vw-2rem)] bg-screen p-1.5"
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
  const groundCount = useEditor(
    (state) => state.polygons.filter((p) => !p.grass).length,
  );
  const grassCount = useEditor(
    (state) => state.polygons.filter((p) => p.grass).length,
  );
  const appleCount = useEditor((state) => state.apples.length);
  const killerCount = useEditor((state) => state.killers.length);
  const flowerCount = useEditor((state) => state.flowers.length);
  const startCount = useEditor((state) => state.testStarts.items.length + 1);
  const controls = useEditor((state) => state.layerControls);
  const { setLayerRule, setFadeLockedLayers, setToolState } =
    useEditorActions();
  const store = useEditorStore();
  const icons = useSelectionGroupIcons();
  const assets = useLgrAssets();

  const { permanent, rows, artwork } = useMemo(() => {
    const typeGroup = groupBy(pictures, pictureLayerKind);
    const counts: Partial<Record<LayerKind, number>> = {
      groundVertices: groundCount,
      grassVertices: grassCount,
      apples: appleCount,
      killers: killerCount,
      flowers: flowerCount,
      start: startCount,
      referenceImages: imageCount,
    };
    const kindNode = (kind: LayerKind, label: string): LayerNode => ({
      scope: layerTypeScope(kind),
      kind,
      label,
      count: counts[kind] ?? 0,
      subjects: [layerKindSubject(kind)],
    });
    const parentNode = (
      scope: LayerScope,
      label: string,
      children: LayerNode[],
    ): LayerNode => ({
      scope,
      label,
      count: children.reduce((sum, node) => sum + (node.count ?? 0), 0),
      subjects: children.flatMap((node) => node.subjects),
      children,
    });
    const permanent: LayerNode[] = [
      parentNode(allPolygonsScope, "Polygons", [
        kindNode("groundVertices", "Ground polygons"),
        kindNode("grassVertices", "Grass polygons"),
      ]),
      parentNode(allObjectsScope, "Objects", [
        kindNode("apples", "Apples"),
        kindNode("killers", "Killers"),
        kindNode("flowers", "Flowers"),
        kindNode("start", "Start"),
      ]),
      ...(imageCount ? [kindNode("referenceImages", "Reference images")] : []),
    ];
    const intersectionNode = (
      kind: LayerKind,
      distance: number,
      entries: Picture[],
      label: string,
    ): LayerNode => ({
      scope: layerDistanceTypeScope(distance, kind),
      label,
      kind,
      distance,
      subjects: pictureSubjects(entries),
      count: entries.length,
      children: assetNodes(entries, distance),
    });
    const rows: LayerNode[] =
      grouping === "distance"
        ? [...groupBy(pictures, (picture) => picture.distance)]
            .sort(([a], [b]) => a - b)
            .map(([distance, entries]) => ({
              scope: layerDistanceScope(distance),
              label: String(distance),
              distance,
              subjects: pictureSubjects(entries),
              count: entries.length,
              previewAssets: assetNodes(entries, distance),
              children: typeRows.flatMap(({ kind, label }) => {
                const matching = entries.filter(
                  (picture) => pictureLayerKind(picture) === kind,
                );
                return matching.length
                  ? [intersectionNode(kind, distance, matching, label)]
                  : [];
              }),
            }))
        : typeRows.map(({ kind, label }) => {
            const entries = typeGroup.get(kind) ?? [];
            return {
              scope: layerTypeScope(kind),
              label,
              kind,
              subjects: entries.length
                ? pictureSubjects(entries)
                : [layerKindSubject(kind)],
              count: entries.length,
              children: [...groupBy(entries, (picture) => picture.distance)]
                .sort(([a], [b]) => a - b)
                .map(([distance, matching]) =>
                  intersectionNode(kind, distance, matching, String(distance)),
                ),
            };
          });
    const artwork = parentNode(
      allArtworkScope,
      "pictures, textures and colors",
      rows,
    );
    artwork.subjects = pictures.length
      ? pictureSubjects(pictures)
      : typeRows.map(({ kind }) => layerKindSubject(kind));
    return { permanent, rows, artwork };
  }, [
    pictures,
    imageCount,
    groundCount,
    grassCount,
    appleCount,
    killerCount,
    flowerCount,
    startCount,
    grouping,
  ]);
  const alternateModifier = useAlternateModifier() || "Alt";
  const all: LayerNode = {
    scope: allLayersScope,
    label: "all layers",
    subjects: [
      ...permanent.flatMap((row) => row.subjects),
      ...artwork.subjects,
    ],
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

  function selectLayer(scope: LayerScope) {
    const state = store.getState();
    if (state.activeToolId !== "select") state.actions.activateTool("select");
    state.actions
      .getTool<SelectTool>("select")
      ?.selectAllVisible(undefined, scope);
  }
  function setPlacementDistance(distance: number) {
    const { actions } = store.getState();
    setToolState<PictureToolState>("picture", {
      ...(actions.getToolState<PictureToolState>("picture") ??
        defaultPictureState),
      distance,
    });
    setToolState<TextureToolState>("texture", {
      ...(actions.getToolState<TextureToolState>("texture") ??
        defaultTextureState),
      distance,
    });
    setToolState<PictureToolState>("color", { distance });
    for (const toolId of ["textureFill", "pictureFill", "colorFill"]) {
      if (actions.getToolState<PictureToolState>(toolId))
        setToolState<PictureToolState>(toolId, { distance });
    }
  }
  function renderActions(node: LayerNode, parent: LayerNode) {
    return (
      <DropdownMenu modal={false}>
        <DropdownMenuTrigger>
          <IconButton
            type="button"
            size="sm"
            iconSize="sm"
            className="size-7 text-secondary"
            aria-label={`Actions for ${node.label}`}
          >
            <DotsThreeIcon weight="bold" />
          </IconButton>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" sideOffset={4}>
          <DropdownMenuItem
            onClick={() =>
              setLayerRule("visibility", node.scope, true, true, parent.scope)
            }
          >
            {isolationLabel(controls, "visibility", node, parent)}
          </DropdownMenuItem>
          <DropdownMenuItem
            onClick={() =>
              setLayerRule("selection", node.scope, true, true, parent.scope)
            }
          >
            {isolationLabel(controls, "selection", node, parent)}
          </DropdownMenuItem>
          <DropdownMenuItem
            disabled={
              !node.count ||
              !node.subjects.some(
                (subject) =>
                  layerSubjectEnabled(controls.visibility, subject) &&
                  layerSubjectEnabled(controls.selection, subject),
              )
            }
            onClick={() => selectLayer(node.scope)}
          >
            Select all editable items
          </DropdownMenuItem>
          {node.distance !== undefined && (
            <DropdownMenuItem
              onClick={() => setPlacementDistance(node.distance!)}
            >
              Set placement distance to {node.distance}
            </DropdownMenuItem>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
    );
  }
  function getAssetPreview(node: LayerNode) {
    const picture = node.picture;
    if (!picture || !assets.isLoaded) return undefined;
    if (!picture.texture) return assets.lgr.getSpritePreview(picture.name);
    return node.maskPreview
      ? assets.lgr.getMaskedTexturePreview(picture.texture, picture.mask)
      : assets.lgr.getTexturePreview(picture.texture);
  }

  function renderRow(node: LayerNode, parent: LayerNode, depth = 0) {
    const isExpanded = expanded.has(node.scope);
    const canExpand = Boolean(node.children?.length);
    const picture = node.picture;
    const distanceAssets = node.previewAssets;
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
        ) : node.scope === allPolygonsScope ||
          node.scope === allObjectsScope ? (
          <span className="flex size-5 shrink-0 items-center justify-center [&>*]:size-full">
            {
              icons[
                node.scope === allPolygonsScope ? "groundVertices" : "apples"
              ]
            }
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
          {renderActions(node, parent)}
          <LayerToggle
            node={node}
            parent={parent}
            mode="visibility"
            controls={controls}
            onToggle={setLayerRule}
            alternateModifier={alternateModifier}
          />
          <LayerToggle
            node={node}
            parent={parent}
            mode="selection"
            controls={controls}
            onToggle={setLayerRule}
            alternateModifier={alternateModifier}
          />
        </div>
        {isExpanded &&
          node.children?.map((child) => renderRow(child, node, depth + 1))}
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
      <div className="flex items-center gap-0.5 px-1.5 pb-1">
        <h2 className="flex-1 text-sm font-medium">Layers</h2>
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
      {(["visibility", "selection"] as const).map((mode) => {
        const isolated = controls.isolation?.[mode];
        return isolated ? (
          <button
            key={mode}
            type="button"
            className="mx-1.5 mb-1 rounded-xs bg-primary px-2 py-1 text-left text-xs hover:bg-primary-hover"
            onClick={() =>
              setLayerRule(mode, isolated.scope, true, true, isolated.parent)
            }
          >
            {mode === "visibility" ? "Restore visibility" : "Restore locks"}
          </button>
        ) : null;
      })}
      <div className="min-h-0 overflow-y-auto overscroll-contain [scrollbar-width:thin]">
        {permanent.map((node) => renderRow(node, all))}
        <div className="sticky top-0 z-10 mt-1 border-t border-separator bg-screen pt-1">
          <div className="flex min-h-8 items-center gap-0.5 px-1.5">
            <span className="flex-1 text-xs font-medium text-secondary">
              Pictures, textures and colors
            </span>
            {renderActions(artwork, all)}
            <LayerToggle
              node={artwork}
              parent={all}
              mode="visibility"
              controls={controls}
              onToggle={setLayerRule}
              alternateModifier={alternateModifier}
            />
            <LayerToggle
              node={artwork}
              parent={all}
              mode="selection"
              controls={controls}
              onToggle={setLayerRule}
              alternateModifier={alternateModifier}
            />
          </div>
          <div className="flex items-center gap-2 px-1.5 pb-1.5">
            <span className="text-xs text-secondary">Group by</span>
            <SegmentedControl
              value={grouping}
              onValueChange={setGrouping}
              aria-label="Group pictures, textures and colors by"
              className="min-w-0 flex-1"
            >
              <SegmentedControlItem value="type" className="h-6 text-xs">
                Type
              </SegmentedControlItem>
              <SegmentedControlItem value="distance" className="h-6 text-xs">
                Distance
              </SegmentedControlItem>
            </SegmentedControl>
          </div>
        </div>
        {rows.length ? (
          rows.map((node) => renderRow(node, artwork))
        ) : (
          <p className="px-2 py-4 text-center text-xs text-secondary">
            No pictures, textures or colors.
          </p>
        )}
      </div>
      <div className="border-t border-separator px-1.5 pt-2 pb-1">
        <Checkbox
          checked={Boolean(controls.fadeLockedLayers)}
          onCheckedChange={setFadeLockedLayers}
        >
          Fade locked layers
        </Checkbox>
      </div>
    </div>
  );
}

function isolationLabel(
  controls: LayerControls,
  mode: LayerControlMode,
  node: LayerNode,
  parent: LayerNode,
) {
  const current = controls.isolation?.[mode];
  if (current?.scope === node.scope && current.parent === parent.scope)
    return mode === "visibility" ? "Restore visibility" : "Restore locks";
  const siblings =
    parent.scope === allArtworkScope
      ? node.distance !== undefined
        ? "other distances"
        : "other types"
      : parent.scope === allLayersScope
        ? "other layers"
        : parent.previewAssets
          ? "other types at " + parent.label
          : parent.scope === allPolygonsScope ||
              parent.scope === allObjectsScope
            ? "other " + parent.label.toLowerCase()
            : "other layers in " + parent.label;
  return (mode === "visibility" ? "Hide " : "Lock ") + siblings;
}
function LayerToggle({
  node,
  parent,
  mode,
  controls,
  onToggle,
  alternateModifier,
}: {
  node: LayerNode;
  parent?: LayerNode;
  mode: LayerControlMode;
  controls: LayerControls;
  alternateModifier: string;
  onToggle: (
    mode: LayerControlMode,
    scope: LayerScope,
    enabled: boolean,
    isolate?: boolean,
    parent?: LayerScope,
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
  const bulk = !parent;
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
  const isolateHint = parent
    ? isolationLabel(controls, mode, node, parent)
    : "";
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
            onToggle(
              mode,
              node.scope,
              !enabled,
              !bulk && event.altKey,
              parent?.scope,
            )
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
