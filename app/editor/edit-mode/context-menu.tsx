import { isColorSpriteName } from "~/components/standard-sprites";
import { formatSpriteTitle, formatMaskTitle } from "./toolbars/picture-texture-picker";
import { ColorToolIcon } from "./toolbars/color-tool-control";
import { ReplaceSelectionDialog } from "./toolbars/replace-selection-dialog";
import { PictureConversionDialog } from "./toolbars/picture-conversion-dialog";
import { ImageOpacityControl } from "./toolbars/image-opacity-control";
import { ShapeTool } from "./tools/shape-tool";
import { getCompleteSelectedPolygons } from "~/editor/helpers/shapes";
import {
  getSessionArtifacts,
  type SessionArtifact,
} from "~/editor/session-artifacts";
import { ContextMenu } from "@base-ui/react/context-menu";
import {
  TestStartMenuItems,
  TestStartSubmenu,
} from "~/editor/edit-mode/test-start-controls";
import {
  useEditorToolState,
  useEditorActions,
  useEditorActiveTool,
} from "~/editor/use-editor-store";
import {
  SelectTool,
  type ArrangeSelectionDirection,
  type MirrorSelectionDirection,
  type SelectSelectionKind,
  type SelectToolState,
} from "~/editor/edit-mode/tools/select-tool";
import { defaultTools } from "~/editor/edit-mode/tools/default-tools";
import {
  AppleArrowIcon,
  AppleToolbar,
} from "~/editor/edit-mode/toolbars/apple-tool-control";
import { PicturePropertiesToolbar } from "~/editor/edit-mode/toolbars/picture-properties-toolbar";
import {
  VertexContextMenuToolbar,
  VertexIcon,
  getVertexIconProps,
} from "~/editor/edit-mode/toolbars/vertex-tool-control";
import { useEditor } from "~/editor/use-editor-store";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "~/components/ui/popover";
import {
  Gravity,
  Mask,
  type Apple,
  type AppleAnimation,
  type Picture,
  type Position,
} from "~/editor/elma-types";
import { Button } from "~/components/ui/button";
import { Icon } from "~/components/ui/icon";
import {
  appendAutoGrassForPolygons,
  defaultAutoGrassOptions,
  getAutoGrassablePolygonsFromSelection,
} from "~/editor/helpers/auto-grass";
import { PictureIcon, SpriteIcon } from "~/components/sprite-icon";
import {
  useAppleSprites,
  useLgrAssets,
  useLgrSprite,
  useTextureMaskSprites,
} from "~/components/use-lgr-assets";
import { defaultAppleState } from "~/editor/edit-mode/tools/apple-tools";
import { defaultPictureState } from "~/editor/edit-mode/tools/picture-tool";
import { defaultTextureState } from "~/editor/edit-mode/tools/texture-tool";
import { colors } from "~/editor/constants";
import {
  Toolbar,
  ToolbarButton,
  ToolbarSeparator,
} from "~/components/ui/toolbar";
import {
  CaretDownIcon,
  DotsThreeVerticalIcon,
  ArrowRightIcon,
  CaretRightIcon,
  CheckIcon,
} from "@phosphor-icons/react/dist/ssr";
import { Fragment, useState } from "react";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "~/components/ui/dropdown-menu";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "~/components/ui/tooltip";
import { cn, useModifier } from "~/utils/misc";
import { KuskiIcon } from "~/components/kuski-icon";
import { isPictureSelectable } from "./tools/selection-visibility";

const TOOLBAR_COLLISION_PADDING_PX = 8;

type PointAnchor = {
  getBoundingClientRect: () => DOMRect;
};

export function EditorContextMenu() {
  const tool = useEditorActiveTool<SelectTool>();
  const sessionId = useEditor(
    (state) => state.documentSession.clipboardSessionId,
  );
  const [replaceSession, setReplaceSession] = useState<string | null>(null);
  const [fillSession, setFillSession] = useState<string | null>(null);
  const filling = fillSession === sessionId && tool instanceof SelectTool;
  const [convertSession, setConvertSession] = useState<string | null>(null);
  const replacing = replaceSession === sessionId && tool instanceof SelectTool;
  const converting = convertSession === sessionId && tool instanceof SelectTool;

  return (
    <>
      <SelectionContextToolbar
        onConvertPicture={() => {
          setConvertSession(sessionId);
          tool?.closeContextMenu();
        }}
        onFill={() => {
          setFillSession(sessionId);
          tool?.closeContextMenu();
        }}
        onReplace={() => {
          setReplaceSession(sessionId);
          tool?.closeContextMenu();
        }}
      />
      {replacing && (
        <ReplaceSelectionDialog
          tool={tool}
          onClose={() => setReplaceSession(null)}
        />
      )}
      {filling && (
        <ReplaceSelectionDialog
          mode="fill"
          tool={tool}
          onClose={() => setFillSession(null)}
        />
      )}
      {converting && (
        <PictureConversionDialog
          tool={tool}
          onClose={() => setConvertSession(null)}
        />
      )}
    </>
  );
}

function SelectionContextToolbar({
  onReplace,
  onFill,
  onConvertPicture,
}: {
  onReplace: () => void;
  onFill: () => void;
  onConvertPicture: () => void;
}) {
  const { setApples, setPictures, setPolygons, getTool } = useEditorActions();
  const selectToolState = useEditorToolState<SelectToolState>(
    defaultTools.select.id,
  );
  const selectTool = useEditorActiveTool<SelectTool>();
  const apples = useEditor((state) => state.apples);
  const killers = useEditor((state) => state.killers);
  const flowers = useEditor((state) => state.flowers);
  const start = useEditor((state) => state.start);
  const sessionArtifacts = useEditor(getSessionArtifacts);
  const referenceImages = useEditor((state) => state.referenceImages);
  const polygons = useEditor((state) => state.polygons);
  const pictures = useEditor((state) => state.pictures);
  const autoGrassOptions = useEditor((state) => state.autoGrassOptions);
  const pictureVisibility = useEditor((state) => state.levelVisibility);
  const [selectionFilterSource, setSelectionFilterSource] = useState<{
    key: string;
    selection: SelectionFilterSource;
  } | null>(null);

  const contextMenuType = selectToolState?.contextMenuType;
  if (!contextMenuType && selectionFilterSource) {
    setSelectionFilterSource(null);
  }
  if (!contextMenuType) return null;

  const selectionFilterKey = getSelectionFilterKey(selectToolState);
  const nextSelectionFilterSource =
    selectionFilterSource?.key === selectionFilterKey
      ? selectionFilterSource.selection
      : captureSelectionFilterSource(selectToolState);

  if (selectionFilterSource?.key !== selectionFilterKey) {
    setSelectionFilterSource({
      key: selectionFilterKey,
      selection: nextSelectionFilterSource,
    });
  }

  const selectedApples = getSelectedApples(
    selectToolState.selectedObjects,
    apples,
  );
  const commonAppleAnimation = getCommonAppleAnimation(selectedApples);
  const commonAppleGravity = getCommonAppleGravity(selectedApples);
  const selectedPolygons = getSelectedPolygons(selectToolState);
  const selectedAutoGrassPolygons = getAutoGrassablePolygonsFromSelection(
    selectToolState.selectedVertices,
  );
  const canToggleGrass = selectedPolygons.length > 0;
  const selectedPictures = getSelectedPictures(selectToolState, pictures);
  const completeSelectedPolygons = getCompleteSelectedPolygons(
    selectToolState,
    polygons,
  );
  const selectedKillers = killers.filter((killer) =>
    selectToolState.selectedObjects.includes(killer),
  );
  const selectedFlowers = flowers.filter((flower) =>
    selectToolState.selectedObjects.includes(flower),
  );
  const selectionCanBeSaved =
    (!selectToolState.selectedVertices.length ||
      completeSelectedPolygons.length > 0) &&
    Boolean(
      completeSelectedPolygons.length ||
      selectedApples.length ||
      selectedKillers.length ||
      selectedFlowers.length ||
      selectedPictures.length,
    );
  const hasSelection =
    selectToolState.selectedVertices.length > 0 ||
    selectToolState.selectedObjects.length > 0 ||
    selectToolState.selectedPictures.length > 0;
  const canDuplicate = selectTool?.canDuplicateSelection() ?? false;
  const selectionGroups = getSelectionGroups(selectToolState, {
    apples,
    killers,
    flowers,
    start,
    sessionArtifacts,
    pictures,
  });
  const sourceSelectionGroups = getSelectionGroups(nextSelectionFilterSource, {
    apples,
    killers,
    flowers,
    start,
    sessionArtifacts,
    pictures,
  });
  const selectionCount = selectionGroups.reduce(
    (total, group) => total + group.count,
    0,
  );
  const sourceSelectionCount = sourceSelectionGroups.reduce(
    (total, group) => total + group.count,
    0,
  );
  const subtypes = getSelectionSubtypes(nextSelectionFilterSource, apples, pictures);
  const activeSelectionKinds = new Set(
    selectionGroups.map((group) => group.kind),
  );
  const showSelectionSummary = sourceSelectionCount > 1;
  const canArrange = selectTool?.canArrangeSelection() ?? false;
  const toolbarSections: React.ReactNode[] = [];

  if (showSelectionSummary) {
    toolbarSections.push(
      <SelectionGroupsMenu
        activeKinds={activeSelectionKinds}
        currentCount={selectionCount}
        subtypes={subtypes}
        selection={selectToolState}
        onSelect={(kind) => {
          selectTool?.selectSelectionKinds(new Set([kind]), nextSelectionFilterSource);
        }}
        onSubtypeSelect={(subtype, exclusive) => {
          const current = captureSelectionFilterSource(selectToolState);
          const active = isSubtypeActive(subtype, current);
          const next = exclusive
            ? subtype.selection
            : toggleSubtype(current, subtype.selection, active);
          selectTool?.selectSelectionKinds(
            new Set(sourceSelectionGroups.map((group) => group.kind)),
            next,
            { closeContextMenu: exclusive },
          );
        }}
        onToggle={(kind) => {
          const nextKinds = new Set(activeSelectionKinds);
          if (nextKinds.has(kind)) {
            if (nextKinds.size === 1) return;
            nextKinds.delete(kind);
          } else {
            nextKinds.add(kind);
          }
          const current = captureSelectionFilterSource(selectToolState);
          // Preserve narrowed subtypes in other active groups when toggling a parent.
          let source = nextSelectionFilterSource;
          if (activeSelectionKinds.has(kind)) {
            source = current;
          } else {
            for (const group of sourceSelectionGroups) {
              if (group.kind === kind || !activeSelectionKinds.has(group.kind)) continue;
              for (const subtype of subtypes[group.kind] ?? []) {
                const missing = toggleSubtype(subtype.selection, current, true);
                source = toggleSubtype(source, missing, true);
              }
            }
          }
          selectTool?.selectSelectionKinds(
            nextKinds,
            source,
            { closeContextMenu: false },
          );
        }}
        sourceGroups={sourceSelectionGroups}
      />,
    );
  }

  const propertyControlsStartIndex = toolbarSections.length;
  const selectedImages = referenceImages.filter((image) =>
    selectToolState.selectedObjects.includes(image.position),
  );
  if (selectedApples.length > 0) {
    toolbarSections.push(
      <SelectedApplesMenu
        selectedApples={selectedApples}
        currentAnimation={commonAppleAnimation}
        currentGravity={commonAppleGravity}
        onAnimationChange={(animation) => {
          setApples(
            updateSelectedApples(apples, selectedApples, { animation }),
          );
        }}
        onGravityChange={(gravity) => {
          setApples(updateSelectedApples(apples, selectedApples, { gravity }));
        }}
      />,
    );
  }

  if (canToggleGrass) {
    toolbarSections.push(
      <VertexContextMenuToolbar
        role="group"
        tabIndex={-1}
        orientation="horizontal"
        className="border-0 bg-transparent p-0 shadow-none"
        onAutoGrass={
          selectedAutoGrassPolygons.length > 0
            ? () => {
                setPolygons(
                  appendAutoGrassForPolygons({
                    polygons,
                    sourcePolygons: selectedAutoGrassPolygons,
                    options: autoGrassOptions ?? defaultAutoGrassOptions,
                  }),
                );
              }
            : undefined
        }
        onGrassToggle={() => {
          const selectedPolygonSet = new Set(selectedPolygons);
          setPolygons(
            polygons.map((polygon) =>
              selectedPolygonSet.has(polygon)
                ? { ...polygon, grass: !polygon.grass }
                : polygon,
            ),
          );
        }}
      />,
    );
  }

  if (selectedPictures.length > 0) {
    const commonPictureDistance = getCommonPictureDistance(selectedPictures);
    const commonPictureClip = getCommonPictureClip(selectedPictures);
    const selectedPicturePositions = new Set(
      selectedPictures.map((picture) => picture.position),
    );

    toolbarSections.push(
      <PicturePropertiesToolbar
        role="group"
        tabIndex={-1}
        orientation="horizontal"
        variant="summary-popover"
        className="!h-8 w-fit border-0 bg-transparent px-1.5 shadow-none"
        distance={commonPictureDistance}
        clip={commonPictureClip}
        onDistanceChange={(distance) => {
          setPictures(
            pictures.map((picture) =>
              selectedPicturePositions.has(picture.position)
                ? { ...picture, distance }
                : picture,
            ),
          );
        }}
        onClipChange={(clip) => {
          setPictures(
            pictures.map((picture) =>
              selectedPicturePositions.has(picture.position)
                ? { ...picture, clip }
                : picture,
            ),
          );
        }}
      />,
    );
  }

  const imagePropertiesIndex = toolbarSections.length;
  if (selectedImages.length > 0) {
    toolbarSections.push(
      <ImageOpacityControl
        key={selectedImages.map((image) => image.id).join(",")}
        images={selectedImages}
      />,
    );
  }

  const pictureStackIndex = toolbarSections.length;
  if (selectTool && selectToolState.contextMenuPictureHits) {
    const pictureByPosition = new Map(
      pictures.map((picture) => [picture.position, picture]),
    );
    const pictureHits = selectToolState.contextMenuPictureHits.flatMap(
      (position) => {
        const picture = pictureByPosition.get(position);
        return picture && isPictureSelectable(pictureVisibility, picture)
          ? [picture]
          : [];
      },
    );
    if (pictureHits.length > 1) {
      toolbarSections.push(
        <SelectUnderneathMenu
          pictures={pictureHits}
          selected={selectToolState.selectedPictures}
          tool={selectTool}
        />,
      );
    }
  }

  const canvas =
    typeof document === "undefined" ? null : document.querySelector("canvas");
  const collisionBoundary = canvas ?? undefined;

  const anchorPosition = getContextMenuAnchorPosition(
    selectToolState.contextMenuPosition ?? { x: 0, y: 0 },
  );

  const anchor = createRectAnchor(anchorPosition, canvas, {
    width: 0,
    height: 0,
  });

  const directMenu = toolbarSections.length === 0;
  const selectionActionsIndex = toolbarSections.length;
  toolbarSections.push(
    <SelectionActionsMenu
      canConvertPicture={Boolean(selectTool?.getSelectedPictureForConversion())}
      onConvertPicture={onConvertPicture}
      canReplace={(selectTool?.getReplacementCount() ?? 0) > 0}
      onReplace={onReplace}
      canFill={completeSelectedPolygons.some(
        (polygon) => !polygon.grass && polygon.vertices.length >= 3,
      )}
      onFill={onFill}
      direct={directMenu}
      anchor={anchor}
      onClose={() => selectTool?.closeContextMenu()}
      canSaveToLibrary={selectionCanBeSaved}
      onSaveToLibrary={() =>
        getTool<ShapeTool>("shape")?.saveLibraryItem({
          polygons: completeSelectedPolygons,
          apples: selectedApples,
          killers: selectedKillers,
          flowers: selectedFlowers,
          pictures: selectedPictures,
        })
      }
      canTransform={selectTool?.canTransformSelection() ?? false}
      canSkewOrMirror={selectTool?.canSkewOrMirrorSelection() ?? false}
      transforming={Boolean(
        selectToolState.transformMode && !selectToolState.skewMode,
      )}
      skewing={Boolean(
        selectToolState.transformMode && selectToolState.skewMode,
      )}
      onSkew={() => selectTool?.toggleTransform(true)}
      onTransform={() => selectTool?.toggleTransform()}
      onMirror={(direction) => selectTool?.mirrorSelection(direction)}
      canArrange={canArrange}
      canDuplicate={canDuplicate}
      canDelete={selectTool?.canDeleteSelection() ?? false}
      onArrange={(direction) => {
        selectTool?.arrangeSelectedPictures(direction);
      }}
      onCopy={() => {
        selectTool?.copyCurrentSelection();
        selectTool?.closeContextMenu();
      }}
      onDuplicate={() => {
        selectTool?.duplicateSelectionWithOffset();
        selectTool?.closeContextMenu();
      }}
      onDelete={() => {
        selectTool?.deleteCurrentSelection();
        selectTool?.closeContextMenu();
      }}
    />,
  );

  if (!hasSelection)
    return (
      <CanvasContextMenu
        key={`${anchorPosition.x},${anchorPosition.y}`}
        anchor={anchor}
        selectTool={selectTool}
        worldPosition={selectToolState.contextMenuWorldPosition}
      />
    );
  if (directMenu) return toolbarSections[selectionActionsIndex];

  return (
    <Popover
      open={Boolean(contextMenuType)}
      modal={false}
      onOpenChange={(open) => {
        if (!open) {
          selectTool?.closeContextMenu();
        }
      }}
    >
      <PopoverContent
        anchor={anchor}
        positionMethod="fixed"
        initialFocus={false}
        finalFocus={false}
        side="top"
        align="start"
        collisionBoundary={collisionBoundary}
        collisionPadding={TOOLBAR_COLLISION_PADDING_PX}
        collisionAvoidance={{
          side: "flip",
          align: "shift",
          fallbackAxisSide: "none",
        }}
        className="z-50 outline-hidden"
      >
        <Toolbar
          tabIndex={-1}
          orientation="horizontal"
          className="max-w-[calc(100vw-1rem)] overflow-auto"
        >
          {toolbarSections.map((section, index) => (
            <ToolbarSection
              key={index}
              separated={
                index > 0 &&
                (index === propertyControlsStartIndex ||
                  index === pictureStackIndex ||
                  index === selectionActionsIndex ||
                  (selectedImages.length > 0 && index === imagePropertiesIndex))
              }
            >
              {section}
            </ToolbarSection>
          ))}
        </Toolbar>
      </PopoverContent>
    </Popover>
  );
}

function ToolbarSection({
  children,
  separated,
}: {
  children: React.ReactNode;
  separated: boolean;
}) {
  return (
    <>
      {separated ? <ToolbarSeparator /> : null}
      {children}
    </>
  );
}

function SelectUnderneathMenu({
  pictures,
  selected,
  tool,
}: {
  pictures: Picture[];
  selected: Position[];
  tool: SelectTool;
}) {
  const { lgr, isLoaded } = useLgrAssets();
  return (
    <DropdownMenu
      modal={false}
      onOpenChange={(open) => {
        if (!open) tool.previewPictureUnderPointer();
      }}
    >
      <DropdownMenuTrigger>
        <Button
          type="button"
          size="sm"
          className="gap-1.5 px-2"
          iconAfter={<CaretDownIcon />}
          iconSize="xs"
        >
          Select underneath
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="start"
        sideOffset={6}
        finalFocus={false}
        className="max-h-[min(18rem,var(--available-height))] w-56"
      >
        <DropdownMenuGroup>
          {pictures.map((picture, index) => {
            const label = picture.texture
              ? [
                  formatSpriteTitle(picture.texture),
                  formatMaskTitle(picture.mask),
                ]
                  .filter(Boolean)
                  .join(" · ")
              : isColorSpriteName(picture.name)
                ? picture.name
                : formatSpriteTitle(picture.name || "Picture");
            const isSelected = selected.includes(picture.position);
            return (
              <DropdownMenuItem
                key={index}
                className="data-highlighted:bg-primary-hover"
                label={label}
                onFocus={() => tool.previewPictureUnderPointer(picture.position)}
                onBlur={() => tool.previewPictureUnderPointer()}
                onClick={() => tool.selectPictureUnderPointer(picture.position)}
              >
                <PictureIcon
                  className="h-5 w-5 shrink-0"
                  src={
                    isLoaded
                      ? picture.texture
                        ? (lgr.getMaskedTexturePreview(
                            picture.texture,
                            picture.mask,
                          ) ?? lgr.getSpritePreview(picture.texture))
                        : lgr.getSpritePreview(picture.name)
                      : undefined
                  }
                />
                <span className="min-w-0 flex-1 truncate">{label}</span>
                <span className="text-xs text-secondary">
                  <span className="sr-only">Distance </span>
                  {picture.distance}
                </span>
                <Icon
                  size="xs"
                  className={cn("shrink-0", !isSelected && "invisible")}
                >
                  <CheckIcon />
                </Icon>
                {isSelected && <span className="sr-only">Selected</span>}
              </DropdownMenuItem>
            );
          })}
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

type SelectionGroup = {
  kind: SelectSelectionKind;
  label: string;
  singularLabel: string;
  count: number;
};

type SelectionFilterSource = Pick<
  SelectToolState,
  "selectedVertices" | "selectedObjects" | "selectedPictures"
>;

type SelectionSubtype = {
  key: string;
  label: string;
  picture?: Picture;
  selection: SelectionFilterSource;
};

type SelectionSubtypes = Partial<Record<SelectSelectionKind, SelectionSubtype[]>>;

function SelectionGroupsMenu({
  activeKinds,
  currentCount,
  onSelect,
  onToggle,
  sourceGroups,
  subtypes,
  selection,
  onSubtypeSelect,
}: {
  activeKinds: ReadonlySet<SelectSelectionKind>;
  currentCount: number;
  onSelect: (kind: SelectSelectionKind) => void;
  onToggle: (kind: SelectSelectionKind) => void;
  sourceGroups: SelectionGroup[];
  subtypes: SelectionSubtypes;
  selection: SelectionFilterSource;
  onSubtypeSelect: (subtype: SelectionSubtype, exclusive: boolean) => void;
}) {
  const totalCount = sourceGroups.reduce(
    (total, group) => total + group.count,
    0,
  );
  const icons = useSelectionGroupIcons();
  const { lgr, isLoaded } = useLgrAssets();
  const [openSubtype, setOpenSubtype] = useState<SelectSelectionKind | null>(
    null,
  );
  const [onlyPreviewKind, setOnlyPreviewKind] =
    useState<SelectSelectionKind | null>(null);
  const onlyGroup = sourceGroups.length === 1 ? sourceGroups[0] : null;

  if (onlyGroup && (subtypes[onlyGroup.kind]?.length ?? 0) < 2) {
    return (
      <span
        className="inline-flex h-10 shrink-0 items-center justify-center px-2 text-xs font-bold"
        aria-label={formatSelectionSummary(onlyGroup)}
      >
        {formatSelectionSummary(onlyGroup)}
      </span>
    );
  }

  return (
    <DropdownMenu
      modal={false}
      onOpenChange={(open) => {
        if (!open) setOpenSubtype(null);
      }}
    >
      <DropdownMenuTrigger>
        <Button
          type="button"
          iconAfter={<CaretDownIcon aria-hidden="true" />}
          iconSize="xs"
          className="min-w-[4.75rem] gap-3 py-1 pr-2 pl-3 text-left"
          aria-label={`Filter selection, ${totalCount} selected`}
        >
          <span className="flex flex-col items-start gap-1 leading-none">
            <span className="text-[10px] leading-3 font-light text-primary">
              Filter
            </span>
            <span className="text-xs leading-3 font-semibold text-primary">
              {currentCount} selected
            </span>
          </span>
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="start"
        side="bottom"
        onPointerLeave={() => setOnlyPreviewKind(null)}
      >
        <DropdownMenuGroup className="w-56">
          {sourceGroups.map((group) => {
            const isActive = activeKinds.has(group.kind);
            const canToggle = isActive ? activeKinds.size > 1 : true;
            const isPreviewingOnly = onlyPreviewKind === group.kind;
            const showCheck = onlyPreviewKind ? isPreviewingOnly : isActive;
            const checkboxLabel = `${
              isActive ? "Exclude" : "Include"
            } ${group.label.toLowerCase()} ${isActive ? "from" : "in"} selection`;
            const quickFilterLabel = `Select only ${group.label.toLowerCase()}`;
            const children = subtypes[group.kind] ?? [];

            return (
              <div
                key={group.kind}
                className="flex items-center gap-0.5 rounded-xs p-0.5"
              >
                <DropdownMenuCheckboxItem
                  checked={isActive}
                  indicator={<SelectionFilterCheck checked={showCheck} />}
                  disabled={!canToggle}
                  onCheckedChange={() => onToggle(group.kind)}
                  className={cn(
                    "flex h-8 min-w-0 flex-1 cursor-pointer items-center gap-1.5 rounded-xs px-1.5 py-0 text-left text-sm leading-none transition-colors active:bg-primary-active data-disabled:pointer-events-none data-disabled:opacity-55 data-highlighted:bg-primary-hover",
                    isActive && "text-primary",
                  )}
                  aria-label={checkboxLabel}
                >
                  <Icon
                    size="sm"
                    className="flex items-center justify-center opacity-75"
                  >
                    {icons[group.kind]}
                  </Icon>
                  <span className="min-w-0 flex-1 truncate leading-4">
                    {group.label}
                  </span>
                  <span className="pl-1.5 text-xs leading-4 font-medium text-secondary">
                    {group.count}
                  </span>
                </DropdownMenuCheckboxItem>
                {children.length > 1 ? (
                  <DropdownMenuSub
                    open={openSubtype === group.kind}
                    onOpenChange={(open) =>
                      setOpenSubtype((current) =>
                        open
                          ? group.kind
                          : current === group.kind
                            ? null
                            : current,
                      )
                    }
                  >
                    <DropdownMenuSubTrigger
                      openOnHover={false}
                      className="h-8 w-8 shrink-0 justify-center p-0 text-secondary data-highlighted:bg-primary-hover"
                      iconAfter={null}
                      aria-label={`Filter ${group.label.toLowerCase()}`}
                    >
                      <Icon size="sm">
                        <CaretRightIcon weight="bold" />
                      </Icon>
                    </DropdownMenuSubTrigger>
                    <DropdownMenuSubContent className="w-56" sideOffset={4}>
                      <DropdownMenuItem onClick={() => onSelect(group.kind)}>
                        {quickFilterLabel}
                      </DropdownMenuItem>
                      <DropdownMenuSeparator />
                      <DropdownMenuGroup>
                        {children.map((subtype) => {
                          const active = isSubtypeActive(subtype, selection);
                          const count = selectionSize(subtype.selection);
                          const selectedCount = subtypeSelectedCount(
                            subtype,
                            selection,
                          );
                          const label = `Select only ${subtype.label}`;
                          return (
                            <div
                              key={subtype.key}
                              className="flex items-center gap-0.5 rounded-xs p-0.5"
                            >
                              <DropdownMenuCheckboxItem
                                checked={active}
                                indicator={
                                  <SelectionFilterCheck checked={active} />
                                }
                                disabled={
                                  active && selectedCount === currentCount
                                }
                                onCheckedChange={() =>
                                  onSubtypeSelect(subtype, false)
                                }
                                className="flex h-8 min-w-0 flex-1 cursor-pointer items-center gap-1.5 rounded-xs px-1.5 py-0 text-left text-sm leading-none active:bg-primary-active data-disabled:opacity-55 data-highlighted:bg-primary-hover"
                                aria-label={`${active ? "Exclude" : "Include"} ${subtype.label}`}
                              >
                                {subtype.picture && (
                                  <PictureIcon
                                    className="h-5 w-5 shrink-0"
                                    src={
                                      isLoaded
                                        ? subtype.picture.texture
                                          ? (lgr.getMaskedTexturePreview(
                                              subtype.picture.texture,
                                              subtype.picture.mask,
                                            ) ??
                                            lgr.getSpritePreview(
                                              subtype.picture.texture,
                                            ))
                                          : lgr.getSpritePreview(
                                              subtype.picture.name,
                                            )
                                        : undefined
                                    }
                                  />
                                )}
                                <span className="min-w-0 flex-1 truncate">
                                  {subtype.label}
                                </span>
                                <span className="text-xs text-secondary">
                                  {count}
                                </span>
                              </DropdownMenuCheckboxItem>
                              <Tooltip>
                                <TooltipTrigger>
                                  <DropdownMenuItem
                                    onClick={() =>
                                      onSubtypeSelect(subtype, true)
                                    }
                                    className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xs p-0 text-secondary data-highlighted:bg-primary-hover data-highlighted:text-primary"
                                    aria-label={label}
                                  >
                                    <Icon size="sm">
                                      <ArrowRightIcon weight="bold" />
                                    </Icon>
                                  </DropdownMenuItem>
                                </TooltipTrigger>
                                <TooltipContent side="right">
                                  {label}
                                </TooltipContent>
                              </Tooltip>
                            </div>
                          );
                        })}
                      </DropdownMenuGroup>
                    </DropdownMenuSubContent>
                  </DropdownMenuSub>
                ) : (
                  <Tooltip>
                    <TooltipTrigger>
                      <DropdownMenuItem
                        onPointerEnter={() => setOnlyPreviewKind(group.kind)}
                        onFocus={() => setOnlyPreviewKind(group.kind)}
                        onPointerLeave={() => setOnlyPreviewKind(null)}
                        onBlur={() => setOnlyPreviewKind(null)}
                        onClick={() => onSelect(group.kind)}
                        className="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-xs p-0 text-secondary transition-colors active:bg-primary-active data-highlighted:bg-primary-hover data-highlighted:text-primary"
                        aria-label={quickFilterLabel}
                      >
                        <Icon size="sm">
                          <ArrowRightIcon weight="bold" />
                        </Icon>
                      </DropdownMenuItem>
                    </TooltipTrigger>
                    <TooltipContent side="right">
                      {quickFilterLabel}
                    </TooltipContent>
                  </Tooltip>
                )}
              </div>
            );
          })}
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function SelectionFilterCheck({ checked }: { checked: boolean }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "flex h-4 w-4 shrink-0 items-center justify-center rounded border text-white",
        checked ? "border-transparent" : "border-slate-500",
      )}
      style={checked ? { backgroundColor: colors.sky } : undefined}
    >
      {checked && <CheckIcon weight="bold" className="h-3 w-3" />}
    </span>
  );
}

function useSelectionGroupIcons(): Record<
  SelectSelectionKind,
  React.ReactNode
> {
  const apple1 = useLgrSprite("qfood1");
  const apple2 = useLgrSprite("qfood2");
  const appleSprites = useAppleSprites();
  const killerSprite = useLgrSprite("qkiller");
  const flowerSprite = useLgrSprite("qexit");
  const pictureSprite = useLgrSprite(defaultPictureState.name);
  const textureSprite = useTextureMaskSprites().find(
    ({ texture, mask }) =>
      texture.texture === defaultTextureState.texture &&
      mask === defaultTextureState.mask,
  );
  const appleSprite =
    appleSprites.find(
      ({ animation }) => animation === defaultAppleState.animation,
    ) ?? (defaultAppleState.animation === 2 ? apple2 : apple1);

  return {
    groundVertices: (
      <VertexIcon className="opacity-100" {...getVertexIconProps("normal")} />
    ),
    grassVertices: (
      <VertexIcon className="opacity-100" {...getVertexIconProps("grass")} />
    ),
    apples: <SpriteIcon className="opacity-100" src={appleSprite.src} />,
    killers: <SpriteIcon className="opacity-100" src={killerSprite.src} />,
    flowers: <SpriteIcon className="opacity-100" src={flowerSprite.src} />,
    sessionArtifacts: <KuskiIcon className="opacity-100" />,
    referenceImages: (
      <PictureIcon className="opacity-100" src={pictureSprite.src} />
    ),
    start: <KuskiIcon className="opacity-100" />,
    pictures: <PictureIcon className="opacity-100" src={pictureSprite.src} />,
    colors: <ColorToolIcon />,
    textures: (
      <PictureIcon
        className={
          textureSprite?.mask === Mask.Litt
            ? "h-3 w-3 opacity-100"
            : "opacity-100"
        }
        src={textureSprite?.maskedSrc ?? textureSprite?.src}
      />
    ),
  };
}

function SelectionActionsMenu({
  canConvertPicture,
  onConvertPicture,
  canReplace,
  canFill,
  onReplace,
  onFill,
  direct,
  anchor,
  onClose,
  canSaveToLibrary,
  onSaveToLibrary,
  canTransform,
  canSkewOrMirror,
  transforming,
  skewing,
  onSkew,
  onTransform,
  onMirror,
  canArrange,
  canDuplicate,
  canDelete,
  onArrange,
  onCopy,
  onDuplicate,
  onDelete,
}: {
  canConvertPicture: boolean;
  onConvertPicture: () => void;
  canReplace: boolean;
  canFill: boolean;
  onReplace: () => void;
  onFill: () => void;
  direct: boolean;
  anchor: PointAnchor;
  onClose: () => void;
  canSaveToLibrary: boolean;
  onSaveToLibrary: () => void;
  canTransform: boolean;
  canSkewOrMirror: boolean;
  transforming: boolean;
  skewing: boolean;
  onSkew: () => void;
  onTransform: () => void;
  onMirror: (direction: MirrorSelectionDirection) => void;
  canArrange: boolean;
  canDuplicate: boolean;
  canDelete: boolean;
  onArrange: (direction: ArrangeSelectionDirection) => void;
  onCopy: () => void;
  onDuplicate: () => void;
  onDelete: () => void;
}) {
  const modifier = useModifier();
  const testStartMenu = useEditor((state) => state.testStartMenu);
  const singleStartTarget = useEditor((state) => {
    const selection = state.actions.getToolState<SelectToolState>("select");
    const id = state.testStartMenu?.id;
    const position =
      id === null
        ? state.start
        : state.testStarts.items.find((item) => item.id === id)?.position;
    return Boolean(
      position &&
      selection &&
      selection.selectedVertices.length === 0 &&
      selection.selectedPictures.length === 0 &&
      selection.selectedObjects.length === 1 &&
      selection.selectedObjects[0] === position,
    );
  });
  const showAddTestPlayer =
    testStartMenu?.selectionMenu && testStartMenu.id === undefined;
  const onlyTestStartActions =
    !canTransform &&
    !canDuplicate &&
    !canArrange &&
    (!canDelete || (singleStartTarget && testStartMenu?.id !== null));
  // Context menus register the floating parent without needing a trigger,
  // so opening a submenu does not dismiss the parent as a sibling menu.
  const MenuRoot = direct ? ContextMenu.Root : DropdownMenu;

  const actionGroups = [
    {
      key: "transform",
      visible: canTransform || canArrange,
      content: (
        <>
          {canTransform && (
            <DropdownMenuSub>
              <DropdownMenuSubTrigger openOnHover>
                Transform
              </DropdownMenuSubTrigger>
              <DropdownMenuSubContent>
                <DropdownMenuGroup>
                  <DropdownMenuItem shortcut="R" onClick={onTransform}>
                    {transforming ? "Exit resize & rotate" : "Resize & rotate"}
                  </DropdownMenuItem>
                  {canSkewOrMirror && (
                    <>
                      <DropdownMenuItem onClick={onSkew}>
                        {skewing ? "Exit skew" : "Skew"}
                      </DropdownMenuItem>
                      <DropdownMenuItem onClick={() => onMirror("horizontal")}>
                        Mirror horizontally
                      </DropdownMenuItem>
                      <DropdownMenuItem onClick={() => onMirror("vertical")}>
                        Mirror vertically
                      </DropdownMenuItem>
                    </>
                  )}
                </DropdownMenuGroup>
              </DropdownMenuSubContent>
            </DropdownMenuSub>
          )}
          {canArrange && (
            <DropdownMenuSub>
              <DropdownMenuSubTrigger openOnHover>
                Arrange
              </DropdownMenuSubTrigger>
              <DropdownMenuSubContent>
                <DropdownMenuGroup>
                  <DropdownMenuItem
                    shortcut={`${modifier} + ]`}
                    onClick={() => onArrange("forward")}
                  >
                    Bring forward
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    shortcut={`${modifier} + Shift + ]`}
                    onClick={() => onArrange("front")}
                  >
                    Bring to front
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    shortcut={`${modifier} + [`}
                    onClick={() => onArrange("backward")}
                  >
                    Send backward
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    shortcut={`${modifier} + Shift + [`}
                    onClick={() => onArrange("back")}
                  >
                    Send to back
                  </DropdownMenuItem>
                </DropdownMenuGroup>
              </DropdownMenuSubContent>
            </DropdownMenuSub>
          )}
        </>
      ),
    },
    {
      key: "clipboard",
      visible: canDuplicate,
      content: (
        <>
          <DropdownMenuItem shortcut={`${modifier} + C`} onClick={onCopy}>
            Copy
          </DropdownMenuItem>
          <DropdownMenuItem shortcut={`${modifier} + D`} onClick={onDuplicate}>
            Duplicate
          </DropdownMenuItem>
        </>
      ),
    },
    {
      key: "content",
      visible: canFill || canReplace || canConvertPicture,
      content: (
        <>
          {canFill && (
            <DropdownMenuItem onClick={onFill}>Fill</DropdownMenuItem>
          )}
          {canReplace && (
            <DropdownMenuItem onClick={onReplace}>Replace</DropdownMenuItem>
          )}
          {canConvertPicture && (
            <DropdownMenuItem onClick={onConvertPicture}>
              Convert picture…
            </DropdownMenuItem>
          )}
        </>
      ),
    },
    {
      key: "library",
      visible: canSaveToLibrary,
      content: (
        <>
          <DropdownMenuItem onClick={onSaveToLibrary}>
            Save to library
          </DropdownMenuItem>
        </>
      ),
    },
    {
      key: "test-start",
      visible: showAddTestPlayer || singleStartTarget,
      content:
        showAddTestPlayer || onlyTestStartActions ? (
          <TestStartMenuItems />
        ) : (
          <TestStartSubmenu />
        ),
    },
    {
      key: "delete",
      visible: canDelete && !onlyTestStartActions,
      content: (
        <>
          <DropdownMenuItem shortcut="Delete" onClick={onDelete}>
            Delete
          </DropdownMenuItem>
        </>
      ),
    },
  ].filter((group) => group.visible);

  return (
    <MenuRoot
      {...(direct ? {} : { modal: false })}
      open={direct ? true : undefined}
      onOpenChange={(open) => {
        if (direct && !open) onClose();
      }}
    >
      {!direct && (
        <DropdownMenuTrigger>
          <ToolbarButton type="button" aria-label="More selection actions">
            <DotsThreeVerticalIcon weight="light" />
          </ToolbarButton>
        </DropdownMenuTrigger>
      )}
      <DropdownMenuContent
        anchor={direct ? anchor : undefined}
        positionMethod={direct ? "fixed" : undefined}
        finalFocus={false}
        align={direct ? "start" : "end"}
        side="bottom"
        sideOffset={direct ? 0 : 12}
      >
        {actionGroups.map((group, index) => (
          <Fragment key={group.key}>
            {index > 0 && <DropdownMenuSeparator />}
            <DropdownMenuGroup>{group.content}</DropdownMenuGroup>
          </Fragment>
        ))}
      </DropdownMenuContent>
    </MenuRoot>
  );
}

function SelectedApplesMenu({
  selectedApples,
  currentAnimation,
  currentGravity,
  onAnimationChange,
  onGravityChange,
}: {
  selectedApples: Apple[];
  currentAnimation: AppleAnimation | null;
  currentGravity: Gravity | null;
  onAnimationChange: (animation: AppleAnimation) => void;
  onGravityChange: (gravity: Gravity) => void;
}) {
  const apple1 = useLgrSprite("qfood1");
  const apple2 = useLgrSprite("qfood2");
  const appleSprites = useAppleSprites();
  const displayAnimation = currentAnimation ?? defaultAppleState.animation;
  const fallbackApples: Partial<Record<AppleAnimation, typeof apple1>> = {
    1: apple1,
    2: apple2,
  };
  const apple =
    appleSprites.find(
      ({ animation, src }) => animation === displayAnimation && src,
    ) ??
    (fallbackApples[displayAnimation] || apple1);
  const ariaLabel =
    selectedApples.length === 1 ? "Edit apple" : "Edit selected apples";

  return (
    <Popover modal={false}>
      <PopoverTrigger>
        <ToolbarButton
          type="button"
          className="relative"
          aria-label={ariaLabel}
        >
          <span className="relative block h-6 w-6">
            <SpriteIcon className="block h-full w-full" src={apple.src} />
            {currentGravity === null ? null : (
              <AppleArrowIcon gravity={currentGravity} />
            )}
          </span>
        </ToolbarButton>
      </PopoverTrigger>
      <PopoverContent
        initialFocus={false}
        finalFocus={false}
        side="bottom"
        align="center"
        className="z-50 outline-hidden"
      >
        <AppleToolbar
          role="group"
          tabIndex={-1}
          withShortcuts={false}
          currentAnimation={currentAnimation}
          currentGravity={currentGravity}
          orientation="horizontal"
          onAnimationChange={onAnimationChange}
          onGravityChange={onGravityChange}
        />
      </PopoverContent>
    </Popover>
  );
}

function getSelectedApples(selectedObjects: Position[], apples: Apple[]) {
  return selectedObjects
    .map((selectedObject) =>
      apples.find((apple) => apple.position === selectedObject),
    )
    .filter((apple): apple is Apple => Boolean(apple));
}

function getCommonAppleAnimation(apples: Apple[]): AppleAnimation | null {
  if (apples.length === 0) return null;
  const animation = apples[0].animation;
  return apples.every((apple) => apple.animation === animation)
    ? animation
    : null;
}

function getCommonAppleGravity(apples: Apple[]): Gravity | null {
  if (apples.length === 0) return null;
  const gravity = apples[0].gravity;
  return apples.every((apple) => apple.gravity === gravity) ? gravity : null;
}

function updateSelectedApples(
  apples: Apple[],
  selectedApples: Apple[],
  values: Partial<Pick<Apple, "animation" | "gravity">>,
) {
  const selectedPositions = new Set(
    selectedApples.map((apple) => apple.position),
  );
  return apples.map((apple) =>
    selectedPositions.has(apple.position) ? { ...apple, ...values } : apple,
  );
}

function getSelectedPolygons(selectToolState: SelectToolState) {
  return Array.from(
    new Set(selectToolState.selectedVertices.map(({ polygon }) => polygon)),
  );
}

function getSelectedPictures(
  selectToolState: Pick<SelectToolState, "selectedPictures">,
  pictures: Picture[],
) {
  return selectToolState.selectedPictures
    .map((position) => findPictureByPosition(pictures, position))
    .filter((picture): picture is Picture => Boolean(picture));
}

function getCommonPictureDistance(selectedPictures: Picture[]) {
  if (selectedPictures.length === 0) return "mixed";
  const distance = selectedPictures[0].distance;
  return selectedPictures.every((picture) => picture.distance === distance)
    ? distance
    : "mixed";
}

function getCommonPictureClip(selectedPictures: Picture[]) {
  if (selectedPictures.length === 0) return "mixed";
  const clip = selectedPictures[0].clip;
  return selectedPictures.every((picture) => picture.clip === clip)
    ? clip
    : "mixed";
}

function captureSelectionFilterSource(
  selectToolState: SelectToolState,
): SelectionFilterSource {
  return {
    selectedVertices: [...selectToolState.selectedVertices],
    selectedObjects: [...selectToolState.selectedObjects],
    selectedPictures: [...selectToolState.selectedPictures],
  };
}

function selectionSize(selection: SelectionFilterSource) {
  return selection.selectedVertices.length + selection.selectedObjects.length + selection.selectedPictures.length;
}

function subtypeSelectedCount(subtype: SelectionSubtype, selection: SelectionFilterSource) {
  return subtype.selection.selectedObjects.filter((position) => selection.selectedObjects.includes(position)).length +
    subtype.selection.selectedPictures.filter((position) => selection.selectedPictures.includes(position)).length;
}

function isSubtypeActive(subtype: SelectionSubtype, selection: SelectionFilterSource) {
  return subtypeSelectedCount(subtype, selection) === selectionSize(subtype.selection);
}

function toggleSubtype(
  current: SelectionFilterSource,
  subtype: SelectionFilterSource,
  remove: boolean,
): SelectionFilterSource {
  function toggle<T>(items: T[], values: T[]) {
    return remove ? items.filter((item) => !values.includes(item)) : [...new Set([...items, ...values])];
  }
  return {
    selectedVertices: toggle(current.selectedVertices, subtype.selectedVertices),
    selectedObjects: toggle(current.selectedObjects, subtype.selectedObjects),
    selectedPictures: toggle(current.selectedPictures, subtype.selectedPictures),
  };
}

function getSelectionSubtypes(source: SelectionFilterSource, apples: Apple[], pictures: Picture[]): SelectionSubtypes {
  const groups: SelectionSubtypes = {};
  function add(kind: SelectSelectionKind, label: string, position: Position, field: "selectedObjects" | "selectedPictures", key = label, picture?: Picture) {
    const entries = groups[kind] ?? (groups[kind] = []);
    let entry = entries.find((item) => item.key === key);
    if (!entry) {
      entry = { key, label, picture, selection: { selectedVertices: [], selectedObjects: [], selectedPictures: [] } };
      entries.push(entry);
    }
    entry.selection[field].push(position);
  }
  for (const apple of apples) {
    if (source.selectedObjects.includes(apple.position)) {
      add("apples", `Animation ${apple.animation}`, apple.position, "selectedObjects");
    }
  }
  for (const picture of getSelectedPictures(source, pictures)) {
    if (picture.name) {
      const color = isColorSpriteName(picture.name);
      add(color ? "colors" : "pictures", color ? picture.name : formatSpriteTitle(picture.name), picture.position, "selectedPictures", picture.name, picture);
    }
    if (picture.texture) {
      const label = [formatSpriteTitle(picture.texture), formatMaskTitle(picture.mask)].filter(Boolean).join(" · ");
      add("textures", label, picture.position, "selectedPictures", JSON.stringify([picture.texture, picture.mask]), picture);
    }
  }
  for (const entries of Object.values(groups)) entries.sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true }));
  return groups;
}

function getSelectionFilterKey(selectToolState: SelectToolState) {
  const position = selectToolState.contextMenuPosition;
  return position ? `${position.x}:${position.y}` : "selection";
}

function getSelectionGroups(
  selectToolState: SelectionFilterSource,
  editorSelectionSources: {
    apples: { position: Position }[];
    killers: Position[];
    flowers: Position[];
    start: Position;
    sessionArtifacts: SessionArtifact[];
    pictures: Picture[];
  },
) {
  const groups: SelectionGroup[] = [];
  const selectedObjects = selectToolState.selectedObjects;

  addSelectionGroup(groups, {
    kind: "groundVertices",
    label: "Ground vertices",
    singularLabel: "ground vertex",
    count: selectToolState.selectedVertices.filter(
      ({ polygon }) => !polygon.grass,
    ).length,
  });
  addSelectionGroup(groups, {
    kind: "grassVertices",
    label: "Grass vertices",
    singularLabel: "grass vertex",
    count: selectToolState.selectedVertices.filter(
      ({ polygon }) => polygon.grass,
    ).length,
  });
  addSelectionGroup(groups, {
    kind: "apples",
    label: "Apples",
    singularLabel: "apple",
    count: selectedObjects.filter((object) =>
      editorSelectionSources.apples.some((apple) => apple.position === object),
    ).length,
  });
  addSelectionGroup(groups, {
    kind: "killers",
    label: "Killers",
    singularLabel: "killer",
    count: selectedObjects.filter((object) =>
      editorSelectionSources.killers.includes(object),
    ).length,
  });
  addSelectionGroup(groups, {
    kind: "flowers",
    label: "Flowers",
    singularLabel: "flower",
    count: selectedObjects.filter((object) =>
      editorSelectionSources.flowers.includes(object),
    ).length,
  });
  addSelectionGroup(groups, {
    kind: "start",
    label: "Start",
    singularLabel: "start",
    count: selectedObjects.includes(editorSelectionSources.start) ? 1 : 0,
  });

  addSelectionGroup(groups, {
    kind: "sessionArtifacts",
    label: "Session items",
    singularLabel: "session item",
    count: selectedObjects.filter((object) =>
      editorSelectionSources.sessionArtifacts.some(
        (item) => item.kind !== "referenceImage" && item.position === object,
      ),
    ).length,
  });
  addSelectionGroup(groups, {
    kind: "referenceImages",
    label: "Images",
    singularLabel: "image",
    count: selectedObjects.filter((object) =>
      editorSelectionSources.sessionArtifacts.some(
        (item) => item.kind === "referenceImage" && item.position === object,
      ),
    ).length,
  });

  const selectedPictures = getSelectedPictures(
    selectToolState,
    editorSelectionSources.pictures,
  );
  addSelectionGroup(groups, {
    kind: "pictures",
    label: "Pictures",
    singularLabel: "picture",
    count: selectedPictures.filter((picture) => picture.name && !isColorSpriteName(picture.name)).length,
  });
  addSelectionGroup(groups, {
    kind: "colors",
    label: "Colors",
    singularLabel: "color",
    count: selectedPictures.filter((picture) => picture.name && isColorSpriteName(picture.name)).length,
  });
  addSelectionGroup(groups, {
    kind: "textures",
    label: "Textures",
    singularLabel: "texture",
    count: selectedPictures.filter((picture) => Boolean(picture.texture))
      .length,
  });

  return groups;
}

function addSelectionGroup(groups: SelectionGroup[], group: SelectionGroup) {
  if (group.count > 0) groups.push(group);
}

function formatSelectionSummary(group: SelectionGroup) {
  return `${group.count} ${
    group.count === 1 ? group.singularLabel : group.label.toLowerCase()
  }`;
}

function getContextMenuAnchorPosition(canvasPosition: Position) {
  return canvasPosition;
}

function findPictureByPosition(pictures: Picture[], position: Position) {
  return pictures.find((picture) => picture.position === position) ?? null;
}

function createRectAnchor(
  position: Position,
  canvas: HTMLCanvasElement | null,
  size: { width: number; height: number },
): PointAnchor {
  const canvasRect = canvas?.getBoundingClientRect();
  const left = (canvasRect?.left ?? 0) + position.x;
  const top = (canvasRect?.top ?? 0) + position.y;

  return {
    getBoundingClientRect() {
      return DOMRect.fromRect({
        x: left,
        y: top,
        width: size.width,
        height: size.height,
      });
    },
  };
}

function CanvasContextMenu({
  anchor,
  selectTool,
  worldPosition,
}: {
  anchor: PointAnchor;
  selectTool: SelectTool | undefined;
  worldPosition?: Position;
}) {
  const modifier = useModifier();
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  async function paste() {
    if (!worldPosition || !selectTool) return;
    setBusy(true);
    try {
      const pasted = await selectTool.pasteFromSystemClipboard(worldPosition);
      if (pasted) selectTool.closeContextMenu();
      else setFailed(true);
    } finally {
      setBusy(false);
    }
  }
  return (
    <ContextMenu.Root
      open
      onOpenChange={(open) => {
        if (!open) selectTool?.closeContextMenu();
      }}
    >
      <DropdownMenuContent
        anchor={anchor}
        positionMethod="fixed"
        finalFocus={false}
        sideOffset={0}
      >
        <TestStartMenuItems />
        <DropdownMenuItem
          shortcut={`${modifier} + V`}
          closeOnClick={false}
          disabled={busy}
          onClick={() => void paste()}
        >
          Paste
        </DropdownMenuItem>
        {failed && (
          <p
            role="status"
            className="max-w-56 px-2 py-1 text-xs text-secondary"
          >
            No readable Bear Editor JSON. Copy valid JSON, or use {modifier} + V
            if clipboard access is blocked.
          </p>
        )}
      </DropdownMenuContent>
    </ContextMenu.Root>
  );
}
