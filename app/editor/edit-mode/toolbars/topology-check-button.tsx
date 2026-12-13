import { CheckIcon } from "@phosphor-icons/react/dist/ssr";
import { ToolbarButton } from "~/components/ui/toolbar";
import { Tooltip, TooltipContent, TooltipTrigger } from "~/components/ui/tooltip";
import { useEditor, useEditorStore } from "~/editor/use-editor-store";

export function TopologyCheck({ isLoading }: { isLoading?: boolean }) {
  const store = useEditorStore();
  const isPlayMode = useEditor((s) => s.isPlayMode);
  return (
    <Tooltip>
      <TooltipTrigger>
        <ToolbarButton
          aria-label="Topology check"
          disabled={isLoading || isPlayMode}
          onClick={() =>
            store.getState().actions.setTopologyInspection({
              activeIssueId: null,
              activeCheckId: null,
              previewIssueId: null,
              showBounds: false,
            })
          }
        >
          <CheckIcon />
        </ToolbarButton>
      </TooltipTrigger>
      <TooltipContent side="bottom">Topology check</TooltipContent>
    </Tooltip>
  );
}

