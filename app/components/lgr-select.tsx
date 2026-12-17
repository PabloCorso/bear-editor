import { PlusIcon } from "@phosphor-icons/react/dist/ssr";
import { useRef } from "react";
import { Icon } from "~/components/ui/icon";
import { cn } from "~/utils/misc";
import { Input } from "~/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectTriggerIcon,
  SelectValue,
} from "~/components/ui/select";
import { useLgrAssets } from "./use-lgr-assets";

const ADD_NEW_LGR_VALUE = "__add-new-lgr__";

type LgrSelectProps = {
  value: string;
  onValueChange: (levelName: string) => void;
  className?: string;
  "aria-label"?: string;
};

export function LgrSelect({
  value,
  onValueChange,
  className,
  "aria-label": ariaLabel,
}: LgrSelectProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const lgrAssets = useLgrAssets();
  const options = getVisibleOptions({
    value,
    options: lgrAssets.lgrOptions,
  });
  const selectedValue =
    options.find((option) =>
      isSameOptionValue(option.levelName, value || "default"),
    )?.levelName ??
    (value || "default");

  return (
    <>
      <Select
        value={selectedValue}
        onValueChange={(nextValue) => {
          if (!nextValue) return;
          if (nextValue === ADD_NEW_LGR_VALUE) {
            fileInputRef.current?.click();
            return;
          }

          onValueChange(nextValue);
        }}
      >
        <div className="grid min-w-0 max-w-full">
          {/* Reserve the intrinsic menu width even when the popup is closed. */}
          <div
            aria-hidden="true"
            className="invisible col-start-1 row-start-1 h-0 min-w-0 overflow-hidden border px-1 text-sm"
          >
            {options.map((option) => (
              <div
                key={option.levelName}
                className="w-max whitespace-nowrap px-2 pr-8"
              >
                {option.name}
              </div>
            ))}
            <div className="flex w-max items-center gap-1.5 whitespace-nowrap px-2 pr-8">
              <Icon>
                <PlusIcon />
              </Icon>
              Add new LGR
            </div>
          </div>
          <SelectTrigger
            className={cn(className, "col-start-1 row-start-1 w-full min-w-0")}
            aria-label={ariaLabel}
          >
            <SelectValue>
              {options.find((option) => option.levelName === selectedValue)
                ?.name ?? `${selectedValue}.lgr`}
            </SelectValue>
            <SelectTriggerIcon />
          </SelectTrigger>
        </div>
        <SelectContent>
          {options.map((option) => (
            <SelectItem key={option.levelName} value={option.levelName}>
              {option.name}
            </SelectItem>
          ))}
          <SelectItem value={ADD_NEW_LGR_VALUE} iconBefore={<PlusIcon />}>
            Add new LGR
          </SelectItem>
        </SelectContent>
      </Select>
      <Input
        ref={fileInputRef}
        type="file"
        accept=".lgr"
        className="hidden"
        onChange={async (event) => {
          const file = event.currentTarget.files?.[0];
          event.currentTarget.value = "";
          if (!file) return;

          const result = await lgrAssets.loadLgrFile(file);
          if (result) onValueChange(result.levelName);
        }}
      />
    </>
  );
}

function getVisibleOptions({
  value,
  options,
}: {
  value: string;
  options: Array<{ name: string; levelName: string }>;
}) {
  if (
    !value ||
    options.some((option) => isSameOptionValue(option.levelName, value))
  ) {
    return options;
  }

  return [
    ...options,
    {
      name: `${value}.lgr`,
      levelName: value,
    },
  ];
}

function isSameOptionValue(left: string, right: string) {
  return left.toLowerCase() === right.toLowerCase();
}
