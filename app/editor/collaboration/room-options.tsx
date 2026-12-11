import type { ComponentProps } from "react";
import { Input, type InputProps } from "~/components/ui/input";
import { Switch } from "~/components/ui/switch";

export function RoomPasswordSwitch(
  props: Pick<
    ComponentProps<typeof Switch>,
    "checked" | "disabled" | "onCheckedChange"
  >,
) {
  return (
    <label className="flex items-center justify-between gap-2 text-xs font-medium">
      <span>Requires password</span>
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
