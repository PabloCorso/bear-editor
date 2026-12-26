import { useCallback, useEffect, useMemo, useState } from "react";
import { XIcon } from "@phosphor-icons/react/dist/ssr";
import { Button, IconButton } from "~/components/ui/button";
import { Popover, PopoverContent } from "~/components/ui/popover";
import {
  SegmentedControl,
  SegmentedControlItem,
} from "~/components/ui/segmented-control";
import {
  useLgrAssets,
  usePictureSprites,
  useTextureSprites,
} from "~/components/use-lgr-assets";
import type { Picture } from "~/editor/elma-types";
import { resolveSelectionFillRegions } from "~/editor/helpers/smart-fill";
import { useEditor } from "~/editor/use-editor-store";
import { failedFill, type FillPreview } from "../tools/artwork-fill-tool";
import { SelectionVisibility } from "../tools/selection-visibility";
import type { SelectTool, SelectToolState } from "../tools/select-tool";
import { ColorPaletteSwitch } from "./color-palette-switch";
import { getColorPalette } from "./color-palette";
import { PicturePropertiesToolbar } from "./picture-properties-toolbar";
import {
  PictureTexturePicker,
  formatSpriteTitle,
  getTextureFillPreviewProps,
} from "./picture-texture-picker";

type FillKind = "textures" | "colors" | "pictures";
type Material = Pick<Picture, "name" | "texture" | "mask">;

export function FillSelectionPopover({
  tool,
  anchor,
  onClose,
}: {
  tool: SelectTool;
  anchor: { getBoundingClientRect: () => DOMRect };
  onClose: () => void;
}) {
  const [kind, setKind] = useState<FillKind>("textures");
  const [selection, setSelection] = useState<string | null>(null);
  const [distance, setDistance] = useState(750);
  const [showAllColors, setShowAllColors] = useState(false);
  const { lgr, isLoaded } = useLgrAssets();
  const textures = useTextureSprites();
  const pictures = usePictureSprites(kind === "pictures");
  const { ordered, baseNames } = useMemo(
    () => getColorPalette(lgr.getColorSprites()),
    // Assets load into the same LGR instance.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [lgr, isLoaded],
  );
  const colors = showAllColors
    ? ordered
    : ordered.filter(
        ({ picture }) =>
          baseNames.has(picture.name) || picture.name === selection,
      );
  const texture =
    textures.find(({ texture }) => texture.texture === selection) ??
    textures[0];
  const color =
    colors.find(({ picture }) => picture.name === selection) ?? colors[0];
  const scenery =
    pictures.find(({ picture }) => picture.name === selection) ?? pictures[0];
  const picture = useMemo<Material | null>(
    () =>
      kind === "textures"
        ? texture
          ? {
              name: "",
              texture: texture.texture.texture,
              mask: texture.texture.mask,
            }
          : null
        : kind === "colors"
          ? color
            ? { name: color.picture.name, texture: "", mask: "" }
            : null
          : scenery
            ? { name: scenery.picture.name, texture: "", mask: "" }
            : null,
    [kind, texture, color, scenery],
  );
  const polygons = useEditor((state) => state.polygons);
  const vertices = useEditor(
    (state) =>
      state.actions.getToolState<SelectToolState>("select")?.selectedVertices,
  );
  const pictureCount = useEditor((state) => state.pictures.length);
  const terrainVisible = useEditor((state) =>
    new SelectionVisibility(state).polygonKindVisible(false),
  );
  const regions = useMemo(() => {
    try {
      return resolveSelectionFillRegions(vertices ?? [], polygons);
    } catch {
      return [];
    }
  }, [vertices, polygons]);
  // Pair each preview with its inputs so a stale worker result is never applied.
  const inputs = useMemo(
    () => ({
      regions,
      kind,
      picture,
      distance,
      lgr,
      isLoaded,
      pictureCount,
      terrainVisible,
    }),
    [
      regions,
      kind,
      picture,
      distance,
      lgr,
      isLoaded,
      pictureCount,
      terrainVisible,
    ],
  );
  const [result, setResult] = useState<{
    inputs: typeof inputs;
    preview: FillPreview;
  } | null>(null);
  const preview = result?.inputs === inputs ? result.preview : null;
  useEffect(() => {
    const controller = new AbortController();
    const finish = (preview: FillPreview) => {
      if (!controller.signal.aborted) setResult({ inputs, preview });
    };
    if (!inputs.isLoaded)
      finish(failedFill("The active LGR is still loading."));
    else if (!inputs.regions.length || !inputs.terrainVisible)
      finish(failedFill("Select a valid ground or sky area."));
    else if (!inputs.picture)
      finish(failedFill("No usable artwork in this LGR."));
    else
      void tool
        .previewSelectedFill(
          inputs.regions,
          inputs.kind,
          inputs.picture,
          inputs.distance,
          controller.signal,
        )
        .then(finish, () => finish(failedFill("Could not fill this area.")));
    return () => controller.abort();
  }, [tool, inputs]);

  useEffect(() => {
    tool.setSelectedFillDraft(
      preview?.pictures.length ? regions : [],
      preview?.pictures,
    );
    return () => tool.setSelectedFillDraft();
  }, [tool, regions, preview]);

  const apply = useCallback(() => {
    if (preview && tool.fillSelectedVertices(kind, preview, polygons, vertices))
      onClose();
  }, [preview, tool, kind, polygons, vertices, onClose]);

  // Canvas navigation can move focus back outside the panel. Keep the
  // fill shortcuts ahead of the editor’s play and selection shortcuts.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        onClose();
      } else if (
        event.key === "Enter" &&
        !event.repeat &&
        !event.ctrlKey &&
        !event.metaKey &&
        !event.altKey &&
        !event.shiftKey &&
        (event.target === document.body ||
          event.target instanceof HTMLCanvasElement)
      ) {
        event.preventDefault();
        event.stopPropagation();
        apply();
      }
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [apply, onClose]);

  const items =
    kind === "textures"
      ? textures.map(({ texture, src, width, height }) => ({
          key: texture.texture,
          label: formatSpriteTitle(texture.texture),
          previewSrc: src,
          ...getTextureFillPreviewProps(width, height),
          width,
          height,
          isSelected: picture?.texture === texture.texture,
          onActivate: () => setSelection(texture.texture),
        }))
      : kind === "pictures"
        ? pictures.map(({ picture: asset, src, width, height }) => ({
            key: asset.name,
            label: formatSpriteTitle(asset.name),
            previewSrc: src,
            width,
            height,
            isSelected: picture?.name === asset.name,
            onActivate: () => setSelection(asset.name),
          }))
        : colors.map(({ picture: asset, rgb, width, height }) => ({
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
            onActivate: () => setSelection(asset.name),
          }));

  return (
    <Popover
      open
      modal={false}
      onOpenChange={(open, details) => {
        if (open) return;
        // Canvas panning must not dismiss the preview.
        if (
          details.reason === "focus-out" ||
          (details.reason === "outside-press" &&
            details.event instanceof MouseEvent &&
            details.event.button !== 0)
        ) {
          details.cancel();
          return;
        }
        onClose();
      }}
    >
      <PopoverContent
        anchor={anchor}
        aria-label="Fill"
        positionMethod="fixed"
        side="right"
        align="start"
        collisionPadding={8}
        initialFocus={false}
        finalFocus={false}
        className="z-50 flex w-80 max-w-[calc(100vw-1rem)] flex-col gap-2 rounded-xl border border-default bg-screen p-3 shadow-sm"
      >
        <div
          className="flex flex-col gap-2"
          onKeyDown={(event) => {
            event.stopPropagation();
            // Enter applies after a material was selected; other focused
            // buttons retain their normal keyboard activation.
            if (
              event.key === "Enter" &&
              event.target instanceof Element &&
              event.target.closest('button[aria-pressed="true"]')
            ) {
              event.preventDefault();
              apply();
            }
          }}
        >
          <div className="flex items-center justify-between">
            <span className="text-sm font-bold">Fill</span>
            <IconButton size="sm" aria-label="Close" onClick={onClose}>
              <XIcon />
            </IconButton>
          </div>
          <div className="flex items-center justify-between gap-2">
            <SegmentedControl<FillKind>
              aria-label="Type"
              value={kind}
              onValueChange={(value) => {
                if (!value || value === kind) return;
                setKind(value);
                setSelection(null);
              }}
            >
              <SegmentedControlItem
                value="textures"
                className="h-7 px-2 text-xs"
              >
                Texture
              </SegmentedControlItem>
              <SegmentedControlItem value="colors" className="h-7 px-2 text-xs">
                Color
              </SegmentedControlItem>
              <SegmentedControlItem
                value="pictures"
                className="h-7 px-2 text-xs"
              >
                Picture
              </SegmentedControlItem>
            </SegmentedControl>
            <PicturePropertiesToolbar
              variant="compact-inline"
              distance={distance}
              onDistanceChange={setDistance}
            />
          </div>
          {kind === "colors" && ordered.length > baseNames.size && (
            <ColorPaletteSwitch
              count={ordered.length}
              checked={showAllColors}
              onCheckedChange={setShowAllColors}
            />
          )}
          <div className="max-h-64 overflow-y-auto">
            <PictureTexturePicker
              embedded
              compact
              maxColumns={showAllColors && kind === "colors" ? 6 : 4}
              items={items}
              maxSpriteDimension={Math.max(
                1,
                ...items.map(({ width, height }) =>
                  Math.max(width ?? 0, height ?? 0),
                ),
              )}
            />
          </div>
          {(!preview || preview.error) && (
            <span role="status" className="text-xs text-secondary">
              {preview?.error ?? "Calculating…"}
            </span>
          )}
          <Button
            variant="accent"
            size="sm"
            className="self-end"
            disabled={!preview?.pictures.length || !!preview.error}
            onClick={apply}
          >
            Apply
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  );
}
