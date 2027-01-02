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
import {
  useEditorActions,
  useEditor,
  useEditorToolState,
  useEditorActiveTool,
} from "~/editor/use-editor-store";
import { isColorSpriteName } from "~/components/standard-sprites";
import { MissingAssetsSwitch } from "./missing-assets-switch";
import { PictureIcon } from "~/components/sprite-icon";
import {
  ToolControlButton,
  ToolControlMenu,
  type ToolControlButtonProps,
} from "./tool";
import { defaultTools } from "~/editor/edit-mode/tools/default-tools";
import {
  useLgrAssets,
  useLgrToolIcons,
  usePictureSprites,
} from "~/components/use-lgr-assets";
import {
  defaultPictureState,
  type PictureToolState,
} from "~/editor/edit-mode/tools/picture-tool";
import {
  formatSpriteTitle,
  PictureTexturePicker,
} from "./picture-texture-picker";

export function PictureToolControl(props: ToolControlButtonProps) {
  const pictureTool = useEditorToolState<PictureToolState>(
    defaultTools.picture.id,
  );
  const { setToolState, activateTool } = useEditorActions();
  const activeTool = useEditorActiveTool();
  const isActive = activeTool?.meta.id === defaultTools.picture.id;
  const pictures = useEditor((state) => state.pictures);
  const lgrAssets = useLgrAssets();
  const icons = useLgrToolIcons();
  const [pictureSettings, setPictureSettings] = useState<
    Record<string, Pick<PictureToolState, "distance" | "clip">>
  >({});

  const [showMissing, setShowMissing] = useState(false);
  const { lgr, isLoaded } = lgrAssets;
  const menuOpen = useEditor(
    (state) => state.openToolMenuId === defaultTools.picture.id,
  );
  const { available, all } = useMemo(
    () => ({
      available: isLoaded ? lgr.getPictures() : [],
      all: isLoaded ? lgr.getPictures(true) : [],
    }),
    [lgr, isLoaded],
  );
  const missingReferences = useMemo(
    () =>
      isLoaded && (menuOpen || showMissing)
        ? pictures.filter(
            (picture) =>
              picture.name &&
              !isColorSpriteName(picture.name) &&
              !lgr.getSpritePixels(picture.name),
          )
        : [],
    [isLoaded, menuOpen, showMissing, pictures, lgr],
  );
  const hasMissing =
    all.length > available.length || missingReferences.length > 0;
  useEffect(
    function synchronizePictureSelection() {
      if (!isLoaded || !pictureTool) return;
      const choices = showMissing ? all : available;
      const allowed = (name: string | undefined) =>
        choices.some((picture) => picture.name === name) ||
        (showMissing &&
          missingReferences.some((picture) => picture.name === name));
      if (allowed(pictureTool.name)) {
        const patch = pruneArtworkAlternates(pictureTool, ({ name }) =>
          allowed(name),
        );
        if (patch)
          setToolState<PictureToolState>(defaultTools.picture.id, patch);
        return;
      }
      const next = available[0];
      if (next)
        setToolState<PictureToolState>(defaultTools.picture.id, {
          ...next,
          alternateArtwork: undefined,
        });
      else if (pictureTool.name)
        setToolState<PictureToolState>(defaultTools.picture.id, {
          name: "",
          alternateArtwork: undefined,
        });
    },
    [
      isLoaded,
      pictureTool,
      showMissing,
      all,
      available,
      missingReferences,
      setToolState,
    ],
  );
  const pictureSprites = [
    ...usePictureSprites(menuOpen, showMissing && hasMissing),
  ];
  for (const picture of menuOpen && showMissing ? missingReferences : []) {
    if (
      !picture.name ||
      isColorSpriteName(picture.name) ||
      pictureSprites.some((s) => s.picture.name === picture.name)
    )
      continue;
    pictureSprites.push({
      picture: {
        name: picture.name,
        distance: picture.distance,
        clip: picture.clip,
      },
      src: undefined,
      width: 0,
      height: 0,
    });
  }
  const maxPictureSpriteDimension = Math.max(
    ...pictureSprites.map(({ width = 0, height = 0 }) =>
      Math.max(width, height),
    ),
    1,
  );
  const selection = getArtworkChoices(pictureTool ?? defaultPictureState);
  const selectedKeys = selection.map(({ name }) => name).filter(Boolean);

  function selectPictures(keys: string[]) {
    const choices = keys.flatMap((key) => {
      const existing = selection.find(({ name }) => name === key);
      const sprite = pictureSprites.find(({ picture }) => picture.name === key);
      const choice =
        existing ?? (sprite && { ...sprite.picture, ...pictureSettings[key] });
      return choice
        ? [{ name: key, distance: choice.distance, clip: choice.clip }]
        : [];
    });
    const patch = artworkSelectionPatch(choices);
    if (!patch) return;
    setPictureSettings((previous) => ({
      ...previous,
      ...artworkSettingsByKey(selection, ({ name }) => name),
    }));
    setToolState<PictureToolState>(defaultTools.picture.id, patch);
  }

  function updatePicture(
    next: Pick<PictureToolState, "name" | "distance" | "clip">,
  ) {
    setPictureSettings((previous) => ({
      ...previous,
      ...artworkSettingsByKey(selection, ({ name }) => name),
      [next.name]: { distance: next.distance, clip: next.clip },
    }));
    if (pictureTool && selectedKeys.includes(next.name)) {
      const { distance, clip } = next;
      setToolState<PictureToolState>(
        defaultTools.picture.id,
        artworkPropertiesPatch(
          pictureTool,
          { distance, clip },
          ({ name }) => name === next.name,
        ),
      );
    } else {
      setToolState<PictureToolState>(
        defaultTools.picture.id,
        artworkSelectionPatch([next])!,
      );
    }
  }

  function resetPlacementSettings() {
    setPictureSettings({});
    if (!pictureTool) return;
    setToolState<PictureToolState>(
      defaultTools.picture.id,
      artworkPropertiesPatch(pictureTool, ({ name }) => {
        const defaults = all.find((picture) => picture.name === name);
        return defaults
          ? { distance: defaults.distance, clip: defaults.clip }
          : {};
      }),
    );
  }

  const pickerItems = pictureSprites.map(({ picture, ...sprite }) => {
    const selected = selection.find(({ name }) => name === picture.name);
    const isSelected = !!selected;
    const { distance, clip } =
      selected ?? pictureSettings[picture.name] ?? picture;
    const pictureLabel = formatSpriteTitle(picture.name);
    const activatePicture = () => {
      updatePicture({ name: picture.name, distance, clip });
    };

    return {
      key: picture.name,
      label: pictureLabel,
      title: picture.name,
      previewSrc: sprite.src,
      width: sprite.width,
      height: sprite.height,
      distance,
      clip,
      isSelected,
      onActivate: activatePicture,
      onDistanceChange: (distance: number) => {
        updatePicture({ name: picture.name, distance, clip });
      },
      onClipChange: (clip: PictureToolState["clip"]) => {
        updatePicture({ name: picture.name, distance, clip });
      },
    };
  });

  return (
    <ToolControlMenu
      id={defaultTools.picture.id}
      button={
        <ToolControlButton
          isLoading={!lgrAssets.isLoaded}
          {...defaultTools.picture}
          {...props}
          id={undefined}
          isActive={isActive}
          onClick={() => {
            if (!isActive) activateTool(defaultTools.picture.id);
          }}
        >
          <PictureIcon src={icons.picture} />
        </ToolControlButton>
      }
    >
      <PictureTexturePicker
        selectionScope={pictureTool?.mode ?? "stamp"}
        onReset={resetPlacementSettings}
        header={
          <>
            <ArtworkModeButtons toolId={defaultTools.picture.id} />
            {hasMissing && (
              <MissingAssetsSwitch
                checked={showMissing}
                onCheckedChange={setShowMissing}
              />
            )}
          </>
        }
        items={pickerItems}
        selectedKeys={
          isArtworkStrokeMode(pictureTool?.mode) ? selectedKeys : undefined
        }
        onSelectionChange={
          isArtworkStrokeMode(pictureTool?.mode) ? selectPictures : undefined
        }
        maxSpriteDimension={maxPictureSpriteDimension}
      />
    </ToolControlMenu>
  );
}
