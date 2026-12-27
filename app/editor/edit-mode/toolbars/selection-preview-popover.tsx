import { useEffect, type ReactNode } from "react";
import { XIcon } from "@phosphor-icons/react/dist/ssr";
import { IconButton } from "~/components/ui/button";
import { Popover, PopoverContent } from "~/components/ui/popover";

export function SelectionPreviewPopover({
  title,
  anchor,
  onClose,
  onApply: apply,
  children,
}: {
  title: string;
  anchor: { getBoundingClientRect: () => DOMRect };
  onClose: () => void;
  onApply: () => void;
  children: ReactNode;
}) {
  // Canvas navigation can move focus back outside the panel. Keep the
  // preview shortcuts ahead of the editor’s play and selection shortcuts.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        onClose();
      } else if (
        event.key === "Enter" &&
        !event.isComposing &&
        !event.ctrlKey &&
        !event.metaKey &&
        !event.altKey &&
        !event.shiftKey &&
        (event.target === document.body ||
          event.target instanceof HTMLCanvasElement)
      ) {
        event.preventDefault();
        event.stopPropagation();
        if (!event.repeat) apply();
      }
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [apply, onClose]);

  return (
    <Popover
      open
      modal={false}
      onOpenChange={(open, details) => {
        if (open) return;
        // Canvas panning must not dismiss the preview.
        if (
          details.reason === "focus-out" ||
          (details.reason === "outside-press" &&
            details.event instanceof MouseEvent &&
            details.event.button !== 0)
        ) {
          details.cancel();
          return;
        }
        onClose();
      }}
    >
      <PopoverContent
        anchor={anchor}
        aria-label={title}
        positionMethod="fixed"
        side="right"
        align="start"
        collisionPadding={8}
        initialFocus={false}
        finalFocus={false}
        className="z-50 flex w-80 max-w-[calc(100vw-1rem)] flex-col gap-2 rounded-xl border border-default bg-screen p-3 shadow-sm"
      >
        <div
          className="flex min-h-0 flex-col gap-2"
          onKeyDown={(event) => {
            event.stopPropagation();
            // Enter applies after a choice was selected; other focused
            // buttons retain their normal keyboard activation.
            if (
              event.key === "Enter" &&
              !event.nativeEvent.isComposing &&
              !event.ctrlKey &&
              !event.metaKey &&
              !event.altKey &&
              !event.shiftKey &&
              event.target instanceof Element &&
              event.target.closest('button[aria-pressed="true"]')
            ) {
              event.preventDefault();
              if (!event.repeat) apply();
            }
          }}
        >
          <div className="flex items-center justify-between">
            <span className="text-sm font-bold">{title}</span>
            <IconButton size="sm" aria-label="Close" onClick={onClose}>
              <XIcon />
            </IconButton>
          </div>
          {children}
        </div>
      </PopoverContent>
    </Popover>
  );
}
