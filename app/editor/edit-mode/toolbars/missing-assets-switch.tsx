import { Switch } from "~/components/ui/switch";

export function MissingAssetsSwitch({
  checked,
  onCheckedChange,
}: {
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
}) {
  return (
    <label className="inline-flex cursor-pointer items-center gap-1.5 text-[10px] text-secondary">
      <Switch
        checked={checked}
        onCheckedChange={onCheckedChange}
        aria-label="Show missing assets"
      />
      <span aria-hidden="true" className="whitespace-nowrap">
        Show missing
      </span>
    </label>
  );
}
