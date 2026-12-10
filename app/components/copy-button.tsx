import { CheckIcon, CopyIcon } from "@phosphor-icons/react/dist/ssr";
import { IconButton, type IconButtonProps } from "./ui/button";

export function CopyButton({
  copyLabel,
  copiedLabel,
  copied,
  copying,
  onCopy,
  ...props
}: Omit<IconButtonProps, "children" | "onClick"> & {
  copyLabel: string;
  copiedLabel: string;
  copied: boolean;
  copying?: boolean;
  onCopy: () => void;
}) {
  const label = copied ? copiedLabel : copyLabel;
  return (
    <>
      <IconButton
        size="sm"
        type="button"
        aria-label={label}
        title={label}
        aria-disabled={copying}
        aria-busy={copying}
        onClick={() => {
          if (!copying) onCopy();
        }}
        {...props}
      >
        {copied ? <CheckIcon /> : <CopyIcon />}
      </IconButton>
      <span role="status" className="sr-only">
        {copied ? copiedLabel : ""}
      </span>
    </>
  );
}
