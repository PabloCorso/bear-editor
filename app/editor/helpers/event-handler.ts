import type { Position } from "../elma-types";
import { screenToWorld } from "./coordinate-helpers";

export type EventContext = {
  worldPos: Position;
  screenX: number;
  screenY: number;
};

export function getCanvasCoordinates(
  event: MouseEvent,
  canvas: HTMLCanvasElement,
): { x: number; y: number } {
  const rect = canvas.getBoundingClientRect();
  return {
    x: event.clientX - rect.left,
    y: event.clientY - rect.top,
  };
}

export function getEventContext(
  event: MouseEvent,
  canvas: HTMLCanvasElement,
  viewPortOffset: Position,
  zoom: number,
): EventContext {
  const coords = getCanvasCoordinates(event, canvas);
  const worldPos = screenToWorld(coords, viewPortOffset, zoom);

  return { worldPos, screenX: coords.x, screenY: coords.y };
}

export function isUserTyping(
  target: EventTarget | null = document.activeElement,
): boolean {
  return (
    target instanceof HTMLElement &&
    (target.tagName === "INPUT" ||
      target.tagName === "TEXTAREA" ||
      target.tagName === "SELECT" ||
      target.contentEditable === "true")
  );
}
