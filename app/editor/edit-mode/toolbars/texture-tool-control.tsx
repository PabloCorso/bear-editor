import { useEffect, useMemo, useState } from "react";
import {
  artworkPropertiesPatch,
  artworkSelectionPatch,
  artworkSettingsByKey,
  getArtworkChoices,
  isArtworkStrokeMode,
  pruneArtworkAlternates,
} from "../tools/artwork-placement-tool";
import { ArtworkModeButtons } from "./artwork-mode-buttons";
import { PicturePropertiesToolbar } from "./picture-properties-toolbar";
import { MissingAssetsSwitch } from "./missing-assets-switch";
import { PictureIcon } from "~/components/sprite-icon";
import {
  useEditor,
  useEditorActions,
  useEditorToolState,
} from "~/editor/use-editor-store";
import {
  ToolControlButton,
  ToolControlMenu,
  type ToolControlButtonProps,
} from "./tool";
import { defaultTools } from "~/editor/edit-mode/tools/default-tools";
import {
  useLgrAssets,
  useLgrToolIcons,
  useTextureMaskSprites,
} from "~/components/use-lgr-assets";
import { useEditorActiveTool } from "~/editor/use-editor-store";
import { standardSprites } from "~/components/standard-sprites";
import {
  defaultTextureState,
  type TextureToolState,
} from "~/editor/edit-mode/tools/texture-tool";
import {
  formatMaskTitle,
  formatSpriteTitle,
  getTextureFillPreviewProps,
  getTexturePreviewClassName,
  PictureTexturePicker,
} from "./picture-texture-picker";

export function TextureToolControl(props: ToolControlButtonProps) {
  const textureTool = useEditorToolState<TextureToolState>(
    defaultTools.texture.id,
  );
  const { setToolState, activateTool } = useEditorActions();
  const activeTool = useEditorActiveTool();
  const isActive = activeTool?.meta.id === defaultTools.texture.id;
  const menuOpen = useEditor(
    (state) => state.openToolMenuId === defaultTools.texture.id,
  );
  const isGrass = textureTool?.mode === "grass";
  const isFill = textureTool?.mode === "fill" || isGrass;
  const { lgr, isLoaded } = useLgrAssets();
  const icons = useLgrToolIcons();
  const [showMissing, setShowMissing] = useState(false);
  const { textures, masks, allTextures, allMasks } = useMemo(
    () => ({
      textures: isLoaded ? lgr.getTextures() : [],
      masks: isLoaded ? lgr.getTextureMasks() : [],
      allTextures: isLoaded ? lgr.getTextures(true, true) : [],
      allMasks: isLoaded ? lgr.getTextureMasks(true) : [],
    }),
    [lgr, isLoaded],
  );
  const hasMissing =
    allTextures.length > textures.length || allMasks.length > masks.length;
  const textureSprites = useTextureMaskSprites(
    menuOpen && !isFill,
    showMissing && hasMissing,
  );
  useEffect(
    function synchronizeTextureSelection() {
      if (!isLoaded || !textureTool) return;
      const visibleTextures = showMissing && !isFill ? allTextures : textures;
      const visibleMasks = showMissing && !isFill ? allMasks : masks;
      const allowed = ({
        texture,
        mask,
      }: {
        texture?: string;
        mask?: string;
      }) =>
        visibleTextures.some((item) => item.texture === texture) &&
        !!mask &&
        visibleMasks.includes(mask);
      if (allowed(textureTool)) {
        const patch = pruneArtworkAlternates(textureTool, allowed);
        if (patch)
          setToolState<TextureToolState>(defaultTools.texture.id, patch);
        return;
      }
      const texture = textures.find(
        (item) => item.texture === textureTool.texture,
      );
      const mask = masks.includes(textureTool.mask)
        ? textureTool.mask
        : masks[0];
      const next = texture ?? textures[0];
      if (next && mask) {
        setToolState<TextureToolState>(defaultTools.texture.id, {
          ...next,
          mask,
          alternateArtwork: undefined,
          ...(texture
            ? { distance: textureTool.distance, clip: textureTool.clip }
            : {}),
        });
      } else if (textureTool.texture) {
        setToolState<TextureToolState>(defaultTools.texture.id, {
          texture: "",
          alternateArtwork: undefined,
        });
      }
    },
    [
      isLoaded,
      textureTool,
      showMissing,
      isFill,
      textures,
      masks,
      allTextures,
      allMasks,
      setToolState,
    ],
  );
  const [rowSettings, setRowSettings] = useState<
    Record<string, Pick<TextureToolState, "distance" | "clip">>
  >({});
  const maxTextureSpriteDimension = Math.max(
    ...textureSprites.map(({ width = 0, height = 0 }) =>
      Math.max(width, height),
    ),
    1,
  );
  const selectedTexture = textureTool?.texture ?? defaultTextureState.texture;
  const selectedMask = textureTool?.mask ?? standardSprites.textureMasks[0];
  const selectedDistance =
    textureTool?.distance ?? defaultTextureState.distance;
  const selection = getArtworkChoices(textureTool ?? defaultTextureState);
  const keyFor = (texture: string, mask: string) => `${mask}-${texture}`;
  const selectedKeys = selection
    .filter(({ texture, mask }) => !!texture && !!mask)
    .map(({ texture, mask }) => keyFor(texture, mask));
  const rowHeaders: Record<string, React.ReactNode> = {};
  const groupedTextures = new Set<string>();
  const settingsFor = (texture: (typeof textureSprites)[number]["texture"]) =>
    selection.find((choice) => choice.texture === texture.texture) ??
    rowSettings[texture.texture] ?? {
      distance: texture.distance,
      clip: texture.clip,
    };

  function selectTextures(keys: string[]) {
    const choices = keys.flatMap((key) => {
      const existing = selection.find(
        ({ texture, mask }) => keyFor(texture, mask) === key,
      );
      const sprite = textureSprites.find(
        ({ texture, mask }) => keyFor(texture.texture, mask) === key,
      );
      if (existing) {
        const { texture, mask, distance, clip } = existing;
        return [{ texture, mask, distance, clip }];
      }
      if (!sprite) return [];
      const { distance, clip } = settingsFor(sprite.texture);
      return [
        { texture: sprite.texture.texture, mask: sprite.mask, distance, clip },
      ];
    });
    const patch = artworkSelectionPatch(choices);
    if (!patch) return;
    setRowSettings((previous) => ({
      ...previous,
      ...artworkSettingsByKey(selection, ({ texture }) => texture),
    }));
    setToolState<TextureToolState>(defaultTools.texture.id, patch);
  }

  function activate(
    texture: (typeof textureSprites)[number]["texture"],
    mask: string,
    patch: Partial<Pick<TextureToolState, "distance" | "clip">> = {},
  ) {
    const { distance, clip } = { ...settingsFor(texture), ...patch };
    const settings = { distance, clip };
    setRowSettings((previous) => ({
      ...previous,
      ...artworkSettingsByKey(selection, ({ texture }) => texture),
      [texture.texture]: settings,
    }));
    if (
      textureTool &&
      Object.keys(patch).length &&
      selection.some((choice) => choice.texture === texture.texture)
    ) {
      setToolState<TextureToolState>(
        defaultTools.texture.id,
        artworkPropertiesPatch(
          textureTool,
          settings,
          (choice) => choice.texture === texture.texture,
        ),
      );
    } else {
      setToolState<TextureToolState>(
        defaultTools.texture.id,
        artworkSelectionPatch([
          { texture: texture.texture, mask, ...settings },
        ])!,
      );
    }
  }

  function resetPlacementSettings() {
    setRowSettings({});
    if (!textureTool) return;
    setToolState<TextureToolState>(
      defaultTools.texture.id,
      artworkPropertiesPatch(textureTool, ({ texture }) => {
        const defaults = allTextures.find((item) => item.texture === texture);
        return defaults
          ? { distance: defaults.distance, clip: defaults.clip }
          : {};
      }),
    );
  }

  const pickerItems = textureSprites.map(
    ({ texture, mask: textureMask, ...sprite }) => {
      const isSelected = selectedKeys.includes(
        keyFor(texture.texture, textureMask),
      );
      const textureLabel = formatSpriteTitle(texture.texture);
      const activateTexture = () => activate(texture, textureMask);
      if (!groupedTextures.has(texture.texture)) {
        groupedTextures.add(texture.texture);
        const settings = settingsFor(texture);
        // A custom LGR may not provide every mask for every texture.
        const rowMask = textureSprites.some(
          (sprite) =>
            sprite.texture.texture === texture.texture &&
            sprite.mask === selectedMask,
        )
          ? selectedMask
          : textureMask;
        rowHeaders[`${textureMask}-${texture.texture}`] = (
          <>
            <span className="mr-auto text-xs font-medium text-primary">
              {textureLabel}
            </span>
            <PicturePropertiesToolbar
              className="ml-auto w-auto"
              variant="compact-inline"
              distance={settings.distance}
              clip={settings.clip}
              onDistanceChange={(distance) =>
                activate(texture, rowMask, { distance })
              }
              onClipChange={(clip) => activate(texture, rowMask, { clip })}
            />
          </>
        );
      }

      return {
        key: `${textureMask}-${texture.texture}`,
        label: formatMaskTitle(textureMask),
        title: `${texture.texture === "qgrass" ? textureLabel : texture.texture} ${textureMask}`,
        previewSrc: sprite.maskedSrc ?? sprite.src,
        previewClassName: getTexturePreviewClassName(textureMask),
        width: sprite.width,
        height: sprite.height,
        isSelected,
        onActivate: activateTexture,
      };
    },
  );

  const fillItems = (menuOpen && isFill ? lgr.getTextureSprites() : []).map(
    ({ texture, src, sprite }) => ({
      key: texture.texture,
      label: formatSpriteTitle(texture.texture),
      previewSrc: src,
      ...getTextureFillPreviewProps(sprite?.width, sprite?.height),
      width: sprite?.width,
      height: sprite?.height,
      isSelected: texture.texture === selectedTexture,
      onActivate: () =>
        activate(
          texture,
          texture.texture === selectedTexture
            ? selectedMask
            : texture.mask || standardSprites.textureMasks[0],
        ),
    }),
  );

  return (
    <ToolControlMenu
      id={defaultTools.texture.id}
      button={
        <ToolControlButton
          isLoading={!isLoaded}
          {...defaultTools.texture}
          {...props}
          id={undefined}
          isActive={isActive}
          onClick={() => {
            if (!isActive) activateTool(defaultTools.texture.id);
          }}
        >
          <PictureIcon src={icons.texture} />
        </ToolControlButton>
      }
    >
      <PictureTexturePicker
        selectionScope={textureTool?.mode ?? "stamp"}
        onReset={resetPlacementSettings}
        header={
          <>
            <ArtworkModeButtons toolId={defaultTools.texture.id} />
            {!isFill && hasMissing && (
              <MissingAssetsSwitch
                checked={showMissing}
                onCheckedChange={setShowMissing}
              />
            )}
            {isFill && (
              <PicturePropertiesToolbar
                className="ml-auto"
                variant="compact-inline"
                distance={selectedDistance}
                onDistanceChange={(distance) =>
                  setToolState<TextureToolState>(defaultTools.texture.id, {
                    distance,
                  })
                }
              />
            )}
          </>
        }
        maxColumns={4}
        compact={isFill}
        rowHeaders={isFill ? undefined : rowHeaders}
        items={isFill ? fillItems : pickerItems}
        selectedKeys={
          isArtworkStrokeMode(textureTool?.mode) ? selectedKeys : undefined
        }
        onSelectionChange={
          isArtworkStrokeMode(textureTool?.mode) ? selectTextures : undefined
        }
        maxSpriteDimension={maxTextureSpriteDimension}
      />
    </ToolControlMenu>
  );
}
