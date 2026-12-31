import { internalLevels } from "~/levels/internal-levels";

export type CupGrid = {
  x: number[];
  y: number[];
  // Repeated labels merge adjacent cells into a single rectangle.
  // Each distinct label must fill its entire rectangular extent.
  cells?: string[];
};

// Interior cuts as fractions of the level's footprint. The optional cell
// map joins neighboring grid cells into larger rectangles, so dense sections
// can have smaller pieces and quieter sections need fewer separate pieces.
// The first two events deliberately retain their original partitioning.
// Keep these definitions stable: each split defines the variation numbering.
const eventGrids: Partial<Record<number, CupGrid>> = {
  3: {
    x: [0.25, 0.5, 0.75],
    y: [0.333, 0.667],
    cells: ["abcd", "abef", "ghij"],
  },
  4: {
    x: [0.25, 0.5, 0.75],
    y: [0.333, 0.667],
    cells: ["abcd", "ebcf", "ghij"],
  },
  5: { x: [0.167, 0.333, 0.5, 0.667, 0.833], y: [0.5] },
  6: { x: [0.175, 0.306, 0.458, 0.594, 0.788], y: [0.543] },
  7: {
    x: [0.25, 0.5, 0.75],
    y: [0.2, 0.4, 0.6, 0.8],
    cells: ["abbc", "abbc", "defc", "gefh", "ijkl"],
  },
  8: {
    x: [0.25, 0.5, 0.75],
    y: [0.25, 0.5, 0.75],
    cells: ["abcd", "aefg", "ahij", "klim"],
  },
  9: { x: [0.253, 0.408, 0.572, 0.767], y: [0.589], cells: ["abbcd", "eefgh"] },
  10: { x: [0.193, 0.348, 0.502, 0.606, 0.736], y: [0.583] },
  11: { x: [0.341, 0.492, 0.657], y: [0.482] },
  12: {
    x: [0.143, 0.298, 0.404, 0.554, 0.671, 0.836],
    y: [0.581],
    cells: ["aabcccd", "efghijk"],
  },
  13: {
    x: [0.272, 0.465, 0.71],
    y: [0.41, 0.684],
    cells: ["abbc", "defg", "hhij"],
  },
  14: {
    x: [0.184, 0.418, 0.618, 0.798],
    y: [0.392, 0.559, 0.745],
    cells: ["abcde", "abcde", "fbcgh", "ijklh"],
  },
  15: {
    x: [0.42, 0.665],
    y: [0.348, 0.503, 0.654],
    cells: ["abc", "abd", "efg", "hfg"],
  },
  16: {
    x: [0.25, 0.5, 0.75],
    y: [0.333, 0.667],
    cells: ["abcd", "efgg", "hiij"],
  },
  17: {
    x: [0.26, 0.481, 0.73],
    y: [0.409, 0.618],
    cells: ["abcc", "defg", "hhij"],
  },
  18: {
    x: [0.167, 0.333, 0.5, 0.667, 0.833],
    y: [0.333, 0.667],
    cells: ["abbbbc", "defggg", "hijkkk"],
  },
  19: {
    x: [0.25, 0.5, 0.75],
    y: [0.25, 0.5, 0.75],
    cells: ["abcd", "efgh", "eijk", "eilm"],
  },
  20: {
    x: [0.228, 0.337, 0.418, 0.571, 0.666, 0.783],
    y: [0.393],
    cells: ["aabcddd", "eeefghi"],
  },
  21: {
    x: [0.216, 0.355, 0.5, 0.653, 0.806],
    y: [0.584],
    cells: ["abbcdd", "efghij"],
  },
  22: { x: [0.333, 0.667], y: [0.333, 0.667], cells: ["abc", "dec", "fgh"] },
  23: {
    x: [0.226, 0.452, 0.653],
    y: [0.444, 0.678],
    cells: ["abcd", "ebcf", "ghij"],
  },
  24: {
    x: [0.198, 0.465, 0.616, 0.79],
    y: [0.411, 0.71],
    cells: ["abcde", "fghdi", "fgjkl"],
  },
  25: {
    x: [0.292, 0.468, 0.715],
    y: [0.325, 0.561, 0.772],
    cells: ["abcd", "efcd", "eghi", "jklm"],
  },
  26: {
    x: [0.253, 0.482, 0.721],
    y: [0.422, 0.724],
    cells: ["abbc", "deff", "ghij"],
  },
  27: {
    x: [0.255, 0.432, 0.599, 0.807],
    y: [0.435, 0.711],
    cells: ["abbcd", "aefgh", "ijkll"],
  },
  28: {
    x: [0.215, 0.357, 0.434, 0.599, 0.7],
    y: [0.607],
    cells: ["aabccd", "efghij"],
  },
  29: {
    x: [0.2, 0.4, 0.6, 0.8],
    y: [0.333, 0.667],
    cells: ["abccc", "ddefg", "hijkl"],
  },
  30: {
    x: [0.333, 0.667],
    y: [0.25, 0.5, 0.75],
    cells: ["abc", "abc", "def", "def"],
  },
  31: {
    x: [0.25, 0.5, 0.75],
    y: [0.25, 0.5, 0.75],
    cells: ["abcd", "aecf", "ghij", "ghij"],
  },
  32: {
    x: [0.333, 0.667],
    y: [0.167, 0.333, 0.5, 0.667, 0.833],
    cells: ["abc", "abc", "dec", "fgc", "fgh", "ijk"],
  },
  33: {
    x: [0.123, 0.239, 0.348, 0.461, 0.6, 0.815],
    y: [0.601],
    cells: ["abbcccd", "efghijk"],
  },
  34: {
    x: [0.25, 0.5, 0.75],
    y: [0.333, 0.667],
    cells: ["abcd", "abcd", "efgh"],
  },
  35: { x: [0.333, 0.667], y: [0.333, 0.667], cells: ["abc", "dec", "fgh"] },
  36: {
    x: [0.172, 0.296, 0.365, 0.527, 0.621, 0.775],
    y: [0.621],
    cells: ["aabccde", "fgghijk"],
  },
  37: {
    x: [0.135, 0.376, 0.668],
    y: [0.183, 0.369, 0.564, 0.754],
    cells: ["abcd", "efcd", "gfhi", "jfhi", "jkli"],
  },
  38: {
    x: [0.199, 0.32, 0.432, 0.566, 0.673, 0.788],
    y: [0.488],
    cells: ["aabcdef", "gghijkk"],
  },
  39: { x: [0.186, 0.346, 0.595, 0.796], y: [0.612, 0.784] },
  40: {
    x: [0.197, 0.415, 0.505, 0.725],
    y: [0.427, 0.685],
    cells: ["aabcc", "ddeff", "gghii"],
  },
  41: {
    x: [0.333, 0.667],
    y: [0.25, 0.5, 0.75],
    cells: ["abc", "abc", "def", "dgh"],
  },
  42: {
    x: [0.214, 0.376, 0.579, 0.768],
    y: [0.389, 0.7],
    cells: ["abbcc", "defgg", "hijkl"],
  },
  43: { x: [0.463, 0.669], y: [0.422, 0.726], cells: ["abc", "dee", "fgh"] },
  44: {
    x: [0.333, 0.667],
    y: [0.2, 0.4, 0.6, 0.8],
    cells: ["abc", "dec", "dfg", "hij", "kil"],
  },
  45: {
    x: [0.333, 0.667],
    y: [0.167, 0.333, 0.5, 0.667, 0.833],
    cells: ["abc", "dbc", "ebc", "fgc", "hic", "hjk"],
  },
  46: { x: [0.118, 0.264, 0.404, 0.582, 0.81, 0.891], y: [0.423] },
  47: {
    x: [0.141, 0.261, 0.39, 0.499, 0.661],
    y: [0.516, 0.733],
    cells: ["aabbbc", "ddeefg", "hiijkg"],
  },
  48: { x: [0.5], y: [0.25, 0.5, 0.75] },
  49: {
    x: [0.156, 0.439, 0.531, 0.609, 0.728],
    y: [0.34],
    cells: ["aaabcd", "effghh"],
  },
  50: {
    x: [0.25, 0.5, 0.75],
    y: [0.25, 0.5, 0.75],
    cells: ["abcd", "aefd", "ghij", "kklm"],
  },
  51: {
    x: [0.253, 0.507, 0.743],
    y: [0.338, 0.484, 0.654, 0.806],
    cells: ["abbc", "abbc", "defc", "ghic", "gjkl"],
  },
  52: {
    x: [0.143, 0.32, 0.48, 0.601, 0.72],
    y: [0.51],
    cells: ["abcdee", "fghiij"],
  },
  53: {
    x: [0.26, 0.372, 0.51, 0.625, 0.747],
    y: [0.532],
    cells: ["aabcdd", "eefghh"],
  },
  54: {
    x: [0.222, 0.368],
    y: [0.468, 0.601, 0.768],
    cells: ["abc", "dec", "fgh", "ijk"],
  },
};

export const cupEvents = internalLevels.map(({ number, title, assetName }) => ({
  id: number,
  title,
  assetName,
  grid: eventGrids[number],
}));
