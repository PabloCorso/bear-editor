import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectTriggerIcon,
  SelectValue,
} from "~/components/ui/select";
import {
  SegmentedControl,
  SegmentedControlItem,
} from "~/components/ui/segmented-control";
import { SpriteIcon } from "~/components/sprite-icon";
import { AppleToolbar } from "./apple-tool-control";
import { MissingAssetsSwitch } from "./missing-assets-switch";
import { ColorPaletteSwitch } from "./color-palette-switch";
import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "~/components/ui/dialog";
import { Button } from "~/components/ui/button";
import {
  Toolbar,
  ToolbarButton,
  ToolbarSeparator,
} from "~/components/ui/toolbar";
import { cn } from "~/utils/misc";
import {
  usePictureSprites,
  useTextureMaskSprites,
  useTextureSprites,
  useLgrAssets,
  useLgrSprite,
} from "~/components/use-lgr-assets";
import { Clip, type Picture } from "~/editor/elma-types";
import type { SelectTool, SelectToolState } from "../tools/select-tool";
import { useEditor } from "~/editor/use-editor-store";
import {
  resolveSelectionFillRegions,
  type SelectionFillRegion,
} from "~/editor/helpers/smart-fill";
import { getPolygonBounds } from "~/editor/render/world-derived-data-cache";
import {
  PictureTexturePicker,
  formatMaskTitle,
  formatSpriteTitle,
  getTextureFillPreviewProps,
} from "./picture-texture-picker";
import { PicturePropertiesToolbar } from "./picture-properties-toolbar";
import { defaultAppleState } from "../tools/apple-tools";
import { defaultPictureState } from "../tools/picture-tool";
import { defaultTextureState } from "../tools/texture-tool";
import { getColorPalette } from "./color-palette";

type ObjectKind = "apples" | "killers" | "flowers";
type ReplacementKind = "object" | "pictures" | "textures" | "colors" | "copied";
const materialKinds = [
  { value: "pictures", label: "Picture" },
  { value: "textures", label: "Texture" },
  { value: "colors", label: "Color" },
] as const;
const fillKinds = materialKinds.filter(({ value }) => value !== "pictures");
const replacementKinds: { value: ReplacementKind; label: string }[] = [
  { value: "object", label: "Object" },
  ...materialKinds,
  { value: "copied", label: "Clipboard" },
];

/** Local settings remain drafts until Fill or Replace is clicked. */
export function ReplaceSelectionDialog({
  tool,
  mode = "replace",
  onClose,
}: {
  tool: SelectTool;
  mode?: "replace" | "fill";
  onClose: () => void;
}) {
  const isFill = mode === "fill";
  const title = isFill ? "Fill" : "Replace";

  const [kind, setKind] = useState<ReplacementKind>(
    isFill ? "textures" : "object",
  );
  const [objectKind, setObjectKind] = useState<ObjectKind>("apples");
  const [apple, setApple] = useState(defaultAppleState);
  const [picture, setPicture] = useState<Omit<Picture, "position"> | null>(
    null,
  );
  const [fillDistance, setFillDistance] = useState(750);
  const [replacementOverrides, setReplacementOverrides] = useState<
    Partial<Pick<Picture, "distance" | "clip">>
  >({});
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const pending = useRef<AbortController | null>(null);
  const { lgr, isLoaded } = useLgrAssets();
  const [showMissingPictures, setShowMissingPictures] = useState(false);
  const [showMissingTextures, setShowMissingTextures] = useState(false);
  const hasMissingPictures =
    isLoaded && lgr.getPictures(true).length > lgr.getPictures().length;
  const hasMissingTextures =
    isLoaded &&
    (lgr.getTextures(true, true).length > lgr.getTextures().length ||
      lgr.getTextureMasks(true).length > lgr.getTextureMasks().length);
  const pictureSprites = usePictureSprites(
    true,
    !isFill && showMissingPictures,
  );
  const textureSprites = useTextureMaskSprites(
    !isFill,
    !isFill && showMissingTextures,
  );
  const [showAllColors, setShowAllColors] = useState(false);
  const killerIcon = useLgrSprite("qkiller");
  const flowerIcon = useLgrSprite("qexit");
  const fillTextures = useTextureSprites();
  const { ordered, baseNames } = useMemo(
    () => getColorPalette(lgr.getColorSprites()),
    // Assets load into the same LGR instance.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [lgr, isLoaded],
  );
  const polygons = useEditor((state) => state.polygons);
  const vertices = useEditor(
    (state) =>
      state.actions.getToolState<SelectToolState>("select")?.selectedVertices,
  );
  const pictureCount = useEditor((state) => state.pictures.length);
  const regions = useMemo(() => {
    if (!isFill || !vertices) return [];
    try {
      return resolveSelectionFillRegions(vertices, polygons);
    } catch {
      return [];
    }
  }, [isFill, vertices, polygons]);
  const fillPreview = useMemo(() => {
    if (
      !regions.length ||
      !picture ||
      (kind !== "textures" && kind !== "colors")
    )
      return null;
    return tool.previewSelectedFill(regions, kind, picture, fillDistance);
    // Asset readiness and the existing picture count invalidate the preview.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tool, regions, kind, picture, fillDistance, lgr, isLoaded, pictureCount]);
  useEffect(() => {
    if (!isFill) return;
    tool.setSelectedFillDraft(
      regions,
      fillPreview?.error ? [] : fillPreview?.pictures,
    );
    return () => tool.setSelectedFillDraft();
  }, [isFill, regions, fillPreview, tool]);
  useEffect(function cancelPendingClipboardOnUnmount() {
    return () => pending.current?.abort();
  }, []);
  const count = tool.getReplacementCount();
  const needsPicture =
    kind === "pictures" || kind === "textures" || kind === "colors";
  const colorSprites = showAllColors
    ? ordered
    : ordered.filter(
        ({ picture: color }) =>
          baseNames.has(color.name) || color.name === picture?.name,
      );
  const sprites =
    kind === "textures"
      ? isFill
        ? fillTextures
        : textureSprites
      : kind === "colors"
        ? colorSprites
        : pictureSprites;
  const assetDefaults =
    picture ??
    (kind === "textures"
      ? (textureSprites[0]?.texture ?? defaultTextureState)
      : kind === "colors"
        ? (colorSprites[0]?.picture ?? { distance: 0, clip: Clip.Unclipped })
        : (pictureSprites[0]?.picture ?? defaultPictureState));
  const properties = isFill
    ? { distance: fillDistance, clip: undefined }
    : {
        ...tool.getReplacementPictureDefaults(assetDefaults),
        ...replacementOverrides,
      };

  const pickerItems =
    kind === "textures"
      ? isFill
        ? fillTextures.map(({ texture, src, width, height }) => ({
            key: texture.texture,
            label: formatSpriteTitle(texture.texture),
            previewSrc: src,
            ...getTextureFillPreviewProps(width, height),
            width,
            height,
            isSelected: picture?.texture === texture.texture,
            onActivate: () => setPicture({ name: "", ...texture }),
          }))
        : textureSprites.map(({ texture, mask, ...sprite }) => ({
            key: `${texture.texture}-${mask}`,
            label: `${formatSpriteTitle(texture.texture)} ${formatMaskTitle(mask)}`,
            previewSrc: sprite.maskedSrc ?? sprite.src,
            width: sprite.width,
            height: sprite.height,
            isSelected:
              picture?.texture === texture.texture && picture?.mask === mask,
            onActivate: () => setPicture({ name: "", ...texture, mask }),
          }))
      : kind === "colors"
        ? colorSprites.map(({ picture: asset, rgb, width, height }) => ({
            key: asset.name,
            label: asset.name,
            title: `#${rgb
              .map((v) => v.toString(16).padStart(2, "0"))
              .join("")
              .toUpperCase()}`,
            previewSrc: lgr.getSpritePreview(asset.name),
            width,
            height,
            isSelected: picture?.name === asset.name,
            onActivate: () => setPicture({ ...asset, texture: "", mask: "" }),
          }))
        : pictureSprites.map(({ picture: asset, ...sprite }) => ({
            key: asset.name,
            label: formatSpriteTitle(asset.name),
            previewSrc: sprite.src,
            width: sprite.width,
            height: sprite.height,
            isSelected: picture?.name === asset.name,
            onActivate: () => setPicture({ ...asset, texture: "", mask: "" }),
          }));

  function changeKind(value: ReplacementKind | null) {
    if (!value || value === kind) return;
    setKind(value);
    setPicture(null);
    setReplacementOverrides({});
    setError(null);
  }

  function close() {
    pending.current?.abort();
    onClose();
  }

  async function replace() {
    const controller = new AbortController();
    pending.current = controller;
    setBusy(true);
    setError(null);
    try {
      const result = needsPicture
        ? picture
          ? isFill
            ? kind === "textures" || kind === "colors"
              ? tool.fillSelectedVertices(kind, picture, fillDistance)
              : "Choose a texture or color."
            : tool.replaceSelectionWithPicture(picture, replacementOverrides)
          : "Choose a material."
        : kind === "copied"
          ? await tool.replaceSelectionWithCopiedContent(controller.signal)
          : tool.replaceSelectionWithObject(objectKind, apple);
      if (controller.signal.aborted) return;
      if (result) setError(result);
      else onClose();
    } catch {
      if (!controller.signal.aborted)
        setError(`Could not ${mode} the selection. Try again.`);
    } finally {
      if (!controller.signal.aborted) setBusy(false);
    }
  }

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) close();
      }}
    >
      <DialogContent>
        <DialogHeader showCloseButton>
          <DialogTitle>{title}</DialogTitle>
        </DialogHeader>
        <DialogBody className="gap-3">
          {isFill ? (
            <SegmentedControl<ReplacementKind>
              aria-label="Type"
              value={kind}
              onValueChange={changeKind}
              disabled={busy}
              className="self-start"
            >
              {fillKinds.map(({ value, label }) => (
                <SegmentedControlItem
                  key={value}
                  value={value}
                  className="h-7 min-w-[3.25rem] px-2 text-xs font-medium whitespace-nowrap"
                >
                  {label}
                </SegmentedControlItem>
              ))}
            </SegmentedControl>
          ) : (
            <Select
              items={replacementKinds}
              value={kind}
              onValueChange={changeKind}
              disabled={busy}
            >
              <SelectTrigger aria-label="Type" className="self-start">
                <SelectValue />
                <SelectTriggerIcon />
              </SelectTrigger>
              <SelectContent>
                {replacementKinds.map(({ value, label }) => (
                  <SelectItem key={value} value={value}>
                    {label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
          {kind === "object" && (
            <Toolbar aria-label="Objects" className="flex-wrap self-start">
              <AppleToolbar
                orientation="horizontal"
                withShortcuts={false}
                className="flex-wrap border-0 bg-transparent p-0 shadow-none"
                isSelected={objectKind === "apples"}
                currentAnimation={apple.animation}
                currentGravity={apple.gravity}
                onAnimationChange={(animation) => {
                  setObjectKind("apples");
                  setApple((current) => ({ ...current, animation }));
                  setError(null);
                }}
                onGravityChange={(gravity) => {
                  setObjectKind("apples");
                  setApple((current) => ({ ...current, gravity }));
                  setError(null);
                }}
              />
              {(
                [
                  { kind: "killers", label: "Killer", src: killerIcon.src },
                  { kind: "flowers", label: "Flower", src: flowerIcon.src },
                ] as const
              ).map(({ kind, label, src }) => (
                <Fragment key={kind}>
                  <ToolbarSeparator />
                  <ToolbarButton
                    size="sm"
                    aria-label={label}
                    aria-pressed={objectKind === kind}
                    isLoading={!src}
                    className={cn(objectKind === kind && "bg-primary-hover/50")}
                    onClick={() => {
                      setObjectKind(kind);
                      setError(null);
                    }}
                  >
                    <SpriteIcon src={src} />
                  </ToolbarButton>
                </Fragment>
              ))}
            </Toolbar>
          )}
          {needsPicture && (
            <>
              <div className="flex items-center gap-2">
                {!isFill && kind === "pictures" && hasMissingPictures && (
                  <MissingAssetsSwitch
                    checked={showMissingPictures}
                    onCheckedChange={setShowMissingPictures}
                  />
                )}
                {!isFill && kind === "textures" && hasMissingTextures && (
                  <MissingAssetsSwitch
                    checked={showMissingTextures}
                    onCheckedChange={setShowMissingTextures}
                  />
                )}
                {kind === "colors" && ordered.length > baseNames.size && (
                  <ColorPaletteSwitch
                    count={ordered.length}
                    checked={showAllColors}
                    onCheckedChange={setShowAllColors}
                  />
                )}
                <PicturePropertiesToolbar
                  className="ml-auto w-auto"
                  variant="compact-inline"
                  distance={properties.distance}
                  clip={properties.clip}
                  onDistanceChange={(distance) => {
                    if (isFill) setFillDistance(distance);
                    else
                      setReplacementOverrides((current) => ({
                        ...current,
                        distance,
                      }));
                  }}
                  onClipChange={
                    isFill
                      ? undefined
                      : (clip) =>
                          setReplacementOverrides((current) => ({
                            ...current,
                            clip,
                          }))
                  }
                />
              </div>
              <div className="max-h-64 overflow-y-auto">
                <PictureTexturePicker
                  embedded
                  compact={isFill || kind === "colors"}
                  maxColumns={showAllColors && kind === "colors" ? 6 : 4}
                  items={pickerItems}
                  maxSpriteDimension={Math.max(
                    1,
                    ...sprites.map((sprite) =>
                      Math.max(sprite.width ?? 0, sprite.height ?? 0),
                    ),
                  )}
                />
                {pickerItems.length === 0 && (
                  <p className="text-sm text-secondary">
                    No assets available in this LGR.
                  </p>
                )}
              </div>
            </>
          )}
          {isFill && regions.length > 0 && (
            <FillAreaPreview regions={regions} />
          )}
          {(error ||
            (isFill &&
              (!regions.length
                ? "The selection does not enclose a fill area."
                : fillPreview?.error))) && (
            <p role="alert" className="text-sm">
              {error ||
                (!regions.length
                  ? "The selection does not enclose a fill area."
                  : fillPreview?.error)}
            </p>
          )}
        </DialogBody>
        <DialogFooter>
          <Button
            variant="accent"
            disabled={
              busy ||
              (isFill
                ? !fillPreview?.pictures.length || !!fillPreview.error
                : count === 0 || (needsPicture && !picture))
            }
            onClick={() => void replace()}
          >
            {busy && kind === "copied" ? "Reading clipboard…" : title}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** A small geometry preview remains visible even if the dialog covers the canvas. */
function FillAreaPreview({ regions }: { regions: SelectionFillRegion[] }) {
  const bounds = getPolygonBounds(
    regions.flatMap(({ source }) => source.vertices),
  );
  const width = bounds.maxX - bounds.minX;
  const height = bounds.maxY - bounds.minY;
  const padding = Math.max(width, height) * 0.08;
  return (
    <svg
      role="img"
      aria-label="Fill areas"
      viewBox={`${bounds.minX - padding} ${bounds.minY - padding} ${width + 2 * padding} ${height + 2 * padding}`}
      className="h-24 w-full rounded-md border border-default text-primary"
    >
      {regions.map((region, index) => {
        const path = region.area
          .flatMap((polygon) =>
            polygon.map(
              (ring) =>
                ring
                  .map(({ x, y }, i) => `${i === 0 ? "M" : "L"}${x} ${y}`)
                  .join(" ") + " Z",
            ),
          )
          .join(" ");
        const outline = region.source.vertices
          .map(({ x, y }) => `${x},${y}`)
          .join(" ");
        return (
          <g key={index}>
            <path
              d={path}
              fill="currentColor"
              fillOpacity={0.18}
              fillRule="evenodd"
            />
            <path
              d={path}
              fill="none"
              stroke="currentColor"
              strokeWidth={1}
              vectorEffect="non-scaling-stroke"
            />
            {region.protectBoundary && (
              <polygon
                points={outline}
                fill="none"
                stroke="currentColor"
                strokeOpacity={0.45}
                strokeDasharray="3 3"
                strokeWidth={1}
                vectorEffect="non-scaling-stroke"
              />
            )}
          </g>
        );
      })}
    </svg>
  );
}
