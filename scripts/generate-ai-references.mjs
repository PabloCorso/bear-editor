// Generate static AI references from bundled levels using the existing parser,
// clipboard serializer and browser image exporter. Run manually only when reference assets change.
import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import process from "node:process";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { build, createServer, preview } from "vite";
import tsconfigPaths from "vite-tsconfig-paths";

const output = resolve("public/ai/internals");
const origin = "https://beareditor.com";
const temp = await mkdtemp(resolve("node_modules/.ai-reference-"));
const entry = resolve(temp, "index.html");
const bundle = resolve(temp, "dist");
// Bundle the existing renderer directly: no React Router route or hydration.
const config = { configFile: false, root: process.cwd(), plugins: [tsconfigPaths()] };
const server = await createServer({ ...config, server: { middlewareMode: true }, appType: "custom" });
let browser;
let staticServer;
try {
  await writeFile(entry, '<html><body><script type="module" src="../../scripts/ai-reference-renderer.ts"></script></body></html>');
  await build({ configFile: false, root: temp, publicDir: false, resolve: { alias: { "~": resolve("app") } }, build: { outDir: bundle, emptyOutDir: true } });
  staticServer = await preview({ configFile: false, root: temp, publicDir: false, build: { outDir: bundle }, preview: { host: "127.0.0.1", port: 0 } });
  const address = staticServer.httpServer.address();
  assert(address && typeof address !== "string");
  const { internalLevels } = await server.ssrLoadModule("/app/levels/internal-levels.ts");
  const { editorLevelFromBuffer } = await server.ssrLoadModule("/app/editor/helpers/level-parser.ts");
  const { clipboardToJson, parseClipboard } = await server.ssrLoadModule("/app/editor/edit-mode/tools/selection-clipboard.ts");
  const { launchRenderer } = await server.ssrLoadModule("/app/levels/level-preview.server.ts");
  assert.equal(internalLevels.length, 54);
  await mkdir(output, { recursive: true });
  browser = await launchRenderer({ timeout: 60_000, protocolTimeout: 120_000 });
  const page = await browser.newPage();
  page.on("pageerror", (error) => console.error("Preview page:", error));
  const response = await page.goto("http://127.0.0.1:" + address.port + "/", { timeout: 30000 });
  assert(response?.ok(), "Preview page did not load");
  await page.waitForFunction(() => typeof window.renderBearLevelPreview === "function", { timeout: 15000, polling: 250 });
  const links = [];
  for (const { number, title, assetName } of internalLevels) {
    const bytes = await readFile(resolve("app/assets/lev", assetName + ".lev"));
    const level = await editorLevelFromBuffer(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength));
    const data = clipboardToJson({ ...level, pasteStart: level.start });
    assert(parseClipboard(data), "Invalid clipboard for internal " + number);
    if (number === 1) {
      const guide = await readFile("public/llms.txt", "utf8");
      const examples = [...guide.matchAll(/\x60\x60\x60json\n([\s\S]*?)\n\x60\x60\x60/g)];
      assert.equal(examples.length, 1);
      const example = JSON.parse(examples[0][1]);
      for (const key of ["pasteStart", "polygons", "apples", "flowers", "killers"]) {
        assert.deepEqual(example[key], data[key] ?? [], "Warm Up example differs: " + key);
      }
    }
    const uri = await page.evaluate((input) => window.renderBearLevelPreview(input), {
      selection: { polygons: level.polygons, apples: level.apples, flowers: level.flowers, killers: level.killers, pictures: [] },
      start: level.start,
      appearance: "editor",
      flat: true,
    });
    const prefix = "data:image/png;base64,";
    assert(uri.startsWith(prefix), "Invalid preview for internal " + number);
    const png = Buffer.from(uri.slice(prefix.length), "base64");
    assert.equal(png.subarray(0, 8).toString("hex"), "89504e470d0a1a0a");
    assert(png.readUInt32BE(16) > 0 && png.readUInt32BE(20) > 0);
    await writeFile(resolve(output, number + ".json"), JSON.stringify(data) + "\n");
    await writeFile(resolve(output, number + ".png"), png);
    links.push("- " + number + ". " + title + ": [PNG](" + origin + "/ai/internals/" + number + ".png) · [JSON](" + origin + "/ai/internals/" + number + ".json)");
    console.log("Generated internal " + number + " — " + title);
  }
  const catalogue = "# Internal level references\n\nAll 54 bundled Elma internals. JSON is directly pasteable, including the start, original geometry, objects and decorative pictures. PNGs show collision geometry and object centers only. Use the JSON for exact coordinates and the preview for composition.\n\n" + links.join("\n") + "\n";
  assert.equal(await readFile("public/ai/references.md", "utf8"), catalogue, "Catalogue is out of sync with bundled levels");
  for (const name of ["level-generation.md", "image-to-polygons.md", "references.md"]) {
    await readFile(resolve("public/ai", name));
  }
} finally {
  try {
    await browser?.close();
  } finally {
    try {
      if (staticServer) await new Promise((done, reject) => staticServer.httpServer.close((error) => error ? reject(error) : done()));
      await server.close();
    } finally {
      await rm(temp, { recursive: true, force: true });
    }
  }
}
