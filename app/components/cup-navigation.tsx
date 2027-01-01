import { useNavigate } from "react-router";
import { getLevelSnapshot } from "~/editor/editor-store";
import { useEditorStore } from "~/editor/use-editor-store";
import { setCupCurrentLevel } from "~/editor/cup/current-level";
import { ToolButton } from "~/components/tool-button";
import cupLogo from "~/assets/bear-cup.png";

export function CupNavigation({ disabled }: { disabled?: boolean }) {
  const navigate = useNavigate();
  const store = useEditorStore();
  return (
    <ToolButton name="Edit current level in Cup" disabled={disabled} onClick={() => {
      setCupCurrentLevel(getLevelSnapshot(store.getState()));
      void navigate("/cup/current");
    }}>
      <img
        src={cupLogo}
        alt=""
        draggable={false}
        className="size-8 object-contain"
      />
    </ToolButton>
  );
}
