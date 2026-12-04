import type { Route } from "./+types/level-reference";
import { clipboardToJson } from "~/editor/edit-mode/tools/selection-clipboard";
import type { EditorLevel } from "~/editor/elma-types";
import { editorLevelFromBuffer } from "~/editor/helpers/level-parser";
import {
  getElmaOnlineLevelDownloadUrl,
  parseElmaOnlineLevelId,
} from "~/levels/elma-online-levels";
import { internalLevels, resolveInternalLevel } from "~/levels/internal-levels";
import { parsePreviewAppearance } from "~/levels/level-render";

const builtinAssets = import.meta.glob<string>("../assets/lev/QWQUU*.lev", {
  eager: true,
  import: "default",
  query: "?url&inline",
});

const cacheHeaders = { "Cache-Control": "public, max-age=300" };

function referenceLinks(requestUrl: string, source: string, id: number) {
  const resource = `/api/levels/${source}/${id}`;
  return {
    dataUrl: new URL(resource, requestUrl).href,
    previewUrl: new URL(`${resource}/preview.png`, requestUrl).href,
    editorUrl: new URL(
      source === "internal" ? `/internal/${id}` : `/level/${id}`,
      requestUrl,
    ).href,
  };
}

export async function loader({ params, request }: Route.LoaderArgs) {
  const { source, reference, output } = params;
  const notFound = () =>
    Response.json({ error: "Level not found." }, { status: 404 });
  if (output && output !== "preview.png") return notFound();
  if (source === "internal" && !reference) {
    return Response.json(
      {
        levels: internalLevels.map((level) => ({
          ...level,
          ...referenceLinks(request.url, source, level.number),
        })),
      },
      { headers: cacheHeaders },
    );
  }
  if (!reference) return notFound();

  let id: number;
  let level: EditorLevel;
  let title: string;
  if (source === "internal") {
    const internal = resolveInternalLevel(reference);
    if (!internal) return notFound();
    const asset = builtinAssets[`../assets/lev/${internal.assetName}.lev`];
    if (!asset) return notFound();
    const response = await fetch(asset);
    level = await editorLevelFromBuffer(await response.arrayBuffer());
    id = internal.number;
    title = internal.title;
  } else if (source === "elma-online") {
    const parsed = parseElmaOnlineLevelId(reference);
    if (parsed === null) return notFound();
    id = parsed;
    try {
      const response = await fetch(getElmaOnlineLevelDownloadUrl(id), {
        signal: AbortSignal.timeout(10_000),
      });
      if (response.status === 404) return notFound();
      if (!response.ok) throw new Error("Level download failed.");
      level = await editorLevelFromBuffer(await response.arrayBuffer());
    } catch {
      return Response.json(
        { error: "Unable to load the level from Elma Online." },
        { status: 502 },
      );
    }
    title = level.levelName || `Level ${id}`;
  } else {
    return notFound();
  }

  if (output === "preview.png") {
    const appearance = parsePreviewAppearance(
      new URL(request.url).searchParams.get("appearance") ?? undefined,
    );
    if (!appearance)
      return Response.json(
        { error: "Appearance must be editor or game." },
        { status: 400 },
      );
    const { levelPreviewResponse } =
      await import("~/levels/level-preview.server");
    return levelPreviewResponse(
      request.url,
      {
        selection: {
          polygons: level.polygons,
          apples: level.apples,
          killers: level.killers,
          flowers: level.flowers,
          pictures: level.pictures,
        },
        start: level.start,
        ground: level.ground,
        sky: level.sky,
        appearance,
      },
      cacheHeaders["Cache-Control"],
    );
  }

  return Response.json(
    {
      source,
      id,
      title,
      lgr: level.lgr,
      ground: level.ground,
      sky: level.sky,
      start: [level.start.x, level.start.y],
      selection: clipboardToJson(level),
      ...referenceLinks(request.url, source, id),
    },
    { headers: cacheHeaders },
  );
}
