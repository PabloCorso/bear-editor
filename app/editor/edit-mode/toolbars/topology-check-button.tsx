import { CheckIcon } from "@phosphor-icons/react/dist/ssr";
import { ToolButton } from "~/components/tool-button";
import { useEditor } from "~/editor/use-editor-store";
import { TOPOLOGY_CHECK_SHORTCUT } from "./keyboard-shortcuts";

export function TopologyCheck({
  isLoading,
  onClick,
}: {
  isLoading?: boolean;
  onClick: () => void;
}) {
  const isPlayMode = useEditor((s) => s.isPlayMode);
  return (
    <ToolButton
      name="Topology check"
      shortcut={TOPOLOGY_CHECK_SHORTCUT}
      aria-label="Topology check"
      tooltipSide="bottom"
      disabled={isLoading || isPlayMode}
      onClick={onClick}
    >
      <CheckIcon />
    </ToolButton>
  );
}
