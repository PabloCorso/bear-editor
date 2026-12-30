import { useNavigate } from "react-router";
import { ToolButton } from "~/components/tool-button";
import { Logo } from "~/components/logo";
import cupLogo from "~/assets/bear-cup.png";

export function CupNavigation({
  returnToEditor = false,
}: {
  returnToEditor?: boolean;
}) {
  const navigate = useNavigate();
  return (
    <ToolButton
      name={returnToEditor ? "Bear Editor" : "Bear Cup"}
      onClick={() => void navigate(returnToEditor ? "/" : "/cup")}
    >
      {returnToEditor ? (
        <Logo />
      ) : (
        <img
          src={cupLogo}
          alt=""
          draggable={false}
          className="size-8 object-contain"
        />
      )}
    </ToolButton>
  );
}
