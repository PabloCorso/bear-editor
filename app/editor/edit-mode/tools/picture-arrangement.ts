import type { Picture, Position } from "~/editor/elma-types";

const MIN_DISTANCE = 0;
const MAX_DISTANCE = 999;

export type ArrangeSelectionDirection =
  | "forward"
  | "front"
  | "backward"
  | "back";

export function arrangeSelectedPictures(
  pictures: Picture[],
  selectedPositions: Position[],
  direction: ArrangeSelectionDirection,
  occupiedDistances: number[] = [],
): Picture[] | null {
  const selectedIndexes = new Set(
    getSelectedPictureIndexes(pictures, selectedPositions),
  );
  if (!selectedIndexes.size) return null;

  const isStep = direction === "forward" || direction === "backward";
  if (isStep) {
    const reordered = reorderAtSameDepth(pictures, selectedIndexes, direction);
    if (reordered) return reordered;
  }

  const selectedDistances = [...selectedIndexes].map(
    (index) => pictures[index].distance,
  );
  const minimum = Math.min(...selectedDistances);
  const maximum = Math.max(...selectedDistances);
  const otherDistances = [
    ...pictures
      .filter((_picture, index) => !selectedIndexes.has(index))
      .map((picture) => picture.distance),
    ...occupiedDistances,
  ];
  const delta = getDistanceDelta(direction, minimum, maximum, otherDistances);
  if (isStep && delta === 0) return null;
  const moved = delta
    ? pictures.map((picture, index) =>
        selectedIndexes.has(index)
          ? { ...picture, distance: clampDistance(picture.distance + delta) }
          : picture,
      )
    : pictures;
  // Crossing a depth can land on an occupied limit after clamping.
  const boundary =
    direction === "forward" || direction === "front" ? "front" : "back";
  const reordered = reorderAtSameDepth(moved, selectedIndexes, boundary);
  return reordered ?? (delta ? moved : null);
}

function reorderAtSameDepth(
  pictures: Picture[],
  selectedIndexes: ReadonlySet<number>,
  direction: ArrangeSelectionDirection,
): Picture[] | null {
  const groups = new Map<string, number[]>();
  pictures.forEach(({ distance, clip }, index) => {
    const key = `${distance}:${clip}`;
    const group = groups.get(key);
    if (group) group.push(index);
    else groups.set(key, [index]);
  });

  const towardFront = direction === "front" || direction === "forward";
  const moveToBoundary = direction === "front" || direction === "back";
  const step = towardFront ? 1 : -1;
  let reordered: Picture[] | undefined;
  for (const slots of groups.values()) {
    if (slots.length < 2 || !slots.some((index) => selectedIndexes.has(index)))
      continue;

    const order = [...slots];
    if (moveToBoundary) {
      order.sort(
        (a, b) =>
          step *
          (Number(selectedIndexes.has(b)) - Number(selectedIndexes.has(a))),
      );
    } else {
      const start = towardFront ? 1 : order.length - 2;
      const end = towardFront ? order.length : -1;
      for (let i = start; i !== end; i += step) {
        const neighbor = i - step;
        if (
          selectedIndexes.has(order[i]) &&
          !selectedIndexes.has(order[neighbor])
        ) {
          [order[neighbor], order[i]] = [order[i], order[neighbor]];
        }
      }
    }

    order.forEach((index, slotIndex) => {
      const slot = slots[slotIndex];
      if (index === slot) return;
      reordered ??= [...pictures];
      reordered[slot] = pictures[index];
    });
  }
  return reordered ?? null;
}

function getSelectedPictureIndexes(
  pictures: Picture[],
  selectedPositions: Position[],
): number[] {
  const handled = new Set<number>();
  return selectedPositions
    .map((position) => {
      const index = pictures.findIndex(
        (picture, candidate) =>
          !handled.has(candidate) && picture.position === position,
      );
      if (index === -1) return null;
      handled.add(index);
      return index;
    })
    .filter((index): index is number => index !== null);
}

function getDistanceDelta(
  direction: ArrangeSelectionDirection,
  minimum: number,
  maximum: number,
  otherDistances: number[],
): number {
  if (direction === "front") return MIN_DISTANCE - minimum;
  if (direction === "back") return MAX_DISTANCE - maximum;
  if (direction === "forward") {
    const nearest = Math.max(
      ...otherDistances.filter((distance) => distance < minimum),
    );
    return Number.isFinite(nearest)
      ? nearest - minimum - 1
      : MIN_DISTANCE - minimum;
  }
  const nearest = Math.min(
    ...otherDistances.filter((distance) => distance > maximum),
  );
  return Number.isFinite(nearest)
    ? nearest - maximum + 1
    : MAX_DISTANCE - maximum;
}

function clampDistance(distance: number): number {
  return Math.min(MAX_DISTANCE, Math.max(MIN_DISTANCE, Math.round(distance)));
}
