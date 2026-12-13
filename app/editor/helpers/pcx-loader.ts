import type { PictureData } from "elmajs";

type DecodedPcx = {
  width: number;
  height: number;
  pixels: Uint8ClampedArray<ArrayBuffer>;
};

export type DecodedSprite = DecodedPcx;

const PCX_HEADER_SIZE = 128;
const VGA_PALETTE_SIZE = 769; // 0x0C marker + 256 * 3 bytes

function decodePcx(
  pcx: Uint8Array,
  transparencyMode?: TransparencyMode,
): DecodedPcx {
  if (pcx.length < PCX_HEADER_SIZE + VGA_PALETTE_SIZE) {
    throw new Error("PCX buffer too small");
  }

  const dataView = new DataView(pcx.buffer, pcx.byteOffset, pcx.byteLength);
  const manufacturer = dataView.getUint8(0);
  const _version = dataView.getUint8(1);
  const encoding = dataView.getUint8(2);
  const bitsPerPixel = dataView.getUint8(3);

  if (manufacturer !== 0x0a || encoding !== 1 || bitsPerPixel !== 8) {
    throw new Error("Unsupported PCX format (expected 8-bit RLE)");
  }

  const xMin = dataView.getUint16(4, true);
  const yMin = dataView.getUint16(6, true);
  const xMax = dataView.getUint16(8, true);
  const yMax = dataView.getUint16(10, true);
  const width = xMax - xMin + 1;
  const height = yMax - yMin + 1;
  const bytesPerLine = dataView.getUint16(66, true);
  const planes = dataView.getUint8(65);
  if (width <= 0 || height <= 0 || bytesPerLine < width) {
    throw new Error("Invalid PCX dimensions");
  }

  if (planes !== 1) {
    throw new Error("Unsupported PCX planes (expected 1)");
  }

  const paletteMarkerIndex = pcx.length - VGA_PALETTE_SIZE;
  if (pcx[paletteMarkerIndex] !== 0x0c) {
    throw new Error("Missing VGA palette marker in PCX");
  }

  // Decode RLE pixel indices
  const decoded = new Uint8Array(bytesPerLine * height);
  let src = PCX_HEADER_SIZE;
  let dst = 0;

  while (dst < decoded.length && src < paletteMarkerIndex) {
    const value = pcx[src++];
    if ((value & 0xc0) === 0xc0) {
      const runLength = value & 0x3f;
      const data = pcx[src++];
      decoded.fill(data, dst, dst + runLength);
      dst += runLength;
    } else {
      decoded[dst++] = value;
    }
  }

  if (dst < decoded.length) {
    throw new Error("PCX RLE decode ended early");
  }

  const palette = pcx.subarray(
    paletteMarkerIndex + 1,
    paletteMarkerIndex + VGA_PALETTE_SIZE,
  );
  const transparentIndex = getTransparentIndex(
    decoded,
    width,
    height,
    bytesPerLine,
    transparencyMode,
  );
  const rgbaPalette = new Uint8Array(256 * 4);
  for (let index = 0; index < 256; index++) {
    const offset = index * 4;
    rgbaPalette[offset] = palette[index * 3];
    rgbaPalette[offset + 1] = palette[index * 3 + 1];
    rgbaPalette[offset + 2] = palette[index * 3 + 2];
    rgbaPalette[offset + 3] = index === transparentIndex ? 0 : 255;
  }

  // Read and write the same native word layout, preserving RGBA byte order.
  const packedPalette = new Uint32Array(rgbaPalette.buffer);
  const packedPixels = new Uint32Array(width * height);
  for (let y = 0; y < height; y++) {
    const lineOffset = y * bytesPerLine;
    const outOffset = y * width;
    for (let x = 0; x < width; x++) {
      packedPixels[outOffset + x] = packedPalette[decoded[lineOffset + x]];
    }
  }
  return { width, height, pixels: new Uint8ClampedArray(packedPixels.buffer) };
}

type TransparencyMode = 10 | 11 | 12 | 13 | 14 | 15;

function getTransparentIndex(
  indices: Uint8Array,
  width: number,
  height: number,
  bytesPerLine: number,
  mode?: TransparencyMode,
) {
  switch (mode) {
    case undefined:
    case 10:
      return undefined;
    case 12:
      return indices[0];
    case 13:
      return indices[width - 1];
    case 14:
      return indices[(height - 1) * bytesPerLine];
    case 15:
      return indices[(height - 1) * bytesPerLine + width - 1];
    default:
      return 0;
  }
}

function pcxToImageBitmap(decodedPcx: DecodedPcx) {
  // Clone into a new buffer (ensures ArrayBuffer, not SharedArrayBuffer).
  const clamped = new Uint8ClampedArray(decodedPcx.pixels.length);
  clamped.set(decodedPcx.pixels);
  const imageData = new ImageData(clamped, decodedPcx.width, decodedPcx.height);
  return createImageBitmap(imageData);
}

export function decodeLgrSpritePixels(
  picture: PictureData,
  declaration?: PictureDeclarationLike,
) {
  const normalizedName = picture.name
    .trim()
    .toLowerCase()
    .replace(/\.pcx$/, "");
  const bytes = new Uint8Array(
    picture.data.buffer,
    picture.data.byteOffset,
    picture.data.byteLength,
  );
  const isGrassTexture = normalizedName === "qgrass";
  const isGrassSprite =
    normalizedName.startsWith("qup_") || normalizedName.startsWith("qdown_");
  const isTexture = isGrassTexture || declaration?.pictureType === 101;
  const transparencyMode = isTexture
    ? undefined
    : ((isGrassSprite
        ? 12
        : (declaration?.transparency ?? 12)) as TransparencyMode);

  return decodePcx(bytes, transparencyMode);
}

export async function decodeLgrSprite(picture: PictureData) {
  const bytes = new Uint8Array(
    picture.data.buffer,
    picture.data.byteOffset,
    picture.data.byteLength,
  );
  const decodedPcx = decodePcx(bytes);
  return pcxToImageBitmap(decodedPcx);
}

type PictureDeclarationLike = {
  pictureType?: number;
  transparency?: number;
};

export async function decodeLgrSpriteWithDeclaration(
  picture: PictureData,
  declaration?: PictureDeclarationLike,
) {
  return pcxToImageBitmap(decodeLgrSpritePixels(picture, declaration));
}
