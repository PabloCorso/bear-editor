import bear from "~/assets/bear-helmet-96.webp";
import cat from "~/assets/cat-helmet-96.png";
import cov from "~/assets/cov-helmet-96.png";
import dogge from "~/assets/dogge-helmet-96.png";
import frog from "~/assets/frog-helmet-96.png";
import polarBear from "~/assets/polar-bear-helmet-96.png";
import { Button, type ButtonProps } from "~/components/ui/button";
import { cn } from "~/utils/misc";
import type { Avatar } from "./types";

// Keep the existing IDs so saved profiles and other clients can read them.
const helmetAvatars: Record<Avatar, string> = {
  apple: bear,
  apple2: polarBear,
  killer: cat,
  flower: cov,
  barrel: dogge,
  bush2: frog,
};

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
  iconOnly = false,
  className,
}: {
  avatar: Avatar;
  iconOnly?: boolean;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "inline-flex size-7 shrink-0 items-center justify-center overflow-hidden rounded-full",
        !iconOnly && "bg-screen",
        className,
      )}
      aria-hidden
    >
      <img
        src={helmetAvatars[avatar]}
        alt=""
        draggable={false}
        className="size-full object-contain"
      />
    </span>
  );
}
