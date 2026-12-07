import type { ComponentProps } from "react";
import helmet from "~/assets/elma/head.png";

export function RoomIcon(props: ComponentProps<"svg">) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" {...props}>
      <image href={helmet} x="6" y="0.75" width="18" height="18" />
      <image href={helmet} x="0" y="5" width="18" height="18" />
    </svg>
  );
}
