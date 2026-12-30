import { CaretRightIcon, XIcon } from "@phosphor-icons/react/dist/ssr";
import { ToolButton } from "~/components/tool-button";
import {
  useEditorActions,
  useEditorIsPlayMode,
  useEditorStore,
} from "~/editor/use-editor-store";

export function PlayModeControl({ disabled }: { disabled?: boolean }) {
  const { startPlayMode, stopPlayMode } = useEditorActions();
  const store = useEditorStore();
  const isPlayMode = useEditorIsPlayMode();

  return (
    <ToolButton
      name={isPlayMode ? "Stop play mode" : "Play mode"}
      shortcut={isPlayMode ? "Escape" : "Enter"}
      disabled={disabled}
      onClick={
        isPlayMode
          ? stopPlayMode
          : () => {
              if (!store.getState().actions.getActiveTool()?.isInteracting?.())
                startPlayMode();
            }
      }
    >
      {isPlayMode ? <XIcon /> : <CaretRightIcon weight="fill" />}
    </ToolButton>
  );
}
