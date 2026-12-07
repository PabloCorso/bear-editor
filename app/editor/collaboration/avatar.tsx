import { KuskiIcon } from "~/components/kuski-icon";
import { SpriteIcon } from "~/components/sprite-icon";
import { Button, type ButtonProps } from "~/components/ui/button";
import { standardSprites } from "~/components/standard-sprites";
import { useLgrAssets, useLgrSprite } from "~/components/use-lgr-assets";
import { LgrAssets } from "~/components/lgr-assets";
import { OBJECT_FRAME_PX } from "~/editor/constants";
import { useEffect, useState } from "react";
import { cn } from "~/utils/misc";
import { roomAvatars, type Avatar } from "./types";

const objectSprites: Partial<Record<Avatar, string>> = {
  apple: standardSprites.apple[0],
  apple2: standardSprites.apple[1],
  flower: standardSprites.flower,
  killer: standardSprites.killer,
};

const defaultAssets = new LgrAssets();
function useAvatarSprite(name: string) {
  const current = useLgrSprite(name);
  const { currentLgrData } = useLgrAssets();
  const [fallback, setFallback] = useState<
    ReturnType<typeof useLgrSprite> & { name: string }
  >();
  useEffect(() => {
    if (!currentLgrData && current.src) return;
    let cancelled = false;
    void defaultAssets
      .load()
      .then(() => {
        if (cancelled) return;
        const bitmap = defaultAssets.getSprite(name);
        setFallback({
          name,
          src: defaultAssets.getSpritePreview(name),
          width: bitmap?.width,
          height: bitmap?.height,
        });
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [name, current.src, currentLgrData]);
  return !currentLgrData && current.src
    ? current
    : fallback?.name === name
      ? fallback
      : undefined;
}

export function AvatarButton({
  avatar,
  className,
  ...props
}: ButtonProps & { avatar: Avatar }) {
  return (
    <Button
      type="button"
      size="sm"
      iconOnly
      className={cn(
        "rounded-full border border-default p-0 aria-pressed:border-current",
        className,
      )}
      {...props}
    >
      <ElmaAvatar avatar={avatar} iconOnly className="size-full" />
    </Button>
  );
}

export function ElmaAvatar({
  avatar,
  color,
  iconOnly = false,
  className,
}: {
  avatar: Avatar;
  color?: string;
  iconOnly?: boolean;
  className?: string;
}) {
  const objectSprite = objectSprites[avatar];
  const sprite = useAvatarSprite(objectSprite ?? avatar);
  const isTexture = !objectSprite && Object.hasOwn(roomAvatars, avatar);
  const frameSize =
    sprite?.width && sprite.height
      ? `${(100 * sprite.width) / Math.min(sprite.width, OBJECT_FRAME_PX)}% ${(100 * sprite.height) / Math.min(sprite.height, OBJECT_FRAME_PX)}%`
      : undefined;
  return (
    <span
      className={cn(
        "inline-flex size-7 shrink-0 items-center justify-center overflow-hidden rounded-full",
        !iconOnly && "border border-default bg-screen",
        className,
      )}
      style={{ borderColor: color }}
      aria-hidden
    >
      {avatar === "rider" ? (
        <KuskiIcon className="size-4" color={color} />
      ) : isTexture ? (
        <SpriteIcon className="size-full bg-center" src={sprite?.src} />
      ) : objectSprite ? (
        <SpriteIcon
          className="size-5 bg-top-left bg-no-repeat"
          src={sprite?.src}
          style={{ backgroundSize: frameSize }}
        />
      ) : null}
    </span>
  );
}
