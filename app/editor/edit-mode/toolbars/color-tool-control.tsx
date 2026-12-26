import { getArtworkChoices } from "../tools/artwork-placement-tool";
import { ArtworkModeButtons } from "./artwork-mode-buttons";
import { Clip } from "~/editor/elma-types";
import { PicturePropertiesToolbar } from "./picture-properties-toolbar";
import { PaletteIcon } from "@phosphor-icons/react/dist/ssr";
import type { IconProps } from "@phosphor-icons/react";
import { useEffect, useMemo, useState } from "react";
import type { LgrAssets } from "~/components/lgr-assets";
import { useLgrAssets } from "~/components/use-lgr-assets";
import { ColorPaletteSwitch } from "./color-palette-switch";
import {
  useEditor,
  useEditorActions,
  useEditorToolState,
  useEditorActiveTool,
} from "~/editor/use-editor-store";
import { defaultTools } from "../tools/default-tools";
import type { ColorToolState } from "../tools/color-tool";
import { getColorPalette } from "./color-palette";
import { PictureTexturePicker } from "./picture-texture-picker";
import {
  ToolControlButton,
  ToolControlMenu,
  type ToolControlButtonProps,
} from "./tool";

type ColorSprite = ReturnType<LgrAssets["getColorSprites"]>[number];

export function ColorToolIcon(props: IconProps) {
  return <PaletteIcon {...props} />;
}

export function ColorToolControl(props: ToolControlButtonProps) {
  const { lgr, isLoaded } = useLgrAssets();
  const colors = useMemo(
    () => lgr.getColorSprites(),
    // The shared initial loader fills in place before isLoaded changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [lgr, isLoaded],
  );
  return (
    <ColorListControl
      key={lgr.name.toLowerCase()}
      colors={colors}
      lgr={lgr}
      isLoaded={isLoaded}
      {...props}
    />
  );
}

function ColorListControl({
  colors,
  lgr,
  isLoaded,
  ...props
}: ToolControlButtonProps & {
  colors: ColorSprite[];
  lgr: LgrAssets;
  isLoaded: boolean;
}) {
  const [showAll, setShowAll] = useState(false);
  const { ordered, baseNames } = useMemo(
    () => getColorPalette(colors),
    [colors],
  );
  const state = useEditorToolState<ColorToolState>(defaultTools.color.id);
  const isGrass = state?.mode === "grass";
  const isFill = state?.mode === "fill" || isGrass;
  const activeTool = useEditorActiveTool();
  const isActive = activeTool?.meta.id === defaultTools.color.id;
  const { setToolState, activateTool, setToolMenuOpen } = useEditorActions();
  const selectedName = state?.name;
  const selectedColor =
    colors.find(({ picture }) => picture.name === selectedName) ??
    ordered.find(({ picture }) => baseNames.has(picture.name));
  const selectedKeys = state
    ? getArtworkChoices(state)
        .map(({ name }) => name)
        .filter(Boolean)
    : selectedColor
      ? [selectedColor.picture.name]
      : [];
  const visibleColors = showAll
    ? ordered
    : ordered.filter(
        ({ picture }) =>
          baseNames.has(picture.name) || selectedKeys.includes(picture.name),
      );

  const distance = state?.distance ?? selectedColor?.picture.distance ?? 0;
  const clip = state?.clip ?? selectedColor?.picture.clip ?? Clip.Unclipped;

  // Keep the placement choice aligned with the colors available in the loaded LGR,
  // including when the tool is activated by keyboard without opening its picker.
  useEffect(
    function synchronizeColorSelection() {
      if (!isLoaded) return;
      const alternates = state?.alternateArtwork?.filter(({ name }) =>
        colors.some(({ picture }) => picture.name === name),
      );
      if (alternates?.length !== state?.alternateArtwork?.length)
        setToolState<ColorToolState>(defaultTools.color.id, {
          alternateArtwork: alternates,
          stampIndex: 0,
        });
      if (!selectedColor) {
        if (state?.name) {
          setToolState<ColorToolState>(defaultTools.color.id, {
            name: "",
            alternateArtwork: undefined,
            stampIndex: 0,
            propertiesMenu: undefined,
          });
        }
        return;
      }
      if (state?.name === selectedColor.picture.name) return;
      setToolState<ColorToolState>(defaultTools.color.id, {
        name: selectedColor.picture.name,
        alternateArtwork: undefined,
        stampIndex: 0,
        distance,
        clip,
      });
    },
    [
      isLoaded,
      colors,
      selectedColor,
      state?.name,
      state?.alternateArtwork,
      distance,
      clip,
      setToolState,
    ],
  );

  function updateColor(patch: Partial<ColorToolState>) {
    setToolState<ColorToolState>(defaultTools.color.id, patch);
  }

  function activate(color: ColorSprite) {
    updateColor({
      name: color.picture.name,
      distance,
      clip,
      alternateArtwork: undefined,
      stampIndex: 0,
    });
  }

  function selectColors(keys: string[]) {
    const [name, ...rest] = keys;
    if (!name) return;
    updateColor({
      name,
      distance,
      clip,
      alternateArtwork: rest.map((name) => ({ name, distance, clip })),
      stampIndex: 0,
    });
  }

  function updateColorProperties(
    patch: Pick<Partial<ColorToolState>, "distance" | "clip">,
  ) {
    updateColor({
      ...patch,
      alternateArtwork: state?.alternateArtwork?.map((choice) => ({
        ...choice,
        ...patch,
      })),
    });
  }

  const menuOpen = useEditor(
    (state) => state.openToolMenuId === defaultTools.color.id,
  );
  const items = (menuOpen ? visibleColors : []).map((color) => {
    const { picture } = color;
    return {
      key: picture.name,
      label: picture.name,
      title: `${picture.name} · #${color.rgb
        .map((channel) => channel.toString(16).padStart(2, "0"))
        .join("")
        .toUpperCase()}`,
      previewSrc: lgr.getSpritePreview(picture.name),
      width: color.width,
      height: color.height,
      isSelected: isFill
        ? selectedName === picture.name
        : selectedKeys.includes(picture.name),
      onActivate: () => activate(color),
    };
  });

  return (
    <ToolControlMenu
      id={defaultTools.color.id}
      button={
        <ToolControlButton
          {...defaultTools.color}
          {...props}
          id={undefined}
          isActive={isActive}
          isLoading={!isLoaded}
          onClick={() => {
            if (!isActive) {
              if (selectedColor) {
                setToolState<ColorToolState>(defaultTools.color.id, {
                  name: selectedColor.picture.name,
                  distance,
                  clip,
                });
              } else {
                setToolState<ColorToolState>(defaultTools.color.id, {
                  name: "",
                });
              }
              activateTool(defaultTools.color.id);
              setToolMenuOpen(true, defaultTools.color.id);
            }
          }}
        >
          <ColorToolIcon />
        </ToolControlButton>
      }
    >
      <div className="flex max-h-full min-h-0 flex-col gap-1">
        {colors.length ? (
          <PictureTexturePicker
            items={items}
            selectedKeys={isFill ? undefined : selectedKeys}
            onSelectionChange={isFill ? undefined : selectColors}
            maxSpriteDimension={201}
            compact
            maxColumns={showAll ? 6 : 4}
            placementSettings={
              <PicturePropertiesToolbar
                className="w-auto"
                variant="compact-inline"
                distance={distance}
                clip={isFill ? undefined : clip}
                onDistanceChange={(distance) =>
                  updateColorProperties({ distance })
                }
                onClipChange={
                  isFill ? undefined : (clip) => updateColorProperties({ clip })
                }
              />
            }
            header={
              <>
                <ArtworkModeButtons toolId={defaultTools.color.id} />
                {colors.length > baseNames.size && (
                  <ColorPaletteSwitch
                    count={colors.length}
                    checked={showAll}
                    onCheckedChange={setShowAll}
                  />
                )}
              </>
            }
          />
        ) : (
          <p className="rounded-xl border border-default bg-screen/90 p-2 text-xs text-secondary">
            No color pictures in this LGR.
          </p>
        )}
      </div>
    </ToolControlMenu>
  );
}
