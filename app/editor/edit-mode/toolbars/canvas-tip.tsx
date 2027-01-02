import {
  adjustmentShortcuts,
  type AdjustmentPriority,
} from "./keyboard-shortcuts";
import { cn } from "~/utils/misc";
import { Button, type ButtonProps } from "~/components/ui/button";

const keyClassName =
  "inline-flex h-5 shrink-0 items-center justify-center rounded border border-separator px-1.5 py-0 font-sans text-[11px] font-bold text-secondary";

export function CanvasTips({
  className,
  ...props
}: React.ComponentPropsWithoutRef<"div">) {
  return (
    <div
      className={cn(
        "flex min-w-0 flex-col items-start gap-2 overflow-x-auto",
        className,
      )}
      {...props}
    />
  );
}

// Sections wrap independently so their end caps stay rounded on small screens.
export function CanvasTipSections({
  className,
  ...props
}: React.ComponentPropsWithoutRef<"div">) {
  return (
    <div
      role="group"
      className={cn("flex flex-wrap items-center gap-2", className)}
      {...props}
    />
  );
}

export function CanvasTipSection({
  className,
  ...props
}: React.ComponentPropsWithoutRef<"div">) {
  return (
    <div
      role="group"
      className={cn("flex items-center gap-0.5", className)}
      {...props}
    />
  );
}

export function CanvasTipGroup({
  title,
  children,
  className,
  ...props
}: React.ComponentPropsWithoutRef<"div"> & { title: string }) {
  return (
    <CanvasTipSection className={cn("flex-wrap", className)} {...props}>
      <CanvasTipSegment>
        <span className="text-primary">{title}</span>
      </CanvasTipSegment>
      {children}
    </CanvasTipSection>
  );
}

export function CanvasTipSegment({
  className,
  ...props
}: React.ComponentPropsWithoutRef<"div">) {
  return (
    <CanvasTip
      className={cn(
        "shrink-0 gap-1.5 rounded-none px-2 first:rounded-l-full last:rounded-r-full",
        className,
      )}
      {...props}
    />
  );
}

export function CanvasTipNumberControl({
  label,
  accessibleLabel,
  labelStyle = "compact",
  value,
  description,
  fractionDigits,
  min,
  max,
  priority = "primary",
  onAdjust,
  children,
}: {
  label: string;
  accessibleLabel: string;
  labelStyle?: "default" | "compact" | "hidden";
  value: number;
  description?: string;
  fractionDigits?: number;
  min: number;
  max: number;
  priority?: AdjustmentPriority;
  onAdjust: (delta: number) => void;
  children?: React.ReactNode;
}) {
  const { decrease, increase } = adjustmentShortcuts[priority];
  return (
    <CanvasTipSegment>
      <span
        className="mr-1 whitespace-nowrap tabular-nums"
        title={description ?? label}
      >
        {labelStyle === "hidden" ? (
          <span className="sr-only">{label}: </span>
        ) : (
          <>
            {label}
            {labelStyle === "compact" ? " " : ": "}
          </>
        )}
        {fractionDigits === undefined ? value : value.toFixed(fractionDigits)}
      </span>
      <CanvasTipKeyButton
        className="size-5 p-0"
        aria-label={`Decrease ${accessibleLabel}`}
        title={`Decrease ${label.toLowerCase()} (${decrease.join(" or ")})`}
        disabled={value <= min}
        onClick={() => onAdjust(-1)}
      >
        {decrease[0]}
      </CanvasTipKeyButton>
      <CanvasTipKeyButton
        className="size-5 p-0"
        aria-label={`Increase ${accessibleLabel}`}
        title={`Increase ${label.toLowerCase()} (${increase.join(" or ")})`}
        disabled={value >= max}
        onClick={() => onAdjust(1)}
      >
        {increase[0]}
      </CanvasTipKeyButton>
      {children}
    </CanvasTipSegment>
  );
}

export function CanvasTipKey({
  className,
  ...props
}: React.ComponentPropsWithoutRef<"kbd">) {
  return <kbd className={cn(keyClassName, className)} {...props} />;
}

export function CanvasTipKeyButton({
  className,
  children,
  ...props
}: ButtonProps) {
  return (
    <Button
      type="button"
      size="sm"
      className={cn(
        keyClassName,
        "aria-pressed:border-current aria-pressed:bg-primary aria-pressed:text-primary",
        className,
      )}
      onPointerDown={(event) => event.preventDefault()}
      {...props}
    >
      <kbd className="font-sans">{children}</kbd>
    </Button>
  );
}

export function CanvasTip({
  className,
  ...props
}: React.ComponentPropsWithoutRef<"div">) {
  return (
    <div
      className={cn(
        "text-muted pointer-events-auto flex h-7 items-center rounded-full border border-default bg-screen/80 pr-1.5 text-[11px] font-medium shadow-sm backdrop-blur-[1px] sm:text-xs",
        className,
      )}
      {...props}
    />
  );
}
