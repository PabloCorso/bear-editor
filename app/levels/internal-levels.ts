// The bundled .lev files have empty title fields. Titles are indexed by level number.
// https://old.moposite.com/stuff_media_visual.php#Internal-level-maps
const internalLevelTitles = [
  "Warm Up",
  "Flat Track",
  "Twin Peaks",
  "Over and Under",
  "Uphill Battle",
  "Long Haul",
  "Hi-Flyer",
  "Tag",
  "Tunnel Terror",
  "Steppes",
  "Gravity Ride",
  "Islands in the Sky",
  "Hill Legend",
  "Loop-de-Loop",
  "Serpents Tale",
  "New Wave",
  "Labyrinth",
  "Spiral",
  "Turnaround",
  "Upside Down",
  "Hangman",
  "Slalom",
  "Quick Round",
  "Ramp Frenzy",
  "Precarious",
  "Circuitous",
  "Shelf Life",
  "Bounce Back",
  "Headbanger",
  "Pipe",
  "Animal Farm",
  "Steep Corner",
  "Zig-Zag",
  "Bumpy Journey",
  "Labyrinth Pro",
  "Fruit in the Den",
  "Jaws",
  "Curvaceous",
  "Haircut",
  "Double Trouble",
  "Framework",
  "Enduro",
  "Hehe",
  "Freefall",
  "Sink",
  "Bowling",
  "Enigma",
  "Downhill",
  "What the Heck",
  "Expert System",
  "Tricks Abound",
  "Hang Tight",
  "Hooked",
  "Apple Harvest",
] as const;

export const INTERNAL_LEVEL_COUNT = internalLevelTitles.length;

export function parseInternalLevelNumber(value: string): number | null {
  if (!/^\d+$/.test(value)) return null;
  const number = Number(value);
  return Number.isSafeInteger(number) &&
    number >= 1 &&
    number <= INTERNAL_LEVEL_COUNT
    ? number
    : null;
}

export function getInternalLevelName(number: number) {
  return `Internal ${number.toString().padStart(2, "0")}`;
}

export function getInternalLevelAssetName(number: number) {
  const suffix = number.toString().padStart(3, "0");
  return `QWQUU${suffix}`;
}

export const internalLevels = internalLevelTitles.map((title, index) => {
  const number = index + 1;
  return { number, title, assetName: getInternalLevelAssetName(number) };
});

function normalizeReference(value: string) {
  return value.toLowerCase().replace(/[^a-z0-9]/g, "");
}

export function resolveInternalLevel(reference: string) {
  const name = reference.trim().replace(/\.lev$/i, "");
  const numeric = /^(?:(?:internal|int|qwquu)\s*)?(\d+)$/i.exec(name);
  if (numeric) {
    const number = parseInternalLevelNumber(numeric[1]);
    return number === null ? undefined : internalLevels[number - 1];
  }
  const key = normalizeReference(name);
  return internalLevels.find(({ title }) => normalizeReference(title) === key);
}
