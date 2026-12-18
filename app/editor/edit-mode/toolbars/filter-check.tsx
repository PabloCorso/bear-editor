import { CheckIcon, MinusIcon } from "@phosphor-icons/react/dist/ssr";
import { colors } from "~/editor/constants";
import { cn } from "~/utils/misc";

export function FilterCheck({ checked }: { checked: boolean | "mixed" }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "flex h-4 w-4 shrink-0 items-center justify-center rounded border text-white",
        checked ? "border-transparent" : "border-slate-500",
      )}
      style={checked ? { backgroundColor: colors.sky } : undefined}
    >
      {checked === "mixed" ? (
        <MinusIcon weight="bold" className="size-3" />
      ) : checked ? (
        <CheckIcon weight="bold" className="size-3" />
      ) : null}
    </span>
  );
}
