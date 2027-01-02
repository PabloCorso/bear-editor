import { NumberField } from "@base-ui/react/number-field";
import { CaretDownIcon, CaretUpIcon } from "@phosphor-icons/react/dist/ssr";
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
  const seamless = variant === "seamless";
  const buttonClassName = "h-full min-h-0 w-full rounded-sm p-0 text-primary";

  const input = (
    <NumberField.Input
      aria-label={label}
      render={
        <Input
          size={size}
          className={cn(
            "h-full rounded-none border-0 bg-transparent p-0 text-center text-base tabular-nums focus-visible:focus-ring md:text-sm",
            seamless
              ? size === "sm"
                ? "w-11 cursor-text"
                : "w-12 cursor-text"
              : "flex-1",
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
          iconSize="xs"
          className={buttonClassName}
        />
      }
    >
      <CaretDownIcon weight="bold" aria-hidden="true" />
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
          iconSize="xs"
          className={buttonClassName}
        />
      }
    >
      <CaretUpIcon weight="bold" aria-hidden="true" />
    </NumberField.Increment>
  );

  return (
    <NumberField.Root
      step={activeKeyboardStep ?? step}
      smallStep={activeKeyboardStep ?? smallStep}
      largeStep={activeKeyboardStep ?? largeStep}
      className={cn(
        "inline-flex shrink-0 items-center rounded-md border border-gray-600 bg-gray-700",
        size === "sm" ? "h-8" : "h-10",
        seamless
          ? "border-transparent bg-transparent transition-colors focus-within:border-gray-600 focus-within:bg-gray-700 hover:bg-primary-hover/80 focus-within:hover:bg-gray-700"
          : "w-20 max-w-full",
        className,
      )}
      {...props}
    >
      {input}
      <span
        className={cn(
          "grid shrink-0 grid-rows-2",
          seamless
            ? size === "sm"
              ? "h-7 w-[18px]"
              : "h-9 w-5"
            : "h-full w-6 border-l border-gray-600",
        )}
      >
        {increment}
        {decrement}
      </span>
    </NumberField.Root>
  );
}
