import type React from "react";
import { CaretLeftIcon, CaretRightIcon } from "@phosphor-icons/react/dist/ssr";
import { IconButton } from "~/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "~/components/ui/tooltip";
import { cn } from "~/utils/misc";

export function LevelNavigation({
  label,
  itemName = "level",
  previous,
  next,
  onPrevious,
  onNext,
  showArrows = true,
  disabled,
  previousShortcut,
  nextShortcut,
  labelClassName,
  className,
  ...props
}: React.ComponentPropsWithRef<"div"> & {
  label: string;
  itemName?: string;
  previous: string | null;
  next: string | null;
  onPrevious?: () => void;
  onNext?: () => void;
  showArrows?: boolean;
  disabled?: boolean;
  previousShortcut?: string;
  nextShortcut?: string;
  labelClassName?: string;
}) {
  return (
    <div
      className={cn(
        "level-file-name pointer-events-auto mx-auto flex w-fit max-w-[20rem] items-center font-mono text-xs tracking-wide text-white/70",
        className,
      )}
      {...props}
    >
      {showArrows && (
        <Tooltip>
          <TooltipTrigger delay={1000}>
            <IconButton
              type="button"
              size="sm"
              className="level-file-name-piece level-file-name-previous size-7 rounded-none rounded-bl-xs bg-screen/80 shadow-[0_1px_2px_rgb(0_0_0/0.12)] disabled:opacity-100"
              aria-label={
                previous
                  ? `Previous ${itemName}: ${previous}`
                  : `Previous ${itemName}`
              }
              aria-keyshortcuts={previousShortcut}
              disabled={disabled || !previous}
              onClick={() => previous && onPrevious?.()}
            >
              <CaretLeftIcon
                aria-hidden
                className={!previous ? "opacity-40" : undefined}
              />
            </IconButton>
          </TooltipTrigger>
          <TooltipContent side="left" className="font-mono text-xs">
            {previous ?? `No previous ${itemName}`}
          </TooltipContent>
        </Tooltip>
      )}
      <span
        className={cn(
          "level-file-name-piece level-file-name-label h-7 shrink-0 cursor-text truncate bg-screen/80 px-1 text-center leading-7 shadow-[0_1px_2px_rgb(0_0_0/0.12)] select-text",
          !showArrows && "rounded-b-xs",
          labelClassName ?? "w-[calc(12ch+1rem)]",
        )}
      >
        {label}
      </span>
      {showArrows && (
        <Tooltip>
          <TooltipTrigger delay={1000}>
            <IconButton
              type="button"
              size="sm"
              className="level-file-name-piece level-file-name-next size-7 rounded-none rounded-br-xs bg-screen/80 shadow-[0_1px_2px_rgb(0_0_0/0.12)] disabled:opacity-100"
              aria-label={next ? `Next ${itemName}: ${next}` : `Next ${itemName}`}
              aria-keyshortcuts={nextShortcut}
              disabled={disabled || !next}
              onClick={() => next && onNext?.()}
            >
              <CaretRightIcon
                aria-hidden
                className={!next ? "opacity-40" : undefined}
              />
            </IconButton>
          </TooltipTrigger>
          <TooltipContent side="right" className="font-mono text-xs">
            {next ?? `No next ${itemName}`}
          </TooltipContent>
        </Tooltip>
      )}
    </div>
  );
}
