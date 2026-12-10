import type { ComponentPropsWithRef } from "react";

export function InlineNameInput({
  onCancel,
  ...props
}: Omit<ComponentPropsWithRef<"input">, "onFocus" | "onKeyDown"> & {
  onCancel: () => void;
}) {
  return (
    <input
      className="min-w-0 flex-1 rounded-xs border-0 bg-transparent p-0 text-left text-inherit outline-hidden focus-visible:focus-ring"
      style={{ font: "inherit" }}
      onFocus={(event) => event.currentTarget.select()}
      onKeyDown={(event) => {
        event.stopPropagation();
        if (event.key === "Escape") {
          event.preventDefault();
          onCancel();
        }
      }}
      {...props}
    />
  );
}
