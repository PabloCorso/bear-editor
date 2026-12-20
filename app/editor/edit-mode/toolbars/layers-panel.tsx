import {
  CaretDownIcon,
  CaretRightIcon,
  EyeIcon,
  EyeSlashIcon,
  LockKeyIcon,
  LockKeyOpenIcon,
  MinusIcon,
  StackIcon,
  XIcon,
} from "@phosphor-icons/react/dist/ssr";
import { useMemo, useState } from "react";
import { IconButton } from "~/components/ui/button";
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
  allArtworkScope,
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
import { cn } from "~/utils/misc";
import { formatMaskTitle, formatSpriteTitle } from "./picture-texture-picker";
import { useSelectionGroupIcons } from "./selection-filter-items";

type LayerNode = {
  scope: LayerScope;
  label: string;
  subjects: LayerScope[][];
  kind?: LayerKind;
  picture?: Picture;
  maskPreview?: boolean;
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

export function LayersControl({
  open,
  onToggle,
}: {
  open: boolean;
  onToggle: () => void;
}) {
  const controls = useEditor((state) => state.layerControls);
  const restricted = [...controls.visibility, ...controls.selection].some(
    (rule) => !rule.enabled,
  );
  return (
    <Tooltip>
      <TooltipTrigger>
        <ToolbarButton
          aria-label={restricted ? "Layers (restricted)" : "Layers"}
          aria-expanded={open}
          onClick={onToggle}
          className={cn("relative", (open || restricted) && "bg-primary")}
        >
          <StackIcon weight={open ? "fill" : "regular"} />
          {restricted && (
            <span className="absolute top-1 right-1 size-1.5 rounded-full bg-[#5ec8ff]" />
          )}
        </ToolbarButton>
      </TooltipTrigger>
      <TooltipContent side="bottom">Layers</TooltipContent>
    </Tooltip>
  );
}

export function LayersPanel({ onClose }: { onClose: () => void }) {
  const [grouping, setGrouping] = useState<"type" | "distance">("type");
  const [expanded, setExpanded] = useState<ReadonlySet<LayerScope>>(new Set());
  const pictures = useEditor((state) => state.pictures);
  const hasImages = useEditor((state) => state.referenceImages.length > 0);
  const controls = useEditor((state) => state.layerControls);
  const { setLayerRule } = useEditorActions();
  const icons = useSelectionGroupIcons();
  const assets = useLgrAssets();

  const types = useMemo(() => {
    const groups = groupBy(pictures, pictureLayerKind);
    return typeRows.map(({ kind, label }): LayerNode => {
      const entries = groups.get(kind) ?? [];
      const subjects = pictureSubjects(entries);
      if (!subjects.length || (kind === "pictures" && hasImages))
        subjects.push(layerKindSubject(kind));
      return {
        scope: layerTypeScope(kind),
        kind,
        label,
        subjects,
        children: entries.length ? assetNodes(entries) : undefined,
      };
    });
  }, [pictures, hasImages]);
  const distances = useMemo(
    () =>
      [...groupBy(pictures, (picture) => picture.distance)]
        .sort(([a], [b]) => a - b)
        .map(
          ([distance, entries]): LayerNode => ({
            scope: layerDistanceScope(distance),
            label: String(distance),
            subjects: pictureSubjects(entries),
            count: entries.length,
            children: assetNodes(entries, distance),
          }),
        ),
    [pictures],
  );
  const rows = grouping === "type" ? types : distances;
  const all: LayerNode = {
    scope: grouping === "type" ? allLayersScope : allArtworkScope,
    label: "All",
    subjects: rows.flatMap((row) => row.subjects),
  };

  function toggleExpanded(scope: LayerScope) {
    setExpanded((current) => {
      const next = new Set(current);
      if (next.has(scope)) next.delete(scope);
      else next.add(scope);
      return next;
    });
  }

  function renderRow(node: LayerNode, depth = 0) {
    const isExpanded = expanded.has(node.scope);
    const canExpand = Boolean(node.children?.length);
    const picture = node.picture;
    const preview =
      picture && assets.isLoaded
        ? picture.texture
          ? node.maskPreview
            ? assets.lgr.getMaskedTexturePreview(picture.texture, picture.mask)
            : assets.lgr.getTexturePreview(picture.texture)
          : assets.lgr.getSpritePreview(picture.name)
        : undefined;
    return (
      <div key={node.scope}>
        <div
          className="flex min-h-8 items-center gap-1 rounded-xs pr-0.5 hover:bg-primary"
          style={{ paddingLeft: depth * 12 }}
        >
          {canExpand ? (
            <IconButton
              size="sm"
              iconSize="xs"
              className="size-6"
              aria-label={`${isExpanded ? "Collapse" : "Expand"} ${node.label}`}
              aria-expanded={isExpanded}
              onClick={() => toggleExpanded(node.scope)}
            >
              {isExpanded ? <CaretDownIcon /> : <CaretRightIcon />}
            </IconButton>
          ) : (
            <span className="size-6 shrink-0" />
          )}
          {node.kind ? (
            <span className="size-5 shrink-0">{icons[node.kind]}</span>
          ) : picture ? (
            <PictureIcon className="size-5 shrink-0" src={preview} />
          ) : null}
          {canExpand ? (
            <button
              type="button"
              className="min-w-0 flex-1 cursor-pointer truncate text-left text-xs focus-visible:focus-ring"
              title={node.label}
              aria-expanded={isExpanded}
              onClick={() => toggleExpanded(node.scope)}
            >
              {node.label}
            </button>
          ) : (
            <span
              className="min-w-0 flex-1 truncate text-xs"
              title={node.label}
            >
              {node.label}
            </span>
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
          />
          <LayerToggle
            node={node}
            mode="selection"
            controls={controls}
            onToggle={setLayerRule}
          />
        </div>
        {isExpanded &&
          node.children?.map((child) => renderRow(child, depth + 1))}
      </div>
    );
  }

  return (
    <aside
      aria-label="Layers"
      className="pointer-events-auto flex max-h-full min-h-0 w-64 max-w-[calc(100%_-_3.75rem)] flex-col rounded-xl border border-default bg-screen/95 p-1.5 shadow-lg"
      onKeyDown={(event) => {
        if (event.key === "Enter" || event.key === " ") event.stopPropagation();
      }}
    >
      <div className="flex items-center justify-between px-1.5 pb-1">
        <h2 className="text-sm font-medium">Layers</h2>
        <IconButton
          size="sm"
          iconSize="sm"
          className="size-7"
          aria-label="Close layers"
          onClick={onClose}
        >
          <XIcon />
        </IconButton>
      </div>
      <SegmentedControl
        value={grouping}
        onValueChange={setGrouping}
        aria-label="Group layers by"
        className="mb-1"
      >
        <SegmentedControlItem value="type" className="h-6 text-xs">
          Type
        </SegmentedControlItem>
        <SegmentedControlItem value="distance" className="h-6 text-xs">
          Distance
        </SegmentedControlItem>
      </SegmentedControl>
      <div className="border-b border-separator pb-1">{renderRow(all)}</div>
      <div className="min-h-0 overflow-y-auto overscroll-contain pt-1 [scrollbar-width:thin]">
        {rows.length ? (
          rows.map((node) => renderRow(node))
        ) : (
          <p className="p-2 text-xs text-secondary">No artwork</p>
        )}
      </div>
    </aside>
  );
}

function LayerToggle({
  node,
  mode,
  controls,
  onToggle,
}: {
  node: LayerNode;
  mode: LayerControlMode;
  controls: LayerControls;
  onToggle: (
    mode: LayerControlMode,
    scope: LayerScope,
    enabled: boolean,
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
  const label = visibility
    ? enabled
      ? "Hide"
      : "Show"
    : enabled
      ? "Lock selection of"
      : "Unlock selection of";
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
          size="sm"
          iconSize="sm"
          className={cn(
            "relative size-7",
            visibility
              ? !enabled && "text-secondary"
              : enabled
                ? "text-secondary"
                : "text-[#5ec8ff]",
          )}
          aria-label={`${label} ${node.label}`}
          aria-pressed={mixed ? "mixed" : !enabled}
          disabled={!node.subjects.length}
          onClick={() => onToggle(mode, node.scope, !enabled)}
        >
          <IconComponent />
          {mixed && (
            <MinusIcon
              weight="bold"
              className="absolute right-0.5 bottom-0.5 size-2.5 rounded-sm bg-screen text-primary"
            />
          )}
        </IconButton>
      </TooltipTrigger>
      <TooltipContent side="left">
        {label} {node.label}
      </TooltipContent>
    </Tooltip>
  );
}
