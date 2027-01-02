type DefaultToolVariant = { name: string; shortcut: string };

export type ToolMenuBehavior = "toolGroup" | "options";

export type ToolMeta = {
  id: string;
  name: string;
  shortcut: string;
  menuBehavior?: ToolMenuBehavior;
  variants?: Record<string, DefaultToolVariant>;
};

export const defaultTools = {
  select: {
    id: "select",
    name: "Select tool",
    shortcut: "S",
  },
  hand: { id: "hand", name: "Hand tool", shortcut: "Shift + H" },
  vertex: {
    id: "vertex",
    name: "Vertex",
    menuBehavior: "toolGroup",
    shortcut: "V",
    variants: {
      grass: { name: "Grass", shortcut: "G" },
      brush: { name: "Brush", shortcut: "Shift + B" },
      draw: { name: "Draw", shortcut: "Shift + D" },
      smooth: { name: "Smooth", shortcut: "Shift + S" },
      pipe: { name: "Pipe", shortcut: "Shift + P" },
      rollerCoaster: { name: "Roller coaster", shortcut: "Shift + R" },
      cutConnect: { name: "Cut & Connect", shortcut: "X" },
      frame: { name: "Frame", shortcut: "Shift + F" },
      autoGrass: { name: "AutoGrass", shortcut: "Shift + G" },
    },
  },
  hiddenPassage: { id: "hiddenPassage", name: "Bug line", shortcut: "" },
  union: { id: "union", name: "Union", shortcut: "U" },
  subtract: { id: "subtract", name: "Subtract", shortcut: "D" },
  exclude: { id: "exclude", name: "Exclude", shortcut: "E" },
  intersect: { id: "intersect", name: "Intersect", shortcut: "I" },
  apple: {
    menuBehavior: "options",
    id: "apple",
    name: "Apple",
    shortcut: "A",
  },
  text: {
    menuBehavior: "options",
    id: "text",
    name: "Text",
    shortcut: "Shift + T",
  },
  shape: {
    id: "shape",
    name: "Shapes",
    shortcut: "H",
    menuBehavior: "options",
  },
  killer: { id: "killer", name: "Killer", shortcut: "K" },
  flower: { id: "flower", name: "Flower", shortcut: "F" },
  picture: {
    menuBehavior: "options",
    id: "picture",
    name: "Picture",
    shortcut: "P",
  },
  color: {
    menuBehavior: "options",
    id: "color",
    name: "Color",
    shortcut: "C",
  },
  texture: {
    menuBehavior: "options",
    id: "texture",
    name: "Texture",
    shortcut: "T",
  },
  textureFill: { id: "textureFill", name: "Texture Fill", shortcut: "" },
  pictureFill: { id: "pictureFill", name: "Picture Fill", shortcut: "" },
  colorFill: { id: "colorFill", name: "Color Fill", shortcut: "" },
} as const satisfies Record<string, ToolMeta>;

export type DefaultToolId = keyof typeof defaultTools;
export type DefaultToolMeta = (typeof defaultTools)[DefaultToolId];

export const defaultToolOrder: string[] = [
  defaultTools.select.id,
  defaultTools.hand.id,
  defaultTools.vertex.id,
  defaultTools.apple.id,
  defaultTools.killer.id,
  defaultTools.flower.id,
  defaultTools.picture.id,
  defaultTools.texture.id,
  defaultTools.color.id,
  defaultTools.text.id,
  defaultTools.shape.id,
];

export const polygonOperationToolIds = [
  "union",
  "subtract",
  "intersect",
  "exclude",
] as const;

export const objectToolGroup = { name: "Objects", shortcut: "O" } as const;

export const objectToolIds: readonly string[] = ["apple", "killer", "flower"];

export const materialToolIds: readonly string[] = [
  "picture",
  "texture",
  "color",
  "pictureFill",
  "textureFill",
  "colorFill",
];
