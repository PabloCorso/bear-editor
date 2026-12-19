import { ArtworkModeButtons } from "./artwork-mode-buttons";
import { useState } from "react";
import { PicturePropertiesToolbar } from "./picture-properties-toolbar";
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
  const isFill = textureTool?.mode === "fill";
  const textureSprites = useTextureMaskSprites(menuOpen && !isFill);
  const { lgr, isLoaded } = useLgrAssets();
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
  const textureSrc = isLoaded
    ? (lgr.getMaskedTexturePreview(
        defaultTextureState.texture,
        defaultTextureState.mask,
      ) ?? lgr.getSpritePreview(defaultTextureState.texture))
    : undefined;
  const selectedDistance =
    textureTool?.distance ?? defaultTextureState.distance;
  const selectedClip = textureTool?.clip ?? defaultTextureState.clip;
  const rowHeaders: Record<string, React.ReactNode> = {};
  const groupedTextures = new Set<string>();
  const settingsFor = (texture: (typeof textureSprites)[number]["texture"]) =>
    texture.texture === selectedTexture
      ? { distance: selectedDistance, clip: selectedClip }
      : (rowSettings[texture.texture] ?? {
          distance: texture.distance,
          clip: texture.clip,
        });

  function activate(
    texture: (typeof textureSprites)[number]["texture"],
    mask: string,
    patch: Partial<Pick<TextureToolState, "distance" | "clip">> = {},
  ) {
    const settings = { ...settingsFor(texture), ...patch };
    setRowSettings((previous) => ({
      ...previous,
      [selectedTexture]: { distance: selectedDistance, clip: selectedClip },
      [texture.texture]: settings,
    }));
    setToolState<TextureToolState>(defaultTools.texture.id, {
      texture: texture.texture,
      mask,
      ...settings,
    });
  }

  const pickerItems = textureSprites.map(
    ({ texture, mask: textureMask, ...sprite }) => {
      const isSelected =
        texture.texture === selectedTexture && textureMask === selectedMask;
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
      // Tile at a shared scale rather than stretching each texture to fit.
      previewClassName: "aspect-square w-16 max-w-full bg-repeat",
      previewStyle: {
        backgroundSize: sprite
          ? `${sprite.width / 2}px ${sprite.height / 2}px`
          : undefined,
      },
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
          isLoading={!textureSrc}
          {...defaultTools.texture}
          {...props}
          id={undefined}
          isActive={isActive}
          onClick={() => {
            if (!isActive) activateTool(defaultTools.texture.id);
          }}
        >
          <PictureIcon src={textureSrc} />
        </ToolControlButton>
      }
    >
      <PictureTexturePicker
        header={<ArtworkModeButtons toolId={defaultTools.texture.id} />}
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
        maxSpriteDimension={maxTextureSpriteDimension}
      />
    </ToolControlMenu>
  );
}

function getTexturePreviewClassName(mask: string) {
  return mask === Mask.Litt ? "h-3 w-3" : "h-full w-full";
}
