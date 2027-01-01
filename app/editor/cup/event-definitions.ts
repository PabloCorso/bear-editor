import { internalLevels } from "~/levels/internal-levels";

export type CupGrid = {
  x: number[];
  y: number[];
  // Repeated labels merge adjacent cells into a single rectangle.
  // Each distinct label must fill its entire rectangular extent.
  cells?: string[];
};

// Interior cuts as fractions of the level's footprint. Later events use
// finer pieces (roughly twice the previous count), favoring interchangeable
// rectangles while merging quieter cells when practical. Event 1 and 2
// deliberately retain their original partitioning.
// Keep these definitions stable: each split defines the variation numbering.
const eventGrids: Partial<Record<number, CupGrid>> = {
  3: { x: [0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9], y: [0.5] },
  4: {
    x: [1 / 7, 2 / 7, 3 / 7, 4 / 7, 5 / 7, 6 / 7],
    y: [1 / 3, 2 / 3],
    cells: ["abcdefg", "hbijklm", "nopqrst"],
  },
  5: {
    x: [
      1 / 12,
      1 / 6,
      0.25,
      1 / 3,
      5 / 12,
      0.5,
      7 / 12,
      2 / 3,
      0.75,
      5 / 6,
      11 / 12,
    ],
    y: [0.5],
  },
  6: { x: [1 / 6, 1 / 3, 0.5, 2 / 3, 5 / 6], y: [0.25, 0.5, 0.75] },
  7: {
    x: [1 / 3, 2 / 3],
    y: [1 / 9, 2 / 9, 1 / 3, 4 / 9, 5 / 9, 2 / 3, 7 / 9, 8 / 9],
    cells: ["abc", "dbe", "fgh", "igj", "kgl", "mno", "pqr", "stu", "vwx"],
  },
  8: {
    x: [1 / 7, 2 / 7, 3 / 7, 4 / 7, 5 / 7, 6 / 7],
    y: [0.25, 0.5, 0.75],
    cells: ["abcdeff", "aghijkl", "mnopqrs", "tuvwxyz"],
  },
  9: { x: [0.125, 0.25, 0.375, 0.5, 0.625, 0.75, 0.875], y: [0.5] },
  10: {
    x: [
      0.1631, 0.2188, 0.2745, 0.3302, 0.386, 0.4417, 0.4974, 0.5531, 0.6088,
      0.6645, 0.7202, 0.776, 0.8317,
    ],
    y: [0.5123],
    cells: ["abccdeffghijkl", "mnopqrstuvwwwx"],
  },
  11: {
    x: [0.193, 0.3293, 0.3858, 0.4408, 0.5052, 0.5611, 0.6161, 0.6747, 0.7303],
    y: [0.4801],
    cells: ["aaabbcdeff", "ghijklmnop"],
  },
  12: {
    x: [
      0.0715, 0.143, 0.22049999999999997, 0.298, 0.351, 0.404,
      0.47900000000000004, 0.554, 0.6125, 0.671, 0.7535000000000001, 0.836,
      0.9179999999999999,
    ],
    y: [0.581],
    cells: ["abbcdeffgggggh", "ijklmnopqrstuv"],
  },
  13: {
    x: [1 / 9, 2 / 9, 1 / 3, 4 / 9, 5 / 9, 2 / 3, 7 / 9, 8 / 9],
    y: [1 / 3, 2 / 3],
    cells: ["abbcdddee", "fghijkllm", "nnnopqrst"],
  },
  14: {
    x: [1 / 9, 2 / 9, 1 / 3, 4 / 9, 5 / 9, 2 / 3, 7 / 9, 8 / 9],
    y: [0.25, 0.5, 0.75],
    cells: ["abcdefghi", "jbcdefkhl", "jmcdefkhl", "nopqrstuv"],
  },
  15: {
    x: [0.2804, 0.3956, 0.6526, 0.7672],
    y: [0.3017, 0.4858, 0.6503],
    cells: ["aabbc", "defgh", "dijkl", "mnopp"],
  },
  16: { x: [0.25, 0.5, 0.75], y: [0.2, 0.4, 0.6, 0.8] },
  17: {
    x: [0.1475, 0.2901, 0.4518, 0.5996, 0.7478],
    y: [0.2271, 0.4645, 0.6976],
    cells: ["abcdef", "ghijef", "klmnop", "kqqrst"],
  },
  18: {
    x: [
      0.0835, 0.167, 0.25, 0.333, 0.4165, 0.5, 0.5835, 0.667, 0.75, 0.833,
      0.9165,
    ],
    y: [0.333, 0.667],
    cells: ["abbbcccddeef", "gghiijkllmmn", "opqrstuvvvvv"],
  },
  19: {
    x: [0.2659, 0.3759, 0.4859, 0.5959],
    y: [0.2102, 0.3202, 0.4302, 0.5402],
    cells: ["abcde", "fghij", "fklmn", "opqrs", "tuvwx"],
  },
  20: {
    x: [1 / 7, 2 / 7, 3 / 7, 4 / 7, 5 / 7, 6 / 7],
    y: [1 / 3, 2 / 3],
    cells: ["abcdefg", "hhijklm", "nnoopqr"],
  },
  21: {
    x: [1 / 7, 2 / 7, 3 / 7, 4 / 7, 5 / 7, 6 / 7],
    y: [1 / 3, 2 / 3],
    cells: ["abcdefg", "hijklmm", "nopqrst"],
  },
  22: {
    x: [1 / 7, 2 / 7, 3 / 7, 4 / 7, 5 / 7, 6 / 7],
    y: [1 / 3, 2 / 3],
    cells: ["aabccdd", "efgghii", "jklmnop"],
  },
  23: {
    x: [0.113, 0.226, 0.339, 0.452, 0.5525, 0.653, 0.8265],
    y: [0.444, 0.678],
    cells: ["aabbbccd", "efghijkl", "mnopqrst"],
  },
  24: {
    x: [
      1 / 12,
      1 / 6,
      0.25,
      1 / 3,
      5 / 12,
      0.5,
      7 / 12,
      2 / 3,
      0.75,
      5 / 6,
      11 / 12,
    ],
    y: [0.5],
    cells: ["abcdefghiijk", "llmnopqrstuv"],
  },
  25: {
    x: [0.125, 0.25, 0.375, 0.5, 0.625, 0.75, 0.875],
    y: [0.25, 0.5, 0.75],
    cells: ["abcdeffg", "hhiijkll", "mmnopqrr", "stuvwxyz"],
  },
  26: { x: [0.25, 0.5, 0.75], y: [0.2, 0.4, 0.6, 0.8] },
  27: {
    x: [
      0.1275, 0.255, 0.3435, 0.432, 0.5155, 0.599, 0.7030000000000001, 0.807,
      0.9035,
    ],
    y: [0.435, 0.711],
    cells: ["abbbbcdefg", "ahhijklmmn", "opqrstuvwx"],
  },
  28: {
    x: [1 / 3, 2 / 3],
    y: [0.125, 0.25, 0.375, 0.5, 0.625, 0.75, 0.875],
    cells: ["abc", "dbe", "dbf", "ghf", "ijk", "lmn", "opq", "rst"],
  },
  29: {
    x: [0.0928, 0.1795, 0.2662, 0.3528, 0.4395, 0.5262, 0.6128, 0.6995],
    y: [0.2669, 0.5269],
    cells: ["abcdefghh", "iiiijklmn", "opqrstuvw"],
  },
  30: { x: [1 / 6, 1 / 3, 0.5, 2 / 3, 5 / 6], y: [0.5] },
  31: { x: [0.2, 0.4, 0.6, 0.8], y: [0.25, 0.5, 0.75] },
  32: {
    x: [1 / 7, 2 / 7, 3 / 7, 4 / 7, 5 / 7, 6 / 7],
    y: [0.25, 0.5, 0.75],
    cells: ["aabbccc", "ddefghi", "jklmnoi", "pqrstuv"],
  },
  33: {
    x: [0.1642, 0.3385, 0.5141, 0.6743],
    y: [0.2345, 0.3921, 0.5301, 0.6824, 0.8316],
    cells: ["abcde", "fbcdg", "hbcdi", "jklmn", "oplmq", "rstuv"],
  },
  34: {
    x: [0.25, 0.5, 0.75],
    y: [1 / 6, 1 / 3, 0.5, 2 / 3, 5 / 6],
    cells: ["abcd", "abcd", "abcd", "efgh", "ijkl", "mnop"],
  },
  35: {
    x: [1 / 7, 2 / 7, 3 / 7, 4 / 7, 5 / 7, 6 / 7],
    y: [1 / 3, 2 / 3],
    cells: ["aabcccc", "ddefghi", "jklmnop"],
  },
  36: {
    x: [0.25, 0.5, 0.75],
    y: [1 / 6, 1 / 3, 0.5, 2 / 3, 5 / 6],
    cells: ["abcd", "efgh", "ijgk", "lmnk", "opqr", "stuv"],
  },
  37: {
    x: [0.1326, 0.263, 0.393, 0.5836, 0.7853],
    y: [0.2296, 0.4703, 0.7033],
  },
  38: {
    x: [0.2677, 0.4919, 0.6795],
    y: [0.2409, 0.3364, 0.4411, 0.5352, 0.6464],
    cells: ["abcd", "efcg", "hijk", "lmno", "pqrs", "ptuv"],
  },
  39: {
    x: [
      0.1445, 0.1663, 0.1883, 0.2084, 0.2301, 0.2516, 0.2719, 0.2945, 0.3228,
      0.3506, 0.378,
    ],
    y: [0.6791, 0.7696],
    cells: ["abcdefghijkl", "mnoopppqqrrs", "mtuvwxyzABCD"],
  },
  40: {
    x: [0.25, 0.5, 0.75],
    y: [1 / 6, 1 / 3, 0.5, 2 / 3, 5 / 6],
    cells: ["abcd", "abcd", "efgh", "ijkh", "lmno", "pqro"],
  },
  41: {
    x: [1 / 7, 2 / 7, 3 / 7, 4 / 7, 5 / 7, 6 / 7],
    y: [1 / 3, 2 / 3],
    cells: ["aabcdef", "gghijkk", "llmnopp"],
  },
  42: {
    x: [0.25, 0.5, 0.75],
    y: [1 / 7, 2 / 7, 3 / 7, 4 / 7, 5 / 7, 6 / 7],
    cells: ["abcd", "abce", "fghi", "jklm", "nopq", "rstu", "vwxu"],
  },
  43: {
    x: [0.25, 0.5, 0.75],
    y: [0.2, 0.4, 0.6, 0.8],
    cells: ["abcd", "ebfd", "ghij", "klmn", "kopn"],
  },
  44: {
    x: [0.25, 0.5, 0.75],
    y: [1 / 7, 2 / 7, 3 / 7, 4 / 7, 5 / 7, 6 / 7],
    cells: ["abcd", "efgd", "hijd", "hikl", "mnop", "qrst", "uvwx"],
  },
  45: {
    x: [0.2986, 0.5644],
    y: [0.1154, 0.2527, 0.3641, 0.5044, 0.6159, 0.8547],
    cells: ["abc", "dbe", "fgh", "ijk", "lmn", "opq", "rst"],
  },
  46: {
    x: [0.118, 0.264, 0.404, 0.582, 0.81, 0.891],
    y: [0.2115, 0.423, 0.7115],
  },
  47: {
    x: [0.2, 0.4, 0.6, 0.8],
    y: [0.2, 0.4, 0.6, 0.8],
    cells: ["abcde", "fbghi", "jklmn", "opqrs", "tuvrs"],
  },
  48: {
    x: [0.2272, 0.3659, 0.5161, 0.65, 0.7819],
    y: [0.2496, 0.4769, 0.763],
    cells: ["aabccd", "eeffgh", "iijkll", "mmnoop"],
  },
  49: {
    x: [
      0.078, 0.156, 0.2975, 0.439, 0.485, 0.531, 0.5700000000000001, 0.609,
      0.6685, 0.728, 0.864,
    ],
    y: [0.34],
    cells: ["aaaabcdefghh", "ijklllmnoppp"],
  },
  50: {
    x: [1 / 6, 1 / 3, 0.5, 2 / 3, 5 / 6],
    y: [1 / 6, 1 / 3, 0.5, 2 / 3, 5 / 6],
    cells: ["abcdef", "abcdef", "ghijef", "klmnop", "qrstuv", "qrwxyz"],
  },
  51: {
    x: [1 / 9, 2 / 9, 1 / 3, 4 / 9, 5 / 9, 2 / 3, 7 / 9, 8 / 9],
    y: [1 / 3, 2 / 3],
    cells: ["abcdeffgg", "hijklmnop", "qqrstuvwx"],
  },
  52: {
    x: [
      1 / 12,
      1 / 6,
      0.25,
      1 / 3,
      5 / 12,
      0.5,
      7 / 12,
      2 / 3,
      0.75,
      5 / 6,
      11 / 12,
    ],
    y: [0.5],
    cells: ["abcdefghiijk", "lmnopqrssttt"],
  },
  53: {
    x: [0.238, 0.3537, 0.4148, 0.4806, 0.5417, 0.6123, 0.6734, 0.7455],
    y: [0.5019],
    cells: ["aabcdefgh", "ijklmnooo"],
  },
  54: {
    x: [0.111, 0.222, 0.295, 0.368, 0.6839999999999999],
    y: [0.468, 0.601, 0.768],
    cells: ["abcdef", "aghijk", "lmnopq", "rstuvq"],
  },
};

export const cupInternalLevels = internalLevels.map(({ number, title, assetName }) => ({
  id: number,
  title,
  assetName,
  grid: eventGrids[number],
}));


// Official event numbers are independent of the source internal level numbers.
export const cupEvents = [1, 18].map((internalNumber, index) => ({
  ...cupInternalLevels[internalNumber - 1],
  id: index + 1,
  layoutId: internalNumber,
}));

export type CupSource = { kind: "event" | "internal" | "online"; id: number } | { kind: "current"; id: 0 };
export type CupDefinition = { id: number; title: string; assetName?: string; layoutId?: number; grid?: CupGrid; kind?: CupSource["kind"] };
