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
              "h-full w-14 rounded-none border-0 bg-transparent px-1 py-0 text-left focus-visible:focus-ring md:text-xs",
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
          className={cn(buttonClassName, vertical && "h-3 w-5 py-0")}
        />
      }
    >
      {vertical ? (
        <CaretDownIcon aria-hidden="true" />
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
          className={cn(buttonClassName, vertical && "h-3 w-5 py-0")}
        />
      }
    >
      {vertical ? (
        <CaretUpIcon aria-hidden="true" />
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
        vertical &&
          "h-7 gap-0 rounded border border-gray-600 bg-gray-700 pr-0.5",
        className,
      )}
      {...props}
    >
      {vertical ? (
        <>
          {input}
          <span className="flex flex-col">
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
