import {
  Clip,
  ElmaLevel,
  Gravity,
  ObjectType,
  Texture,
  type Apple,
  type AppleAnimation,
  type EditorLevel,
  type Position,
} from "../elma-types";
import type { EditorState } from "../editor-state";
import { getElmaOnlineLevelDownloadUrl } from "~/levels/elma-online-levels";
import {
  correctPolygonWinding,
  correctPolygonPrecision,
  correctVertexPrecision as correctPositionPrecision,
} from "./polygon-helpers";

export type ImportResult = {
  success: boolean;
  data?: EditorLevel;
  error?: string;
};

export type DefaultLevelPreset = "default" | "custom";

const baseDefaultLevel: EditorLevel = {
  levelName: "",
  lgr: "default",
  ground: Texture.Ground,
  sky: Texture.Sky,
  polygons: [
    {
      vertices: [
        { x: 2.5, y: 2.5 },
        { x: 47.5, y: 2.5 },
        { x: 47.5, y: 27.5 },
        { x: 2.5, y: 27.5 },
      ],
      grass: false,
    },
  ],
  apples: [{ position: { x: 25, y: 25 }, animation: 1, gravity: Gravity.None }],
  killers: [],
  flowers: [{ x: 45, y: 25 }],
  start: { x: 5, y: 25 },
  pictures: [],
};

const internalEditorLevelTemplate: Partial<EditorLevel> = {
  polygons: [
    {
      vertices: [
        { x: -24, y: -8 },
        { x: 24, y: -8 },
        { x: 24, y: 2 },
        { x: -24, y: 2 },
      ],
      grass: false,
    },
  ],
  apples: [],
  flowers: [{ x: -2, y: 0.5 }],
  start: { x: 2, y: 0.5 },
};

export const defaultLevel: EditorLevel = {
  ...baseDefaultLevel,
  ...internalEditorLevelTemplate,
};

export function getDefaultLevel(
  preset: DefaultLevelPreset = "default",
  customLevel?: EditorLevel | null,
  defaultLevelTitle?: string,
): EditorLevel {
  const level = cloneEditorLevel(
    preset === "custom" && customLevel ? customLevel : defaultLevel,
  );
  if (defaultLevelTitle !== undefined) level.levelName = defaultLevelTitle;
  return level;
}

function cloneEditorLevel(level: EditorLevel): EditorLevel {
  return structuredClone(level);
}

export async function editorLevelFromFile(file: File) {
  if (!file.name.toLowerCase().endsWith(".lev")) {
    throw new Error(
      `Invalid file type ${file.name}. Please upload a .lev file.`,
    );
  }

  const arrayBuffer = await file.arrayBuffer();
  const level = await editorLevelFromBuffer(arrayBuffer);
  if (!level.levelName) {
    level.levelName = file.name.replace(".lev", "");
  }

  return level;
}

export async function getBuiltinLevel(filename: string) {
  const response = await fetch(`/assets/lev/${filename}`);
  if (!response.ok) throw new Error("Could not load the internal level.");
  const file = await response.arrayBuffer();
  const level = await editorLevelFromBuffer(file);
  if (!level.levelName) {
    level.levelName = filename.replace(".lev", "");
  }

  return level;
}

export async function getElmaOnlineLevel(id: number, signal?: AbortSignal) {
  const response = await fetch(getElmaOnlineLevelDownloadUrl(id), { signal });
  if (!response.ok) throw new Error("Could not load the Elma Online level.");
  return editorLevelFromBuffer(await response.arrayBuffer());
}

export async function editorLevelFromBuffer(data: ArrayBuffer) {
  const elmaLevel = ElmaLevel.from(data);
  if (elmaLevel.polygons.some((polygon) => polygon.vertices.length < 3)) {
    throw new Error("The level contains a polygon with fewer than 3 vertices.");
  }

  const apples: Apple[] = [];
  const killers: Position[] = [];
  const flowers: Position[] = [];
  let start: Position = { x: 5, y: 25 };

  elmaLevel.objects.forEach((obj) => {
    const position = { x: obj.position.x, y: obj.position.y };

    switch (obj.type) {
      case ObjectType.Exit:
        flowers.push(position);
        break;
      case ObjectType.Apple:
        apples.push({
          position,
          animation: parseAppleAnimation(obj.animation),
          gravity: obj.gravity,
        });
        break;
      case ObjectType.Killer:
        killers.push(position);
        break;
      case ObjectType.Start:
        start = position;
        break;
    }
  });

  const level: EditorLevel = {
    levelName: elmaLevel.name,
    top10: elmaLevel.top10,
    lgr: elmaLevel.lgr || "default",
    ground: elmaLevel.ground || Texture.Ground,
    sky: elmaLevel.sky || Texture.Sky,
    polygons: elmaLevel.polygons,
    apples,
    killers,
    flowers,
    start,
    pictures: elmaLevel.pictures.map((picture) => ({ ...picture })),
  };
  return level;
}

function parseAppleAnimation(animation: number): AppleAnimation {
  return isAppleAnimation(animation) ? animation : 1;
}

function isAppleAnimation(animation: number): animation is AppleAnimation {
  return Number.isInteger(animation) && animation >= 1 && animation <= 9;
}

export function elmaLevelFromEditorState(state: EditorState) {
  if (!state.polygons || state.polygons.length === 0) {
    throw new Error(
      "No polygons found in level. Please add some geometry before downloading.",
    );
  }

  if (state.polygons.some((polygon) => polygon.vertices.length < 3)) {
    throw new Error("Every polygon needs at least 3 vertices.");
  }

  const level = new ElmaLevel();
  level.name = state.levelName || "Untitled";
  level.lgr = state.lgr || "default";
  level.ground = state.ground || Texture.Ground;
  level.sky = state.sky || Texture.Sky;

  const precisePolygons = state.polygons.map(correctPolygonPrecision);
  const normalizedPolygons = precisePolygons.map((polygon) =>
    polygon.grass ? polygon : correctPolygonWinding(polygon, precisePolygons),
  );

  level.polygons = normalizedPolygons;

  level.objects = [
    {
      type: ObjectType.Start,
      position: correctPositionPrecision(state.start),
      gravity: Gravity.None,
      animation: 1,
    },
    ...state.apples.map((apple) => ({
      type: ObjectType.Apple,
      position: correctPositionPrecision(apple.position),
      gravity: apple.gravity,
      animation: apple.animation,
    })),
    ...state.killers.map((pos) => ({
      type: ObjectType.Killer,
      position: correctPositionPrecision(pos),
      gravity: Gravity.None,
      animation: 1,
    })),
    ...state.flowers.map((pos) => ({
      type: ObjectType.Exit,
      position: correctPositionPrecision(pos),
      gravity: Gravity.None,
      animation: 1,
    })),
  ];

  level.pictures = state.pictures.map((picture) => ({
    name: picture.name ?? "",
    texture: picture.texture ?? "",
    mask: picture.mask ?? "",
    position: correctPositionPrecision(picture.position),
    distance: picture.distance ?? 999,
    clip: picture.clip ?? Clip.Sky,
    grass: false,
    vertices: [],
  }));

  // elmajs sorts time lists during serialization; never pass store-owned arrays.
  level.top10 = structuredClone(state.top10 ?? { single: [], multi: [] });

  level.integrity = level.calculateIntegrity();

  return level;
}
