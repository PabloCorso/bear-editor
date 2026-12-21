import { CheckIcon, MinusIcon } from "@phosphor-icons/react/dist/ssr";
import { cn } from "~/utils/misc";
import { colors } from "~/editor/constants";
import { PictureIcon, SpriteIcon } from "~/components/sprite-icon";
import { useLgrToolIcons, useLgrSprite } from "~/components/use-lgr-assets";
import { KuskiIcon } from "~/components/kuski-icon";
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
  const icons = useLgrToolIcons();
  const killerSprite = useLgrSprite("qkiller");
  const flowerSprite = useLgrSprite("qexit");

  return {
    groundVertices: (
      <VertexIcon className="opacity-100" {...getVertexIconProps("normal")} />
    ),
    grassVertices: (
      <VertexIcon className="opacity-100" {...getVertexIconProps("grass")} />
    ),
    apples: <SpriteIcon className="opacity-100" src={icons.apple} />,
    killers: <SpriteIcon className="opacity-100" src={killerSprite.src} />,
    flowers: <SpriteIcon className="opacity-100" src={flowerSprite.src} />,
    sessionArtifacts: <KuskiIcon className="opacity-100" />,
    referenceImages: (
      <PictureIcon className="opacity-100" src={icons.picture} />
    ),
    start: <KuskiIcon className="opacity-100" />,
    pictures: <PictureIcon className="opacity-100" src={icons.picture} />,
    colors: <ColorToolIcon />,
    textures: <PictureIcon className="opacity-100" src={icons.texture} />,
  };
}
