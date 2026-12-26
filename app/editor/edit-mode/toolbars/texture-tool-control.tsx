import { useEffect, useMemo, useState } from "react";
import { getArtworkChoices } from "../tools/artwork-placement-tool";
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
import { Mask } from "~/editor/elma-types";
import {
  defaultTextureState,
  type TextureToolState,
} from "~/editor/edit-mode/tools/texture-tool";
import {
  formatMaskTitle,
  formatSpriteTitle,
  getTextureFillPreviewProps,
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
      const alternates = textureTool.alternateArtwork?.filter(
        ({ texture, mask }) =>
          visibleTextures.some((item) => item.texture === texture) &&
          !!mask &&
          visibleMasks.includes(mask),
      );
      if (alternates?.length !== textureTool.alternateArtwork?.length)
        setToolState<TextureToolState>(defaultTools.texture.id, {
          alternateArtwork: alternates,
          stampIndex: 0,
        });
      if (
        visibleTextures.some((item) => item.texture === textureTool.texture) &&
        visibleMasks.includes(textureTool.mask)
      )
        return;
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
          stampIndex: 0,
          ...(texture
            ? { distance: textureTool.distance, clip: textureTool.clip }
            : {}),
        });
      } else if (textureTool.texture) {
        setToolState<TextureToolState>(defaultTools.texture.id, {
          texture: "",
          alternateArtwork: undefined,
          stampIndex: 0,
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
  const selectedClip = textureTool?.clip ?? defaultTextureState.clip;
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
    const [primary, ...alternateArtwork] = choices;
    if (!primary) return;
    setRowSettings((previous) => ({
      ...previous,
      ...Object.fromEntries(
        selection.map(({ texture, distance, clip }) => [
          texture,
          { distance, clip },
        ]),
      ),
    }));
    setToolState<TextureToolState>(defaultTools.texture.id, {
      ...primary,
      alternateArtwork,
      stampIndex: 0,
    });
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
      [selectedTexture]: { distance: selectedDistance, clip: selectedClip },
      [texture.texture]: settings,
    }));
    if (
      !isFill &&
      Object.keys(patch).length &&
      selection.some((choice) => choice.texture === texture.texture)
    ) {
      setToolState<TextureToolState>(defaultTools.texture.id, {
        ...(texture.texture === selectedTexture ? settings : {}),
        alternateArtwork: textureTool?.alternateArtwork?.map((choice) =>
          choice.texture === texture.texture
            ? { ...choice, ...settings }
            : choice,
        ),
      });
    } else {
      setToolState<TextureToolState>(defaultTools.texture.id, {
        texture: texture.texture,
        mask,
        ...settings,
        alternateArtwork: undefined,
        stampIndex: 0,
      });
    }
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
        header={
          <>
            <ArtworkModeButtons toolId={defaultTools.texture.id} />
            {!isFill && hasMissing && (
              <MissingAssetsSwitch
                checked={showMissing}
                onCheckedChange={setShowMissing}
              />
            )}
          </>
        }
        maxColumns={4}
        compact={isFill}
        placementSettings={
          isFill ? (
            <PicturePropertiesToolbar
              variant="compact-inline"
              distance={selectedDistance}
              onDistanceChange={(distance) =>
                setToolState<TextureToolState>(defaultTools.texture.id, {
                  distance,
                })
              }
            />
          ) : undefined
        }
        rowHeaders={isFill ? undefined : rowHeaders}
        items={isFill ? fillItems : pickerItems}
        selectedKeys={isFill ? undefined : selectedKeys}
        onSelectionChange={isFill ? undefined : selectTextures}
        maxSpriteDimension={maxTextureSpriteDimension}
      />
    </ToolControlMenu>
  );
}

function getTexturePreviewClassName(mask: string) {
  return mask === Mask.Litt ? "h-3 w-3" : "h-full w-full";
}
