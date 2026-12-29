import { useLocation } from "react-router";
import { TooltipProvider } from "~/components/ui/tooltip";
import { LgrAssetsProvider } from "~/components/use-lgr-assets";
import { TemplateEditor } from "~/template-editor/template-editor";
import type { EditorLevel } from "~/editor/elma-types";

export const meta = () => [{ title: "Bear Templates" }];
export default function Templates() {
  const location = useLocation();
  const state = location.state as {
    level?: EditorLevel;
    includeStart?: boolean;
  } | null;
  return (
    <TooltipProvider>
      <LgrAssetsProvider>
        <TemplateEditor
          initialLevel={state?.level}
          includeStart={state?.includeStart}
        />
      </LgrAssetsProvider>
    </TooltipProvider>
  );
}
