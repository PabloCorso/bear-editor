import {
  UnionTool,
  SubtractTool,
  IntersectTool,
  ExcludeTool,
} from "../tools/polygon-boolean-tool";
import { HiddenPassageTool } from "../tools/hidden-passage-tool";
import { ShapeTool } from "../tools/shape-tool";
import { EditorEngine } from "~/editor/edit-mode/engine/editor-engine";
import { VertexTool } from "~/editor/edit-mode/tools/vertex-tool";
import { SelectTool } from "~/editor/edit-mode/tools/select-tool";
import { AppleTool } from "~/editor/edit-mode/tools/apple-tools";
import { KillerTool } from "~/editor/edit-mode/tools/killer-tool";
import { FlowerTool } from "~/editor/edit-mode/tools/flower-tool";
import { ColorTool } from "~/editor/edit-mode/tools/color-tool";
import { PictureTool } from "~/editor/edit-mode/tools/picture-tool";
import { HandTool } from "~/editor/edit-mode/tools/hand-tool";
import { TextureTool } from "~/editor/edit-mode/tools/texture-tool";
import { TextureFillTool } from "~/editor/edit-mode/tools/texture-fill-tool";
import {
  PictureFillTool,
  ColorFillTool,
} from "~/editor/edit-mode/tools/scenery-fill-tool";
import { TextTool } from "~/editor/edit-mode/tools/text-tool.js";

export { EditorEngine };
export const editorTools = [
  SelectTool,
  HandTool,
  VertexTool,
  HiddenPassageTool,
  UnionTool,
  SubtractTool,
  IntersectTool,
  ExcludeTool,
  TextTool,
  ShapeTool,
  AppleTool,
  KillerTool,
  FlowerTool,
  PictureTool,
  ColorTool,
  TextureTool,
  TextureFillTool,
  PictureFillTool,
  ColorFillTool,
];
