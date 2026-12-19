import { NumberField } from "@base-ui/react/number-field";
import {
  CaretDownIcon,
  CaretUpIcon,
  MinusIcon,
  PlusIcon,
} from "@phosphor-icons/react/dist/ssr";
import { useState } from "react";
import { flushSync } from "react-dom";
import { cn } from "~/utils/misc";
import { IconButton } from "./button";
import { Input, type InputProps } from "./input";

export type NumberInputProps = Omit<
  NumberField.Root.Props,
  "children" | "render" | "className" | "aria-label"
> & {
  "aria-label": string;
  className?: string;
  size?: InputProps["size"];
  /** Override the button step when using the input's arrow keys. */
  keyboardStep?: number;
  stepperLayout?: "horizontal" | "vertical" | "none";
  variant?: "default" | "seamless";
  inputProps?: Omit<NumberField.Input.Props, "render" | "className"> & {
    className?: string;
  };
};

export function NumberInput({
  "aria-label": label,
  className,
  size = "md",
  inputProps,
  step = 1,
  smallStep,
  largeStep,
  keyboardStep,
  stepperLayout = "horizontal",
  variant = "default",
  ...props
}: NumberInputProps) {
  const {
    className: inputClassName,
    onKeyDown,
    ...restInputProps
  } = inputProps ?? {};
  const [keyboardStepping, setKeyboardStepping] = useState(false);
  const activeKeyboardStep = keyboardStepping ? keyboardStep : undefined;
  const buttonStep = step === "any" ? 1 : step;

  function selectButtonStep() {
    if (keyboardStepping) {
      flushSync(() => setKeyboardStepping(false));
    }
  }
  const vertical = stepperLayout === "vertical";
  const seamless = vertical && variant === "seamless";
  const buttonClassName = cn(
    "rounded text-secondary hover:text-primary",
    size === "sm" ? "h-6 w-6" : "h-8 w-8",
  );

  const input = (
    <NumberField.Input
      aria-label={label}
      render={
        <Input
          size={size}
          className={cn(
            "h-full w-12 px-1 text-center text-base tabular-nums md:text-inherit",
            vertical &&
              "h-full rounded-none border-0 bg-transparent p-0 text-center focus-visible:focus-ring md:text-sm",
            vertical && (size === "sm" ? "w-10" : "w-12"),
            seamless && "cursor-text pr-1 text-right",
            inputClassName,
          )}
        />
      }
      {...restInputProps}
      onKeyDown={(event) => {
        onKeyDown?.(event);
        if (
          !event.defaultPrevented &&
          keyboardStep !== undefined &&
          !keyboardStepping &&
          (event.key === "ArrowUp" || event.key === "ArrowDown")
        ) {
          // Base UI reads the step in its handler for this same event.
          flushSync(() => setKeyboardStepping(true));
        }
      }}
    />
  );

  const decrement = (
    <NumberField.Decrement
      aria-label={`Decrease ${label.toLowerCase()} by ${buttonStep}`}
      title={`Decrease by ${buttonStep}`}
      onPointerDownCapture={selectButtonStep}
      onClickCapture={selectButtonStep}
      render={
        <IconButton
          type="button"
          size="sm"
          iconSize={vertical ? "xs" : "sm"}
          className={cn(
            buttonClassName,
            vertical && "h-full min-h-0 w-full rounded-sm p-0 text-primary",
          )}
        />
      }
    >
      {vertical ? (
        <CaretDownIcon
          weight="bold"
          aria-hidden="true"
          className={cn(seamless && "-translate-x-1 -translate-y-0.5")}
        />
      ) : (
        <MinusIcon aria-hidden="true" />
      )}
    </NumberField.Decrement>
  );
  const increment = (
    <NumberField.Increment
      aria-label={`Increase ${label.toLowerCase()} by ${buttonStep}`}
      title={`Increase by ${buttonStep}`}
      onPointerDownCapture={selectButtonStep}
      onClickCapture={selectButtonStep}
      render={
        <IconButton
          type="button"
          size="sm"
          iconSize={vertical ? "xs" : "sm"}
          className={cn(
            buttonClassName,
            vertical && "h-full min-h-0 w-full rounded-sm p-0 text-primary",
          )}
        />
      }
    >
      {vertical ? (
        <CaretUpIcon
          weight="bold"
          aria-hidden="true"
          className={cn(seamless && "-translate-x-1 translate-y-0.5")}
        />
      ) : (
        <PlusIcon aria-hidden="true" />
      )}
    </NumberField.Increment>
  );

  return (
    <NumberField.Root
      step={activeKeyboardStep ?? step}
      smallStep={activeKeyboardStep ?? smallStep}
      largeStep={activeKeyboardStep ?? largeStep}
      className={cn(
        "inline-flex shrink-0 items-center gap-1",
        size === "sm" ? "h-6" : "h-8",
        vertical && "gap-0 rounded-md border border-gray-600 bg-gray-700",
        vertical && (size === "sm" ? "h-8" : "h-10"),
        seamless &&
          "group/number-input border-transparent bg-transparent transition-colors hover:bg-primary-hover/80 focus-within:border-gray-600 focus-within:bg-gray-700 focus-within:hover:bg-gray-700",
        className,
      )}
      {...props}
    >
      {vertical ? (
        <>
          {input}
          <span
            className={cn(
              "grid h-full w-6 shrink-0 grid-rows-2 border-l border-gray-600",
              seamless &&
                "border-transparent group-focus-within/number-input:border-gray-600",
            )}
          >
            {increment}
            {decrement}
          </span>
        </>
      ) : (
        <>
          {stepperLayout === "horizontal" && decrement}
          {input}
          {stepperLayout === "horizontal" && increment}
        </>
      )}
    </NumberField.Root>
  );
}
