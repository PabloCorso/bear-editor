import { useLocalStorage } from "@mantine/hooks";
import {
  ArrowCounterClockwiseIcon,
  CaretDownIcon,
  CaretRightIcon,
  EyeIcon,
  EyeSlashIcon,
  DotsThreeVerticalIcon,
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
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
} from "~/components/ui/dropdown-menu";
import { Switch } from "~/components/ui/switch";
import { PictureIcon } from "~/components/sprite-icon";
import { useLgrAssets } from "~/components/use-lgr-assets";
import {
  useEditor,
  useEditorActions,
  useEditorStore,
} from "~/editor/use-editor-store";
import type { Picture } from "~/editor/elma-types";
import { DEFAULT_OBJECT_RENDER_DISTANCE } from "~/editor/render/render-constants";
import {
  allLayersScope,
  allArtworkScope,
  allPolygonsScope,
  allObjectsScope,
  hasLayerRestrictions,
  layerAssetScope,
  layerDistanceScope,
  layerKindSubject,
  layerSubjectEnabled,
  layerTypeScope,
  pictureLayerKind,
  pictureLayerSubject,
  retainedLayerSubjects,
  retainedLayerDistances,
  type LayerControlMode,
  type LayerControls,
  type LayerKind,
  type LayerScope,
} from "~/editor/layer-controls";
import { cn, useAlternateModifier } from "~/utils/misc";
import { formatSpriteTitle } from "./picture-texture-picker";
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
      return {
        scope,
        label: formatSpriteTitle(picture.texture || picture.name),
        subjects: pictureSubjects(entries),
        picture,
        count: entries.length,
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

  const retainedSubjects = useMemo(
    () => retainedLayerSubjects(controls, pictureSubjects(pictures)),
    [controls, pictures],
  );
  const { rows, artwork } = useMemo(() => {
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
    const polygons = parentNode(allPolygonsScope, "Polygons", [
      kindNode("groundVertices", "Ground polygons"),
      kindNode("grassVertices", "Grass polygons"),
    ]);
    const objects = parentNode(allObjectsScope, "Objects", [
      kindNode("apples", "Apples"),
      kindNode("killers", "Killers"),
      kindNode("flowers", "Flowers"),
      kindNode("start", "Start"),
    ]);
    const references =
      imageCount ||
      retainedSubjects.some((subject) =>
        subject.includes(layerTypeScope("referenceImages")),
      )
        ? [kindNode("referenceImages", "Reference images")]
        : [];
    const distanceGroup = groupBy(pictures, (picture) => picture.distance);
    for (const distance of retainedLayerDistances(retainedSubjects)) {
      if (!distanceGroup.has(distance)) distanceGroup.set(distance, []);
    }
    const artworkRows: LayerNode[] =
      grouping === "distance"
        ? [...distanceGroup]
            .sort(([a], [b]) => a - b)
            .map(([distance, entries]) => {
              const children = assetNodes(entries, distance);
              return {
                scope: layerDistanceScope(distance),
                label: String(distance),
                distance,
                subjects: [
                  ...pictureSubjects(entries),
                  ...retainedSubjects.filter((subject) =>
                    subject.includes(layerDistanceScope(distance)),
                  ),
                ],
                count: entries.length,
                previewAssets: children,
                children,
              };
            })
        : typeRows.map(({ kind, label }) => {
            const entries = typeGroup.get(kind) ?? [];
            return {
              scope: layerTypeScope(kind),
              label,
              kind,
              subjects: [
                ...(entries.length
                  ? pictureSubjects(entries)
                  : [layerKindSubject(kind)]),
                ...retainedSubjects.filter((subject) =>
                  subject.includes(layerTypeScope(kind)),
                ),
              ],
              count: entries.length,
              children: assetNodes(entries),
            };
          });
    const artwork = parentNode(allArtworkScope, "", artworkRows);
    const rows =
      grouping === "distance"
        ? [
            polygons,
            ...artworkRows.filter(
              (row) => row.distance! < DEFAULT_OBJECT_RENDER_DISTANCE,
            ),
            objects,
            ...artworkRows.filter(
              (row) => row.distance! >= DEFAULT_OBJECT_RENDER_DISTANCE,
            ),
            ...references,
          ]
        : [polygons, objects, ...artworkRows, ...references];
    return { rows, artwork };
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
    retainedSubjects,
  ]);
  const alternateModifier = useAlternateModifier() || "Alt";
  const all: LayerNode = {
    scope: allLayersScope,
    label: "all layers",
    subjects: [
      ...rows.flatMap((row) => row.subjects),
      ...retainedSubjects,
      ...(grouping === "distance"
        ? typeRows
            .filter(
              ({ kind }) =>
                !pictures.some((picture) => pictureLayerKind(picture) === kind),
            )
            .map(({ kind }) => layerKindSubject(kind))
        : []),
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
            className="size-8 text-secondary/75 hover:text-primary focus-visible:text-primary aria-expanded:text-primary"
            aria-label={`Actions for ${node.label}`}
          >
            <DotsThreeVerticalIcon weight="bold" />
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
              Use distance {node.distance} for placement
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
    return assets.lgr.getTexturePreview(picture.texture);
  }

  const rowClass =
    "grid min-h-9 grid-cols-[2rem_minmax(0,1fr)_2rem_2rem] items-center gap-0.5";

  function renderRow(node: LayerNode, parent: LayerNode, depth = 0) {
    const isExpanded = expanded.has(node.scope);
    const canExpand = Boolean(node.children?.length);
    const picture = node.picture;
    const distanceAssets = node.previewAssets;
    const kindPreviews =
      node.scope === allPolygonsScope || node.scope === allObjectsScope
        ? node.children?.filter((child) => child.kind && child.count)
        : undefined;
    const extraAssets = Math.max(0, (distanceAssets?.length ?? 0) - 3);
    const rowContent = (
      <>
        <span className="flex size-3 shrink-0 items-center justify-center">
          {canExpand && (
            <Icon size="xs" className="text-secondary">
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
            node.distance !== undefined
              ? "w-7 shrink-0 tabular-nums"
              : !kindPreviews && "flex-1",
            depth === 0 && "font-medium",
          )}
          title={
            node.count === undefined
              ? node.label
              : `${node.label} (${node.count})`
          }
        >
          {node.label}
        </span>
        {kindPreviews && (
          <span
            className="flex shrink-0 items-center gap-0.5"
            aria-hidden="true"
          >
            {kindPreviews.map((child) => (
              <span
                key={child.scope}
                className="flex size-[18px] shrink-0 items-center justify-center [&>*]:size-full"
                title={child.label}
              >
                {icons[child.kind!]}
              </span>
            ))}
          </span>
        )}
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
    const labelClass = cn(
      "flex min-w-0 flex-1 items-center gap-1.5 overflow-hidden rounded-xs px-1.5 text-left",
      depth === 0 ? "py-1.5 text-sm" : "py-1 text-xs",
    );
    return (
      <div
        key={node.scope}
        className={cn(
          depth === 0 && isExpanded && canExpand && "rounded-md bg-primary/35",
        )}
      >
        <div className={cn(rowClass, depth > 0 && "min-h-8")}>
          <LayerToggle
            node={node}
            parent={parent}
            mode="visibility"
            controls={controls}
            onToggle={setLayerRule}
            alternateModifier={alternateModifier}
          />
          <div
            className="flex min-w-0 items-center gap-1"
            style={{ paddingLeft: depth * 12 }}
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
          </div>
          <LayerToggle
            node={node}
            parent={parent}
            mode="selection"
            controls={controls}
            onToggle={setLayerRule}
            alternateModifier={alternateModifier}
          />
          {renderActions(node, parent)}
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
      <div className="min-h-0 overflow-y-auto overscroll-contain [scrollbar-width:thin]">
        <div className="sticky top-0 z-10 border-b border-separator bg-screen pb-1">
          <div className={rowClass}>
            <LayerToggle
              node={all}
              mode="visibility"
              controls={controls}
              onToggle={setLayerRule}
              alternateModifier={alternateModifier}
            />
            <h2 className="pl-6 text-sm font-medium">Layers</h2>
            <LayerToggle
              node={all}
              mode="selection"
              controls={controls}
              onToggle={setLayerRule}
              alternateModifier={alternateModifier}
            />
            <Tooltip>
              <TooltipTrigger>
                <IconButton
                  type="button"
                  size="sm"
                  iconSize="sm"
                  className="size-8"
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
          {(["visibility", "selection"] as const).map((mode) => {
            const isolated = controls.isolation?.[mode];
            return isolated ? (
              <button
                key={mode}
                type="button"
                className="mx-1.5 mb-1 rounded-xs bg-primary px-2 py-1 text-left text-xs hover:bg-primary-hover"
                onClick={() =>
                  setLayerRule(
                    mode,
                    isolated.scope,
                    true,
                    true,
                    isolated.parent,
                  )
                }
              >
                {mode === "visibility" ? "Restore visibility" : "Restore locks"}
              </button>
            ) : null;
          })}
        </div>
        {rows
          .filter(
            (node) =>
              (node.scope !== allPolygonsScope &&
                node.scope !== allObjectsScope) ||
              Boolean(node.count) ||
              node.subjects.some((subject) =>
                [...controls.visibility, ...controls.selection].some(
                  (rule) => !rule.enabled && subject.includes(rule.scope),
                ),
              ),
          )
          .map((node) =>
            renderRow(node, node.distance !== undefined ? artwork : all),
          )}
      </div>
      <div className="flex shrink-0 flex-col gap-2 border-t border-separator px-1.5 pt-2 pb-1">
        <label className="flex cursor-pointer items-center justify-between gap-4 text-sm">
          <span>Sort by distance</span>
          <Switch
            checked={grouping === "distance"}
            onCheckedChange={(checked) =>
              setGrouping(checked ? "distance" : "type")
            }
          />
        </label>
        <label className="flex cursor-pointer items-center justify-between gap-4 text-sm">
          <span>Fade locked layers</span>
          <Switch
            checked={Boolean(controls.fadeLockedLayers)}
            onCheckedChange={setFadeLockedLayers}
          />
        </label>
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
      ? "other distances"
      : parent.scope === allLayersScope
        ? "other layers"
        : parent.scope === allPolygonsScope || parent.scope === allObjectsScope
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
  const active = visibility ? enabled || mixed : !enabled;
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
          iconSize="sm"
          className={cn(
            "relative size-8",
            active ? "text-primary" : "text-secondary",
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
