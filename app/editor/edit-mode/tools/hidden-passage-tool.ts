import { uiColors } from "~/editor/constants";
import type { Polygon, Position } from "~/editor/elma-types";
import type { EventContext } from "~/editor/helpers/event-handler";
import {
  createHiddenPassage,
  LEGACY_SCANLINE_SCALE,
} from "~/editor/helpers/legacy-scanline";
import { validateLevelTopology } from "~/editor/helpers/level-topology";
import { isPointInPolygon } from "~/editor/helpers/polygon-helpers";
import { defaultTools } from "./default-tools";
import { Tool } from "./tool-interface";

type HiddenPassageState = { start?: Position };
export class HiddenPassageTool extends Tool<HiddenPassageState> {
  readonly meta = defaultTools.hiddenPassage;
  private source?: Polygon[];

  clear() {
    this.source = undefined;
    this.getState().setToolState({ start: undefined });
  }
  onActivate() {
    this.getState().state.actions.setShowLegacyScanlines(true);
  }
  onDeactivate() {
    this.clear();
  }
  isInteracting() {
    return !!this.getState().toolState?.start;
  }
  getCursor() {
    return "crosshair";
  }

  onPointerDown(event: PointerEvent, context: EventContext) {
    const { state, toolState, setToolState } = this.getState();
    if (!state.experimentalPolygonTools || event.button !== 0) return false;
    const position = this.snapPosition(context.worldPos);
    if (!toolState?.start || this.source !== state.polygons) {
      this.source = state.polygons;
      setToolState({ start: position });
      return true;
    }
    const islands = createHiddenPassage(
      toolState.start,
      position,
      state.polygons,
      LEGACY_SCANLINE_SCALE * state.playModeZoom,
    );
    if (!islands) return true;
    const objects = [
      state.start,
      ...state.flowers,
      ...state.killers,
      ...state.apples.map((apple) => apple.position),
    ];
    if (
      objects.some((object) =>
        islands.some((polygon) => isPointInPolygon(object, polygon.vertices)),
      )
    )
      return true;
    const polygons = [...state.polygons, ...islands];
    const failedBefore = new Set(
      validateLevelTopology(state)
        .checks.filter((check) => check.status === "failed")
        .map((check) => check.id),
    );
    if (
      validateLevelTopology({ ...state, polygons }).checks.some(
        (check) => check.status === "failed" && !failedBefore.has(check.id),
      )
    )
      return true;
    this.edit("polygon.hidden-passage", () => {
      state.actions.setPolygons(polygons);
      this.clear();
    });
    return true;
  }
  onKeyDown(event: KeyboardEvent) {
    if (event.key !== "Escape") return false;
    this.clear();
    return true;
  }
  onRightClick() {
    this.clear();
    return true;
  }

  getWorldOverlays() {
    const { state, toolState } = this.getState();
    const start = toolState?.start;
    if (
      !state.experimentalPolygonTools ||
      !start ||
      this.source !== state.polygons ||
      !state.mouseOnCanvas
    )
      return [];
    return [
      {
        type: "line" as const,
        from: start,
        to: { x: start.x, y: this.snapPosition(state.mousePosition).y },
        color: uiColors.boundsSelected,
        width: 2 / state.zoom,
        layer: "top" as const,
      },
    ];
  }
}
