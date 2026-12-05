import { LgrAssets } from "~/components/lgr-assets";
import { EditorEngine } from "~/editor/edit-mode/engine/editor-engine";
import { Texture } from "~/editor/elma-types";
import type { ImageExportOptions } from "~/editor/helpers/image-export";
import type { LevelRenderInput } from "./level-render";

export async function renderBearLevelPreview(input: LevelRenderInput) {
  const assets = new LgrAssets();
  let engine: EditorEngine | undefined;
  try {
    await assets.load();
    const canvas = document.createElement("canvas");
    canvas.width = 1100;
    canvas.height = 720;
    engine = new EditorEngine(canvas, {
      readOnly: true,
      lgrAssets: assets,
      initialDocument: {
        level: {
          ...input.selection,
          ...(input.flat ? { polygons: input.selection.polygons.filter((polygon) => !polygon.grass), pictures: [] } : {}),
          levelName: "",
          lgr: "default",
          ground: input.ground || Texture.Ground,
          sky: input.sky || Texture.Sky,
          start: input.start ?? { x: 0, y: 0 },
        },
        origin: { kind: "default", label: "", canOverwrite: false },
      },
    });
    const snapshot = engine.createImageExport({ includeStart: !!input.start, flat: input.flat });
    const options: ImageExportOptions = {
      appearance: input.appearance === "game" ? "game" : "shown",
      area: "level",
      scale: 1,
    };
    const { width, height } = snapshot.dimensions(options);
    const image = await snapshot.toBlob({
      ...options,
      scale: Math.min(1, 960 / width, 640 / height),
    });
    return await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = () => reject(reader.error);
      reader.readAsDataURL(image);
    });
  } finally {
    engine?.destroy();
    assets.destroy();
  }
}
