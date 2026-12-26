import { Popover, PopoverContent } from "~/components/ui/popover";
import { Toolbar } from "~/components/ui/toolbar";
import {
  useEditor,
  useEditorActions,
  useEditorToolState,
} from "~/editor/use-editor-store";
import { defaultTools } from "./tools/default-tools";
import { defaultAppleState, type AppleToolState } from "./tools/apple-tools";
import type { PictureToolState } from "./tools/picture-tool";
import type { TextureToolState } from "./tools/texture-tool";
import { PicturePropertiesToolbar } from "./toolbars/picture-properties-toolbar";
import { AppleToolbar } from "./toolbars/apple-tool-control";

export function PlacementPropertiesMenu() {
  const toolId = useEditor((state) => state.activeToolId);
  const isPlayMode = useEditor((state) => state.isPlayMode);
  const toolState = useEditorToolState<
    AppleToolState | PictureToolState | TextureToolState
  >(toolId);
  const { setToolState } = useEditorActions();
  const menu = toolState?.propertiesMenu;

  if (
    isPlayMode ||
    !menu ||
    !toolState ||
    (toolId !== defaultTools.apple.id &&
      toolId !== defaultTools.picture.id &&
      toolId !== defaultTools.texture.id &&
      toolId !== defaultTools.color.id)
  )
    return null;

  const anchor = {
    getBoundingClientRect: () =>
      DOMRect.fromRect({
        x: menu.clientPosition.x,
        y: menu.clientPosition.y,
        width: 0,
        height: 0,
      }),
  };

  if (toolId === defaultTools.apple.id) {
    const appleToolState = toolState as AppleToolState;
    return (
      <Popover
        open
        modal={false}
        onOpenChange={(open) => {
          if (!open) setToolState(toolId, { propertiesMenu: undefined });
        }}
      >
        <PopoverContent
          anchor={anchor}
          positionMethod="fixed"
          side="top"
          align="center"
          initialFocus={false}
          finalFocus={false}
          className="z-50 outline-hidden"
        >
          <AppleToolbar
            role="group"
            tabIndex={-1}
            withShortcuts={false}
            currentAnimation={
              appleToolState.animation ?? defaultAppleState.animation
            }
            currentGravity={appleToolState.gravity ?? defaultAppleState.gravity}
            orientation="horizontal"
            onAnimationChange={(animation) =>
              setToolState(toolId, { animation })
            }
            onGravityChange={(gravity) => setToolState(toolId, { gravity })}
          />
        </PopoverContent>
      </Popover>
    );
  }

  const placementToolState = toolState as PictureToolState | TextureToolState;

  return (
    <Popover
      open
      modal={false}
      onOpenChange={(open) => {
        if (!open) setToolState(toolId, { propertiesMenu: undefined });
      }}
    >
      <PopoverContent
        anchor={anchor}
        positionMethod="fixed"
        side="top"
        align="start"
        initialFocus={false}
        finalFocus={false}
        collisionPadding={8}
        className="z-50 outline-hidden"
      >
        <Toolbar>
          <PicturePropertiesToolbar
            variant="compact-inline"
            density="selection"
            distance={placementToolState.distance}
            clip={
              placementToolState.mode === "fill" ||
              placementToolState.mode === "grass"
                ? undefined
                : placementToolState.clip
            }
            onDistanceChange={(distance) =>
              setToolState(toolId, {
                distance,
                alternateArtwork: placementToolState.alternateArtwork?.map(
                  (choice) => ({ ...choice, distance }),
                ),
              })
            }
            onClipChange={
              placementToolState.mode === "fill" ||
              placementToolState.mode === "grass"
                ? undefined
                : (clip) =>
                    setToolState(toolId, {
                      clip,
                      alternateArtwork:
                        placementToolState.alternateArtwork?.map((choice) => ({
                          ...choice,
                          clip,
                        })),
                    })
            }
          />
        </Toolbar>
      </PopoverContent>
    </Popover>
  );
}
