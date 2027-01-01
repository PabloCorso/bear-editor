import { ObjectType, type ElmaLevel } from "../elma-types";
import { validateLevelTopology } from "./level-topology";
import { normalizeLevelTitle, DEFAULT_LEVEL_TITLE } from "./level-title";
import { trackEvent } from "~/analytics";

// The regular editor creates a fresh revision on each save. Cup opts into
// stable links for identical canonical content, including the integrity word.
function levelContentHash(level: ElmaLevel) {
  const input = JSON.stringify([
    level.name, level.lgr, level.ground, level.sky,
    level.polygons, level.objects, level.pictures,
  ]);
  let hash = 2166136261;
  for (let i = 0; i < input.length; i++)
    hash = Math.imul(hash ^ input.charCodeAt(i), 16777619);
  return hash >>> 0;
}

export function prepareLevelForDownload(level: ElmaLevel, deterministic = false) {
  level.name = normalizeLevelTitle(level.name) || DEFAULT_LEVEL_TITLE;
  const [integrity] = level.calculateIntegrity();
  const sin = Math.sin(integrity);
  const checksum = Math.trunc(sin * (sin + 1.0001) * 40000) & 0xffff;
  if (deterministic) {
    level.link = ((levelContentHash(level) & 0xffff0000) | checksum) >>> 0;
    if (level.link === 0) level.link = 0x10000;
  } else {
    let link: number;
    do {
      const random = crypto.getRandomValues(new Uint32Array(1))[0];
      link = ((random & 0xffff0000) | checksum) >>> 0;
    } while (link === 0 || link === level.link);
    level.link = link;
  }
  level.top10 = { single: [], multi: [] };
  return level;
}

export function levelToBlob(level: ElmaLevel, { deterministic = false } = {}): Blob {
  prepareLevelForDownload(level, deterministic);
  const objects = level.objects;
  const topology = validateLevelTopology({
    polygons: level.polygons,
    start: objects.find((object) => object.type === ObjectType.Start)?.position,
    flowers: objects
      .filter((object) => object.type === ObjectType.Exit)
      .map((object) => object.position),
    killers: objects
      .filter((object) => object.type === ObjectType.Killer)
      .map((object) => object.position),
    apples: objects
      .filter((object) => object.type === ObjectType.Apple)
      .map((object) => ({
        position: object.position,
        gravity: object.gravity,
        animation: 1,
      })),
    pictures: level.pictures,
  });
  const hasTopologyErrors = topology.checks.some(
    (check) => check.status === "failed",
  );

  const buffer = level.toBuffer();
  // elmajs recalculates integrity inside toBuffer and always marks topology
  // valid. Patch only that header double, using the actual serialized checksum.
  if (hasTopologyErrors) {
    const view = new DataView(
      buffer.buffer,
      buffer.byteOffset,
      buffer.byteLength,
    );
    const serializedChecksum = view.getFloat64(11, true);
    view.setFloat64(
      27,
      20961 + (deterministic ? levelContentHash(level) % 4982 : Math.floor(Math.random() * 4982)) - serializedChecksum,
      true,
    );
  }
  const uint8Array = new Uint8Array(buffer);
  return new Blob([uint8Array], { type: "application/octet-stream" });
}

export function downloadLevel(level: ElmaLevel, options?: { deterministic?: boolean }) {
  const blob = levelToBlob(level, options);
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
