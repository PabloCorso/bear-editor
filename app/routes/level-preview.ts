import type { Route } from "./+types/level-preview";
import {
  parseClipboard,
  parsePosition,
} from "~/editor/edit-mode/tools/selection-clipboard";
import type { Position } from "~/editor/elma-types";
import {
  parsePreviewAppearance,
  type PreviewAppearance,
} from "~/levels/level-render";

const maxBodyBytes = 2 * 1024 * 1024;

function draftTooLarge() {
  return Response.json(
    { error: "Draft previews accept up to 2 MB of JSON." },
    { status: 413 },
  );
}

export function loader() {
  return Response.json(
    { error: "Send a POST request with the draft JSON." },
    { status: 405, headers: { Allow: "POST" } },
  );
}

export async function action({ request }: Route.ActionArgs) {
  if (request.method !== "POST") return loader();
  if (
    request.headers.get("Content-Type")?.split(";")[0].trim().toLowerCase() !==
    "application/json"
  ) {
    return Response.json(
      { error: "Send the draft as application/json." },
      { status: 415 },
    );
  }
  if (Number(request.headers.get("Content-Length")) > maxBodyBytes)
    return draftTooLarge();
  const reader = request.body?.getReader();
  if (!reader)
    return Response.json({ error: "The draft is empty." }, { status: 400 });

  let text = "";
  let bytes = 0;
  const decoder = new TextDecoder();
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > maxBodyBytes) return draftTooLarge();
      text += decoder.decode(value, { stream: true });
    }
  } finally {
    reader.releaseLock();
  }

  let data: unknown;
  let start: Position | undefined;
  let appearance: PreviewAppearance | undefined;
  try {
    data = JSON.parse(text + decoder.decode());
    if (!data || typeof data !== "object" || !("selection" in data)) {
      throw new Error();
    }
    if ("start" in data) start = parsePosition(data.start);
    appearance = parsePreviewAppearance(
      "appearance" in data ? data.appearance : undefined,
    );
  } catch {
    return Response.json(
      { error: "Provide a selection and an optional [x, y] start." },
      { status: 400 },
    );
  }
  if (!appearance)
    return Response.json(
      { error: "Appearance must be editor or game." },
      { status: 400 },
    );
  const selection = parseClipboard(data.selection);
  if (!selection)
    return Response.json(
      { error: "The selection is empty or invalid." },
      { status: 400 },
    );
  const { levelPreviewResponse } =
    await import("~/levels/level-preview.server");
  return levelPreviewResponse(request.url, {
    selection,
    start: selection.pasteStart ?? start,
    appearance,
  });
}
