import guide from "../../public/llms.txt?raw";
import generation from "../../public/ai/level-generation.md?raw";
import tracing from "../../public/ai/image-to-polygons.md?raw";
import samples from "../../public/ai/reference-samples.txt?raw";
import { internalLevels } from "~/levels/internal-levels";

function escapeHtml(value: string) {
  return value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");
}

export function loader() {
  const references = internalLevels.map(({ number, title }) =>
    `<li><a href="/ai/internals/${number}.json">Internal ${number}: ${escapeHtml(title)} — JSON</a> · <a href="/ai/internals/${number}.png">PNG preview</a></li>`,
  ).join("");
  const sections = [["Bear Editor AI guide", guide], ["Level generation", generation], ["Image to polygons", tracing], ["Nine complete reference levels", samples]]
    .map(([title, body]) => `<section><h2>${escapeHtml(title)}</h2><pre>${escapeHtml(body)}</pre></section>`).join("");
  return new Response(`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Bear Editor AI guide and Elasto Mania level references</title><meta name="description" content="Elasto Mania level design instructions and actual geometry and previews for all 54 internal levels."><link rel="canonical" href="https://beareditor.com/ai-guide"><style>body{font:16px/1.5 system-ui,sans-serif;max-width:80ch;margin:2rem auto;padding:0 1rem}pre{white-space:pre-wrap;overflow-wrap:anywhere;font:inherit}li{margin:.25rem 0}</style></head><body><main><h1>Bear Editor AI documentation and internal level references</h1><p><a href="/">Open Bear Editor</a> · <a href="/llms.txt">Canonical text guide</a> · <a href="/ai/reference-samples.txt">Download reference collection</a></p><h2>All 54 internal levels</h2><ul>${references}</ul>${sections}</main></body></html>`, { headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-cache, max-age=0, must-revalidate", "Netlify-CDN-Cache-Control": "no-store" } });
}
