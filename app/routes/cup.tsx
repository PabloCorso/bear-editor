import { Navigate, useParams } from "react-router";
import { TooltipProvider } from "~/components/ui/tooltip";
import { LgrAssetsProvider } from "~/components/use-lgr-assets";
import { EditorProvider } from "~/editor/use-editor-store";
import { EditorDocumentGuardProvider } from "~/editor/session/document-guard";
import { CupEditor } from "~/editor/cup/cup-editor";
import { CUP_TOOL_ID } from "~/editor/cup/block-tool";

export function meta() {
  return [{ title: "Bear Cup" }];
}

export default function CupPage() {
  const { event } = useParams();
  if (event === undefined) return <Navigate to="/cup/events/1" replace />;
  if (event !== "1") return <Navigate to="/cup/events/1" replace />;
  return (
    <TooltipProvider>
      <LgrAssetsProvider>
        <EditorProvider
          initialToolId={CUP_TOOL_ID}
          preferencesKey="bear-cup-preferences"
        >
          <EditorDocumentGuardProvider>
            <div className="cup-editor flex h-[100dvh]">
              <CupEditor eventId={Number(event)} />
            </div>
          </EditorDocumentGuardProvider>
        </EditorProvider>
      </LgrAssetsProvider>
    </TooltipProvider>
  );
}
