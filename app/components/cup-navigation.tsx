import { useNavigate } from "react-router";
import { ToolButton } from "~/components/tool-button";
import cupLogo from "~/assets/bear-cup.png";

export function CupNavigation() {
  const navigate = useNavigate();
  return (
    <ToolButton name="Bear Cup" onClick={() => void navigate("/cup")}>
      <img
        src={cupLogo}
        alt=""
        draggable={false}
        className="size-8 object-contain"
      />
    </ToolButton>
  );
}
