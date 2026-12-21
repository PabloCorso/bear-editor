import compressedDefaultLgr from "virtual:bear-compressed-default-lgr";
import defaultLgr from "../assets/lgr/Default.lgr?url";
import { decodeLgrSpritePixels } from "~/editor/helpers/pcx-loader";
import { Clip, ElmaLGR, Mask, type AppleAnimation } from "~/editor/elma-types";
import { isColorSpriteName, standardSprites } from "./standard-sprites";
import type { DecodedLgrSprite, WorkerResponse } from "./lgr-assets.worker";

type LoadedSprite = {
  declaration?: DecodedLgrSprite["declaration"];
  bitmap?: ImageBitmap;
  pixels: Uint8ClampedArray<ArrayBuffer>;
  width: number;
  height: number;
  src?: string;
};

const SPRITE_LOAD_FRAME_BUDGET_MS = 8;

// Fetch bytes early without decoding or overriding a user's custom LGR.
let defaultLgrRequest: Promise<ArrayBuffer> | undefined;

export function prefetchDefaultLgr() {
  if (!defaultLgrRequest) {
    defaultLgrRequest = fetchBundledLgr().catch((error: unknown) => {
      defaultLgrRequest = undefined;
      throw error;
    });
  }
  return defaultLgrRequest;
}

async function fetchBundledLgr() {
  // Electron serves this asset from disk. On the web, Netlify serves the
  // original binary without HTTP compression.
  if (compressedDefaultLgr && typeof DecompressionStream === "function") {
    try {
      const response = await fetch(compressedDefaultLgr);
      if (response.ok && response.body) {
        const stream = response.body.pipeThrough(
          new DecompressionStream("gzip"),
        );
        return await new Response(stream).arrayBuffer();
      }
    } catch {
      // The original asset also works when the compressed request fails.
    }
  }
  const response = await fetch(defaultLgr);
  if (!response.ok) throw new Error("Could not download default LGR");
  return response.arrayBuffer();
}

export class LgrAssets {
  private ready = false;
  private lgrSprites: Record<string, LoadedSprite> = Object.create(null);
  private maskedPreviewUrls = new Map<string, string>();
  private loadPromise: Promise<void> | null = null;
  readonly name: string;
  readonly levelName: string;

  constructor(name = "Default.lgr", levelName = "default") {
    this.name = name;
    this.levelName = levelName;
  }

  async load() {
    if (this.ready) return;
    if (this.loadPromise) return this.loadPromise;

    this.loadPromise = this.loadDefaultLgr().finally(() => {
      this.loadPromise = null;
    });
    return this.loadPromise;
  }

  private async loadDefaultLgr() {
    const buf = await prefetchDefaultLgr();
    await this.loadFromBytes(buf);
  }

  async loadFromBytes(data: ArrayBuffer) {
    if (this.ready) return;
    try {
      const sprites = await decodeLgrSprites(data);
      await this.loadDecodedSprites(sprites);
      this.ready = true;
    } catch (error) {
      this.destroy();
      this.ready = false;
      throw error;
    }
  }

  private normalizeName(name: string) {
    return name
      .trim()
      .toLowerCase()
      .replace(/\.pcx$/, "");
  }

  private async loadDecodedSprites(sprites: DecodedLgrSprite[]) {
    const canCreateBitmapsOnDemand =
      typeof OffscreenCanvas !== "undefined" &&
      typeof OffscreenCanvas.prototype.transferToImageBitmap === "function" &&
      new OffscreenCanvas(1, 1).getContext("2d") !== null;
    let lastYieldTime = getNow();
    for (const sprite of sprites) {
      if (this.lgrSprites[sprite.name]) continue;
      const loaded: LoadedSprite = sprite;
      // Grass is resampled by Canvas 2D. Keep the same bitmap source for
      // that path so browser filtering produces the same pixels.
      const isGrass = /^q(?:grass$|up_|down_)/.test(sprite.name);
      if (!canCreateBitmapsOnDemand || isGrass) {
        loaded.bitmap = await createImageBitmap(
          new ImageData(sprite.pixels, sprite.width, sprite.height),
        );
        if (getNow() - lastYieldTime >= SPRITE_LOAD_FRAME_BUDGET_MS) {
          await yieldToBrowser();
          lastYieldTime = getNow();
        }
      }
      this.lgrSprites[sprite.name] = loaded;
    }
  }

  // Rendering and hit testing use synchronous sprite lookups. Keep the decoded
  // pixels for previews and make the drawable bitmap when a caller needs it.
  private getBitmap(sprite: LoadedSprite): ImageBitmap {
    if (!sprite.bitmap) {
      const canvas = new OffscreenCanvas(sprite.width, sprite.height);
      const context = canvas.getContext("2d");
      if (!context) throw new Error("Could not create sprite bitmap");
      context.putImageData(
        new ImageData(sprite.pixels, sprite.width, sprite.height),
        0,
        0,
      );
      sprite.bitmap = canvas.transferToImageBitmap();
    }
    return sprite.bitmap;
  }

  getSprites() {
    return Object.fromEntries(this.getSpriteEntries());
  }

  getSpriteEntries() {
    return Object.entries(this.lgrSprites).map(
      ([name, sprite]) => [name, this.getBitmap(sprite)] as const,
    );
  }

  getSprite(name: string) {
    const sprite = this.lgrSprites[this.normalizeName(name)];
    return sprite ? this.getBitmap(sprite) : null;
  }

  getSpritePixels(name: string) {
    const normName = this.normalizeName(name);
    const sprite = this.lgrSprites[normName];
    if (!sprite) return null;

    return {
      pixels: sprite.pixels,
      width: sprite.width,
      height: sprite.height,
    };
  }

  getSpritePreview(name: string) {
    const normName = this.normalizeName(name);
    const sprite = this.lgrSprites[normName];
    if (!sprite) return undefined;
    if (sprite.src) return sprite.src;

    sprite.src = createImageUrlFromRgba({
      width: sprite.width,
      height: sprite.height,
      pixels: sprite.pixels,
    });
    return sprite.src;
  }

  getKuskiSprites() {
    const kuskiSprites: Record<string, ImageBitmap> = {};
    for (const partName of standardSprites.kuski) {
      const sprite = this.getSprite(partName);
      if (sprite) {
        kuskiSprites[partName] = sprite;
      }
    }
    return kuskiSprites;
  }

  getAppleSprite(animation: AppleAnimation) {
    const sprites = this.getAppleSpriteEntries();
    if (sprites.length === 0) return null;

    const index = (animation - 1) % sprites.length;
    const entry = sprites[index];
    return entry ? this.getBitmap(entry.sprite) : null;
  }

  getAppleSpritePreview(animation: AppleAnimation) {
    const sprites = this.getAppleSpriteEntries();
    if (sprites.length === 0) return undefined;

    const index = (animation - 1) % sprites.length;
    const sprite = sprites[index]?.sprite;
    if (!sprite) return undefined;
    if (sprite.src) return sprite.src;

    sprite.src = createImageUrlFromRgba({
      width: sprite.width,
      height: sprite.height,
      pixels: sprite.pixels,
    });
    return sprite.src;
  }

  getAppleAnimationOptions(): AppleAnimation[] {
    // Animation IDs index the ordered sprite list, including when custom LGRs
    // skip a QFood filename. Keep both classic animation choices available.
    return Array.from(
      { length: Math.max(2, this.getAppleSpriteEntries().length) },
      (_, index) => (index + 1) as AppleAnimation,
    );
  }

  getKillerSprite() {
    return this.getSprite("qkiller");
  }

  getFlowerSprite() {
    return this.getSprite("qexit");
  }

  private getDeclaredPictures() {
    const pictures = new Map<
      string,
      (typeof standardSprites.pictures)[number]
    >();
    for (const [name, sprite] of Object.entries(this.lgrSprites)) {
      const declaration = sprite.declaration;
      if (
        declaration?.pictureType !== 100 ||
        /^(q[12]|qfood|qup_|qdown_|qgrass$|qkiller$|qexit$|qflag$|qframe$|qcolors$)/i.test(
          name,
        )
      )
        continue;
      pictures.set(name, {
        name,
        distance: declaration.distance,
        clip: declaration.clipping as Clip,
      });
    }
    return [...pictures.values()];
  }

  getPictures(includeMissing = false) {
    const declared = this.getDeclaredPictures().filter(
      (picture) => !isColorSpriteName(picture.name),
    );
    const pictures = new Map(standardSprites.pictures.map((p) => [p.name, p]));
    const extended = declared.some((p) => !pictures.has(p.name));
    for (const picture of declared) pictures.set(picture.name, picture);
    const entries = [...pictures.values()].filter(
      (picture) => includeMissing || this.lgrSprites[picture.name],
    );
    return extended
      ? entries.sort((left, right) => left.name.localeCompare(right.name))
      : entries;
  }

  getPicturePreview(preferred?: string) {
    const pictures = this.getPictures();
    const name = (
      pictures.find((picture) => picture.name === preferred) ?? pictures[0]
    )?.name;
    return name ? this.getSpritePreview(name) : undefined;
  }

  getPictureSprites(includeMissing = false) {
    return this.getPictures(includeMissing).map((picture) => ({
      picture,
      sprite: this.getSprite(picture.name),
      src: this.getSpritePreview(picture.name),
    }));
  }

  hasExtendedTextureAssets() {
    return Object.entries(this.lgrSprites).some(([name, sprite]) => {
      switch (sprite.declaration?.pictureType) {
        case 101:
          return (
            name !== "qgrass" &&
            !standardSprites.textures.some(({ texture }) => texture === name)
          );
        case 102:
          return !standardSprites.textureMasks.some((mask) => mask === name);
        default:
          return false;
      }
    });
  }

  getTextures(includeHiddenGrass = true, includeMissing = false) {
    const textures = new Map(
      standardSprites.textures.map((t) => [t.texture, t]),
    );
    for (const [name, sprite] of Object.entries(this.lgrSprites)) {
      const declaration = sprite.declaration;
      if (declaration?.pictureType !== 101) continue;
      textures.set(name, {
        texture: name,
        mask: Mask.Big,
        distance: declaration.distance,
        clip: declaration.clipping as Clip,
      });
    }
    // QGrass is a built-in sprite that need not be declared in the texture list.
    if (
      includeHiddenGrass &&
      this.lgrSprites.qgrass &&
      !textures.has("qgrass")
    ) {
      textures.set("qgrass", {
        texture: "qgrass",
        mask: Mask.Big,
        distance: 750,
        clip: Clip.Ground,
      });
    }
    const entries = [...textures.values()].filter(
      (texture) => includeMissing || this.lgrSprites[texture.texture],
    );
    // Keep the familiar classic texture order, with optional grass last.
    // Extended LGRs use names to organize their larger asset catalogs.
    return this.hasExtendedTextureAssets()
      ? entries.sort((left, right) => left.texture.localeCompare(right.texture))
      : entries;
  }

  getTexturePreview(preferred?: string, masked = false) {
    const textures = this.getTextures();
    const name = (
      textures.find((texture) => texture.texture === preferred) ?? textures[0]
    )?.texture;
    if (!name) return undefined;
    const mask = masked ? this.getTextureMasks()[0] : undefined;
    return (
      (mask ? this.getMaskedTexturePreview(name, mask) : undefined) ??
      this.getSpritePreview(name)
    );
  }

  getTextureSprites(includeHiddenGrass = true, includeMissing = false) {
    return this.getTextures(includeHiddenGrass, includeMissing).map(
      (texture) => ({
        texture,
        sprite: this.getSprite(texture.texture),
        src: this.getSpritePreview(texture.texture),
      }),
    );
  }

  getTextureMasks(includeMissing = false): string[] {
    const masks = [
      ...new Set<string>([
        // The classic default has no top mask. Offer it when the LGR includes it.
        ...standardSprites.textureMasks.filter(
          (mask) => mask !== Mask.Top || this.lgrSprites[mask],
        ),
        ...Object.entries(this.lgrSprites)
          .filter(([, sprite]) => sprite.declaration?.pictureType === 102)
          .map(([name]) => name),
      ]),
    ].filter((mask) => includeMissing || this.lgrSprites[mask]);
    return this.hasExtendedTextureAssets()
      ? masks.sort((left, right) => left.localeCompare(right))
      : masks;
  }

  getTextureMaskSprites(includeMissing = false) {
    const textureSprites = this.getTextureSprites(true, includeMissing);
    const masks = this.getTextureMasks(includeMissing);

    return textureSprites.flatMap(({ texture }) =>
      masks.map((mask) => ({
        texture,
        mask,
        maskSprite: this.getSprite(mask),
        src: this.lgrSprites[mask]
          ? this.getSpritePreview(texture.texture)
          : undefined,
        maskedSrc: this.getMaskedTexturePreview(texture.texture, mask),
      })),
    );
  }

  getColorSprites() {
    return this.getDeclaredPictures()
      .filter((picture) => isColorSpriteName(picture.name))
      .map((picture) => {
        const sprite = this.lgrSprites[picture.name];
        const pixels = sprite.pixels;
        let color = "transparent";
        let rgb: [number, number, number] = [0, 0, 0];
        for (let i = 0; i < pixels.length; i += 4) {
          if (!pixels[i + 3]) continue;
          rgb = [pixels[i]!, pixels[i + 1]!, pixels[i + 2]!];
          color = `rgb(${pixels[i]} ${pixels[i + 1]} ${pixels[i + 2]})`;
          break;
        }
        return {
          picture,
          color,
          rgb,
          width: sprite.width,
          height: sprite.height,
        };
      });
  }

  getGrassSprites() {
    const qgrass = this.getSprite("qgrass");
    const variants = Object.entries(this.lgrSprites)
      .flatMap(([name, sprite]) => {
        const match = /^(qup|qdown)_(\d+)$/i.exec(name);
        if (!match) return [];

        return [
          {
            name,
            sprite: this.getBitmap(sprite),
            isUp: match[1]?.toLowerCase() === "qup",
            sortOrder: Number(match[2]),
          },
        ];
      })
      .sort((a, b) => a.sortOrder - b.sortOrder);

    return {
      qgrass,
      variants,
    };
  }

  isReady() {
    return this.ready;
  }

  getMaskedTexturePreview(textureName: string, maskName: string) {
    const textureKey = this.normalizeName(textureName);
    const maskKey = this.normalizeName(maskName);
    const cacheKey = `${textureKey}:${maskKey}`;
    const cached = this.maskedPreviewUrls.get(cacheKey);
    if (cached) return cached;

    const texture = this.lgrSprites[textureKey];
    const mask = this.lgrSprites[maskKey];
    if (!texture || !mask) return undefined;

    const pixels = new Uint8ClampedArray(mask.width * mask.height * 4);
    for (let y = 0; y < mask.height; y += 1) {
      for (let x = 0; x < mask.width; x += 1) {
        const targetOffset = (y * mask.width + x) * 4;
        if (mask.pixels[targetOffset + 3] === 0) continue;

        const sourceX = x % texture.width;
        const sourceY = y % texture.height;
        const sourceOffset = (sourceY * texture.width + sourceX) * 4;
        pixels[targetOffset] = texture.pixels[sourceOffset]!;
        pixels[targetOffset + 1] = texture.pixels[sourceOffset + 1]!;
        pixels[targetOffset + 2] = texture.pixels[sourceOffset + 2]!;
        pixels[targetOffset + 3] = texture.pixels[sourceOffset + 3]!;
      }
    }

    const src = createImageUrlFromRgba({
      width: mask.width,
      height: mask.height,
      pixels,
    });
    if (!src) return undefined;

    this.maskedPreviewUrls.set(cacheKey, src);
    return src;
  }

  destroy() {
    Object.values(this.lgrSprites).forEach((sprite) => {
      sprite.bitmap?.close();
      if (sprite.src) {
        URL.revokeObjectURL(sprite.src);
      }
    });
    this.lgrSprites = Object.create(null);

    for (const src of this.maskedPreviewUrls.values()) {
      URL.revokeObjectURL(src);
    }
    this.maskedPreviewUrls.clear();
    this.ready = false;
  }

  private getAppleSpriteEntries() {
    return Object.entries(this.lgrSprites)
      .flatMap(([name, sprite]) => {
        const match = /^qfood([1-9])$/i.exec(name);
        if (!match) return [];

        return [
          {
            animation: Number(match[1]) as AppleAnimation,
            sprite,
          },
        ];
      })
      .sort((a, b) => a.animation - b.animation);
  }
}

async function decodeLgrSprites(data: ArrayBuffer) {
  if (typeof Worker === "undefined") {
    return decodeLgrSpritesOnMainThread(data);
  }

  try {
    return await decodeLgrSpritesInWorker(data);
  } catch (error) {
    console.warn(
      "LGR worker decode failed; falling back to main thread.",
      error,
    );
    return decodeLgrSpritesOnMainThread(data);
  }
}

function decodeLgrSpritesInWorker(data: ArrayBuffer) {
  return new Promise<DecodedLgrSprite[]>((resolve, reject) => {
    const worker = new Worker(
      new URL("./lgr-assets.worker.ts", import.meta.url),
      {
        type: "module",
      },
    );

    worker.addEventListener("message", function handleWorkerMessage(event) {
      const response = event.data as WorkerResponse;
      worker.terminate();

      if (response.type === "error") {
        reject(new Error(response.message));
        return;
      }

      resolve(response.sprites);
    });
    worker.addEventListener("error", function handleWorkerError(event) {
      worker.terminate();
      reject(event.error ?? new Error(event.message));
    });
    const workerData = data.slice(0);
    worker.postMessage({ data: workerData }, [workerData]);
  });
}

async function decodeLgrSpritesOnMainThread(data: ArrayBuffer) {
  const lgr = ElmaLGR.from(new Uint8Array(data));
  await yieldToBrowser();

  const declarations = new Map(
    lgr.pictureList.map((declaration) => [
      normalizeSpriteName(declaration.name),
      declaration,
    ]),
  );
  const sprites: DecodedLgrSprite[] = [];
  let lastYieldTime = getNow();

  for (const picture of lgr.pictureData) {
    const name = normalizeSpriteName(picture.name);
    if (sprites.some((sprite) => sprite.name === name)) continue;

    const declaration = declarations.get(name);
    const decoded = decodeLgrSpritePixels(picture, declaration);
    sprites.push({
      name,
      declaration,
      pixels: decoded.pixels,
      width: decoded.width,
      height: decoded.height,
    });

    if (getNow() - lastYieldTime >= SPRITE_LOAD_FRAME_BUDGET_MS) {
      await yieldToBrowser();
      lastYieldTime = getNow();
    }
  }

  return sprites;
}

function normalizeSpriteName(name: string) {
  return name
    .trim()
    .toLowerCase()
    .replace(/\.pcx$/, "");
}

function createImageUrlFromRgba({
  width,
  height,
  pixels,
}: {
  width: number;
  height: number;
  pixels: Uint8ClampedArray;
}) {
  if (typeof document === "undefined") return undefined;

  // Native PNG encoding avoids building and checksumming large uncompressed
  // PNGs in JavaScript when a picker first requests many sprite previews.
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d");
  if (!context) return undefined;
  const image = context.createImageData(width, height);
  image.data.set(pixels);
  context.putImageData(image, 0, 0);
  return canvas.toDataURL("image/png");
}

function getNow() {
  return typeof performance === "undefined" ? Date.now() : performance.now();
}

function yieldToBrowser() {
  return new Promise<void>((resolve) => {
    if (typeof requestAnimationFrame !== "undefined") {
      requestAnimationFrame(function resolveOnNextFrame() {
        resolve();
      });
      return;
    }

    setTimeout(resolve, 0);
  });
}
