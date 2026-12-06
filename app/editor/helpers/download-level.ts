import type { ElmaLevel } from "../elma-types";
import { trackEvent } from "~/analytics";

export function levelToBlob(level: ElmaLevel): Blob {
  // Classic Elma generates a fresh revision link on each explicit save.
  // Its high word is random; its low word is derived from level integrity.
  const [integrity] = level.calculateIntegrity();
  const sin = Math.sin(integrity);
  const checksum = Math.trunc(sin * (sin + 1.0001) * 40000) & 0xffff;
  let link: number;
  do {
    const random = crypto.getRandomValues(new Uint32Array(1))[0];
    link = ((random & 0xffff0000) | checksum) >>> 0;
  } while (link === 0 || link === level.link);
  level.link = link;
  // A fresh revision must not inherit records from the previous level.
  level.top10 = { single: [], multi: [] };

  const buffer = level.toBuffer();
  const uint8Array = new Uint8Array(buffer);
  return new Blob([uint8Array], { type: "application/octet-stream" });
}

export function downloadLevel(level: ElmaLevel) {
  const blob = levelToBlob(level);
  const url = URL.createObjectURL(blob);

  const a = document.createElement("a");
  a.href = url;
  a.download = `${level.name}.lev`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
  trackEvent("level_saved");
}
