import { useEffect } from "react";
import { renderBearLevelPreview } from "~/levels/level-render.client";

export default function LevelRenderPage() {
  useEffect(() => {
    window.renderBearLevelPreview = renderBearLevelPreview;
    return () => {
      delete window.renderBearLevelPreview;
    };
  }, []);

  return null;
}
