const fillSpillModes = ["none", "inside", "outside", "both"] as const;

export type FillSpill = (typeof fillSpillModes)[number];
export type FillSpillSide = "inside" | "outside";

export function normalizeFillSpill(value: unknown): FillSpill {
  return fillSpillModes.find((mode) => mode === value) ?? "none";
}

export function allowsFillSpill(mode: FillSpill, side: FillSpillSide) {
  return mode === side || mode === "both";
}

export function toggleFillSpill(
  mode: FillSpill,
  side: FillSpillSide,
): FillSpill {
  if (mode === "none") return side;
  if (mode === side) return "none";
  if (mode === "both") return side === "inside" ? "outside" : "inside";
  return "both";
}

export function nextFillSpill(mode: FillSpill): FillSpill {
  return fillSpillModes[
    (fillSpillModes.indexOf(mode) + 1) % fillSpillModes.length
  ];
}
