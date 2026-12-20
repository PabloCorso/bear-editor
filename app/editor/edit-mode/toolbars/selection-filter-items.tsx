import { CheckIcon, MinusIcon } from "@phosphor-icons/react/dist/ssr";
import { cn } from "~/utils/misc";
import { colors } from "~/editor/constants";
import { Mask } from "~/editor/elma-types";
import { PictureIcon, SpriteIcon } from "~/components/sprite-icon";
import {
  useAppleSprites,
  useLgrSprite,
  useTextureMaskSprites,
} from "~/components/use-lgr-assets";
import { KuskiIcon } from "~/components/kuski-icon";
import { defaultAppleState } from "../tools/apple-tools";
import { defaultPictureState } from "../tools/picture-tool";
import { defaultTextureState } from "../tools/texture-tool";
import { type SelectSelectionKind } from "../tools/selection-visibility";
import { ColorToolIcon } from "./color-tool-control";
import { VertexIcon, getVertexIconProps } from "./vertex-tool-control";

export function SelectionFilterCheck({
  checked,
  indeterminate = false,
}: {
  checked: boolean;
  indeterminate?: boolean;
}) {
  const active = checked || indeterminate;
  return (
    <span
      aria-hidden="true"
      className={cn(
        "flex h-4 w-4 shrink-0 items-center justify-center rounded border text-white",
        active ? "border-transparent" : "border-slate-400",
      )}
      style={active ? { backgroundColor: colors.sky } : undefined}
    >
      {indeterminate ? (
        <MinusIcon weight="bold" className="h-3 w-3" />
      ) : checked ? (
        <CheckIcon weight="bold" className="h-3 w-3" />
      ) : null}
    </span>
  );
}

export function useSelectionGroupIcons(): Record<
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
