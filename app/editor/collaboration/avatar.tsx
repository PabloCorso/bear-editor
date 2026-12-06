import { KuskiIcon } from "~/components/kuski-icon";
import { PictureIcon } from "~/components/sprite-icon";
import { useLgrAssets, useLgrSprite } from "~/components/use-lgr-assets";
import { LgrAssets } from "~/components/lgr-assets";
import { useEffect, useState } from "react";
import type { Avatar } from "./types";

const defaultAssets = new LgrAssets();
function useAvatarSprite(name: string) {
  const current = useLgrSprite(name);
  const { currentLgrData } = useLgrAssets();
  const [fallback, setFallback] = useState<{ name: string; src?: string }>();
  useEffect(() => {
    if (!currentLgrData && current.src) return;
    let cancelled = false;
    void defaultAssets
      .load()
      .then(() => {
        if (!cancelled)
          setFallback({ name, src: defaultAssets.getSpritePreview(name) });
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [name, current.src, currentLgrData]);
  return (
    (!currentLgrData ? current.src : undefined) ??
    (fallback?.name === name ? fallback.src : undefined)
  );
}

export function ElmaAvatar({
  avatar,
  color,
  iconOnly = false,
}: {
  avatar: Avatar;
  color?: string;
  iconOnly?: boolean;
}) {
  const sprite = useAvatarSprite(
    avatar === "apple"
      ? "qfood1"
      : avatar === "apple2"
        ? "qfood2"
        : avatar === "flower"
          ? "qexit"
          : avatar === "killer"
            ? "qkiller"
            : avatar,
  );
  return (
    <span
      className={
        iconOnly
          ? "inline-flex size-7 shrink-0 items-center justify-center"
          : "inline-flex size-7 shrink-0 items-center justify-center rounded-full border border-default bg-screen"
      }
      style={{ borderColor: color }}
      aria-hidden
    >
      {avatar === "rider" ? (
        <KuskiIcon className="size-4" color={color} />
      ) : (
        <PictureIcon
          className={iconOnly ? "size-full" : "size-5"}
          src={sprite}
        />
      )}
    </span>
  );
}
