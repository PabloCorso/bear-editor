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
  /** Optional visible label above the value in a vertical stepper. */
  label?: string;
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
  label: visibleLabel,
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
              "h-5 w-full rounded-none border-0 bg-transparent p-0 text-left focus-visible:focus-ring md:text-sm",
            vertical && !visibleLabel && "h-full text-center",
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
            vertical && "h-1/2 w-5 py-0 text-primary",
          )}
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
          className={cn(
            buttonClassName,
            vertical && "h-1/2 w-5 py-0 text-primary",
          )}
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
          "h-10 rounded-md border border-gray-600 bg-gray-700 pr-0.5 pl-2",
        vertical && !visibleLabel && "h-9 pl-1",
        className,
      )}
      {...props}
    >
      {vertical ? (
        <>
          <span
            className={cn(
              "flex flex-col justify-center",
              visibleLabel ? "w-12" : "h-full w-10",
            )}
          >
            {visibleLabel && (
              <span
                aria-hidden="true"
                className="text-[10px] leading-3 font-light text-primary"
              >
                {visibleLabel}
              </span>
            )}
            {input}
          </span>
          <span className="flex h-full flex-col">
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
