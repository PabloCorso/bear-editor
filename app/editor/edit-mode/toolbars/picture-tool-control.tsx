import { useEffect, useMemo, useState } from "react";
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

  const selectedPictureName = pictureTool?.name ?? defaultPictureState.name;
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
      if (
        choices.some((picture) => picture.name === pictureTool.name) ||
        (showMissing &&
          missingReferences.some(
            (picture) => picture.name === pictureTool.name,
          ))
      )
        return;
      const next = available[0];
      if (next) setToolState<PictureToolState>(defaultTools.picture.id, next);
      else if (pictureTool.name)
        setToolState<PictureToolState>(defaultTools.picture.id, { name: "" });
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
  const selectedDistance =
    pictureTool?.distance ?? defaultPictureState.distance;
  const selectedClip = pictureTool?.clip ?? defaultPictureState.clip;

  function updatePicture(
    next: Pick<PictureToolState, "name" | "distance" | "clip">,
  ) {
    setPictureSettings((previous) => ({
      ...previous,
      [selectedPictureName]: { distance: selectedDistance, clip: selectedClip },
      [next.name]: { distance: next.distance, clip: next.clip },
    }));
    setToolState<PictureToolState>(defaultTools.picture.id, next);
  }

  const pickerItems = pictureSprites.map(({ picture, ...sprite }) => {
    const isSelected = picture.name === selectedPictureName;
    const { distance, clip } = isSelected
      ? { distance: selectedDistance, clip: selectedClip }
      : (pictureSettings[picture.name] ?? picture);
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
        maxSpriteDimension={maxPictureSpriteDimension}
      />
    </ToolControlMenu>
  );
}
