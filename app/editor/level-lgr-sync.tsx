import { useEffect } from "react";
import { useEditor } from "./use-editor-store";
import { useLgrAssets } from "~/components/use-lgr-assets";

export function LevelLgrSync() {
  const levelLgrName = useEditor((state) => state.lgr);
  const { selectLgr } = useLgrAssets();

  useEffect(
    function syncLgrWithLevel() {
      void selectLgr(levelLgrName || "default");
    },
    [levelLgrName, selectLgr],
  );

  return null;
}
