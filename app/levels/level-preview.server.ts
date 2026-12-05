import chromium from "@sparticuz/chromium";
import puppeteer from "puppeteer-core";
import { calculateBoundingBox } from "~/editor/helpers/level-helpers";
import { levelRenderPath, type LevelRenderInput } from "./level-render";

const chromeOnMac =
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
let bundledExecutable: Promise<string> | undefined;

function getRendererUrl(requestUrl: string) {
  const deployUrl = import.meta.env.BEAR_DEPLOY_URL;
  if (deployUrl) return new URL(levelRenderPath, deployUrl);

  const url = new URL(requestUrl);
  const isLoopback = ["127.0.0.1", "localhost", "[::1]"].includes(url.hostname);
  return new URL(
    levelRenderPath,
    isLoopback ? url.origin : "https://beareditor.com",
  );
}

export async function launchRenderer({ timeout = 12_000, protocolTimeout = 18_000 } = {}) {
  const localPath =
    process.env.BEAR_PREVIEW_CHROME_PATH ||
    (process.platform === "darwin" ? chromeOnMac : undefined);
  if (localPath) {
    return puppeteer.launch({
      executablePath: localPath,
      headless: true,
      args: [
        ...(process.env.CI ? ["--no-sandbox", "--disable-setuid-sandbox"] : []),
        "--use-gl=angle",
        "--use-angle=swiftshader",
        "--enable-unsafe-swiftshader",
      ],
      timeout,
      protocolTimeout,
    });
  }

  bundledExecutable ??= chromium.executablePath().catch((error: unknown) => {
    bundledExecutable = undefined;
    throw error;
  });
  return puppeteer.launch({
    executablePath: await bundledExecutable,
    headless: "shell",
    args: chromium.args.filter(
      (arg) =>
        arg !== "--disable-web-security" &&
        arg !== "--allow-running-insecure-content",
    ),
    timeout,
    protocolTimeout,
  });
}

async function renderPng(rendererUrl: URL, input: LevelRenderInput) {
  const browser = await launchRenderer();
  try {
    const page = await browser.newPage();
    await page.setRequestInterception(true);
    page.on("request", (request) => {
      const url = new URL(request.url());
      if (url.origin === rendererUrl.origin || url.protocol === "data:") {
        void request.continue();
      } else {
        void request.abort();
      }
    });
    const response = await page.goto(rendererUrl.href, { timeout: 15_000 });
    if (!response?.ok())
      throw new Error("The level rendering page did not load.");
    await page.waitForFunction(
      () => typeof window.renderBearLevelPreview === "function",
      { timeout: 8_000 },
    );
    const data = await page.evaluate(
      (level) => window.renderBearLevelPreview!(level),
      input,
    );
    const prefix = "data:image/png;base64,";
    if (!data.startsWith(prefix))
      throw new Error("The exporter did not return a PNG.");
    return new Uint8Array(Buffer.from(data.slice(prefix.length), "base64"))
      .buffer;
  } finally {
    await browser.close();
  }
}

export async function levelPreviewResponse(
  requestUrl: string,
  input: LevelRenderInput,
  cacheControl = "no-store",
) {
  const { selection, start } = input;
  const { minX, minY, maxX, maxY } = calculateBoundingBox({
    ...selection,
    killers: [
      ...selection.killers,
      ...selection.pictures.map(({ position }) => position),
    ],
    start,
  });
  if (![minX, minY, maxX - minX, maxY - minY].every(Number.isFinite)) {
    return Response.json(
      { error: "This level has no renderable bounds." },
      { status: 422 },
    );
  }

  try {
    const image = await renderPng(getRendererUrl(requestUrl), input);
    return new Response(image, {
      headers: { "Content-Type": "image/png", "Cache-Control": cacheControl },
    });
  } catch (error) {
    console.error("Level preview rendering failed", error);
    return Response.json(
      { error: "Unable to render the level preview." },
      { status: 503 },
    );
  }
}
