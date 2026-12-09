import type { ComponentProps, ReactNode } from "react";
import {
  Collapsible,
  CollapsiblePanel,
  CollapsibleTrigger,
} from "~/components/ui/collapsible";
import { Input, type InputProps } from "~/components/ui/input";
import { Switch } from "~/components/ui/switch";
import { ROOM_NAME_MAX_LENGTH } from "./transport";

export function RoomOptions({
  open,
  onOpenChange,
  nameInput,
  children,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  nameInput: InputProps;
  children: ReactNode;
}) {
  return (
    <Collapsible
      open={open}
      onOpenChange={onOpenChange}
      className="rounded-lg border border-default bg-primary/20"
    >
      <CollapsibleTrigger className="flex w-full items-center justify-between gap-2 rounded-lg px-3 py-2.5 text-xs font-medium text-secondary transition-colors hover:bg-primary/40 hover:text-primary aria-expanded:text-primary">
        Room options
      </CollapsibleTrigger>
      <CollapsiblePanel>
        <div className="flex flex-col gap-3 px-3 pt-1 pb-3">
          <div className="flex flex-col gap-1.5">
            <label htmlFor="room-name" className="text-xs font-medium">
              Name
            </label>
            <Input
              id="room-name"
              maxLength={ROOM_NAME_MAX_LENGTH}
              autoComplete="off"
              autoCapitalize="none"
              spellCheck={false}
              {...nameInput}
            />
          </div>
          {children}
        </div>
      </CollapsiblePanel>
    </Collapsible>
  );
}

export function RoomPasswordSwitch(
  props: Pick<
    ComponentProps<typeof Switch>,
    "checked" | "disabled" | "onCheckedChange"
  >,
) {
  return (
    <label className="flex items-center justify-between gap-2 text-xs font-medium">
      <span>Require a password</span>
      <Switch {...props} />
    </label>
  );
}

export function RoomPasswordField({
  id,
  label = "Password",
  ...props
}: InputProps & { id: string; label?: string }) {
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-xs font-medium">
        {label}
      </label>
      <Input
        id={id}
        type="text"
        autoComplete="off"
        autoCorrect="off"
        autoCapitalize="none"
        spellCheck={false}
        maxLength={128}
        {...props}
      />
    </div>
  );
}
