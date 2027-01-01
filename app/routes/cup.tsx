import { Navigate, useLocation, useParams } from "react-router";
import { TooltipProvider } from "~/components/ui/tooltip";
import { LgrAssetsProvider } from "~/components/use-lgr-assets";
import { ErrorPage } from "~/components/error-page";
import { CupEditor } from "~/editor/cup/cup-editor";
import { cupEvents, type CupSource } from "~/editor/cup/event-definitions";
import { parseInternalLevelNumber } from "~/levels/internal-levels";
import { parseElmaOnlineLevelId } from "~/levels/elma-online-levels";

export function meta() {
  return [{ title: "Bear Cup" }];
}

export default function CupPage() {
  const { event, number, id } = useParams();
  const { pathname: rawPathname, key } = useLocation();
  const pathname = rawPathname.replace(/\/+$/, "");
  let source: CupSource;
  if (pathname === "/cup/current") {
    source = { kind: "current", id: 0 };
  } else if (pathname.startsWith("/cup/internal")) {
    if (number === undefined) return <Navigate to="/cup/internal/1" replace />;
    const parsed = parseInternalLevelNumber(number);
    if (parsed === null) return <ErrorPage heading="Page not found" openEditor />;
    if (number !== String(parsed)) return <Navigate to={`/cup/internal/${parsed}`} replace />;
    source = { kind: "internal", id: parsed };
  } else if (id !== undefined) {
    const parsed = parseElmaOnlineLevelId(id);
    if (parsed === null) return <ErrorPage heading="Page not found" openEditor />;
    source = { kind: "online", id: parsed };
  } else {
    const definition = cupEvents.find(({ id }) => String(id) === event);
    if (!definition) {
      const parsed = event && parseInternalLevelNumber(event);
      return <Navigate to={parsed ? `/cup/internal/${parsed}` : "/cup/events/1"} replace />;
    }
    source = { kind: "event", id: definition.id };
  }
  return (
    <TooltipProvider>
      <LgrAssetsProvider>
        <div className="cup-editor flex h-[100dvh]">
          <CupEditor key={`${source.kind}-${source.id}-${key}`} source={source} />
        </div>
      </LgrAssetsProvider>
    </TooltipProvider>
  );
}
