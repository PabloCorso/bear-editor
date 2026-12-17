import { useCallback, useState } from "react";
import { Outlet, useLocation, useMatch, useNavigate } from "react-router";
import type { InitialLevelSource } from "~/editor/edit-mode/editor-view";
import {
  getInternalLevelAssetName,
  getInternalLevelName,
  parseInternalLevelNumber,
} from "~/levels/internal-levels";
import { parseElmaOnlineLevelId } from "~/levels/elma-online-levels";
import { EditorPage } from "./home";

function getInitialLevelSource(
  internal: string | undefined,
  online: string | undefined,
): InitialLevelSource | undefined {
  if (internal !== undefined) {
    const number = parseInternalLevelNumber(internal);
    if (number !== null && internal === String(number)) {
      return {
        kind: "builtin",
        name: getInternalLevelAssetName(number),
        displayName: getInternalLevelName(number),
      };
    }
  }

  if (online !== undefined) {
    const id = parseElmaOnlineLevelId(online);
    if (id !== null) return { kind: "elma-online", id };
  }
}

type EditorEntry = {
  pathname: string;
  key: string;
  source?: InitialLevelSource;
};

export default function EditorLayout() {
  const location = useLocation();
  const navigate = useNavigate();
  const internal = useMatch("/internal/:number")?.params.number;
  const online = useMatch("/level/:id")?.params.id;
  const source = getInitialLevelSource(internal, online);
  const isHome = location.pathname === "/";
  const [entry, setEntry] = useState<EditorEntry>(() => ({
    pathname: location.pathname,
    key: location.key,
    source,
  }));

  if (entry.pathname !== location.pathname) {
    // Preserve the mounted editor only for its own successful URL handoff.
    const preserve =
      isHome && location.state?.loadedLevelEntry === entry.key;
    setEntry(
      preserve
        ? { ...entry, pathname: location.pathname }
        : { pathname: location.pathname, key: location.key, source },
    );
  }

  const handleInitialLevelLoaded = useCallback(() => {
    void navigate("/", {
      replace: true,
      state: { loadedLevelEntry: entry.key },
    });
  }, [entry.key, navigate]);

  // Desktop aliases and invalid parameters are handled by the child route.
  if (!isHome && !source) return <Outlet />;

  return (
    <>
      <EditorPage
        key={entry.key}
        initialLevel={entry.source}
        onInitialLevelLoaded={source ? handleInitialLevelLoaded : undefined}
      />
      <Outlet />
    </>
  );
}
